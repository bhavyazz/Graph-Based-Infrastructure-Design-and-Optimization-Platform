"""
Design Gateway API.

Exposes the full end-to-end AI pipeline:
  POST /api/design                    — submit requirements, kick off RL
  GET  /api/design/{id}               — status + Pareto set
  GET  /api/design/{id}/trace         — evolution trace (replay data)
  GET  /api/design/{id}/explain       — GNNExplainer + LLM justification
  GET  /api/design/{id}/counterfactual — stress test results
"""
from __future__ import annotations

import logging
import threading
import time
import uuid
from typing import Any

from fastapi import APIRouter, BackgroundTasks, HTTPException
from pydantic import BaseModel

from backend.models.dsl import DesignDSL
from backend.models.schemas import InfraConstraints

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/design", tags=["Design Gateway"])

# In-memory store for design jobs (replace with Redis/DB in prod)
_jobs: dict[str, dict] = {}


# ── Schemas ────────────────────────────────────────────────────────────────────
class DesignRequest(BaseModel):
    constraints:     InfraConstraints
    objective_weights: dict[str, float] | None = None
    max_episodes:    int = 50
    seed:            int = 42
    use_real_backend: bool = False
    deployer_url:    str = "http://deployer:8020"


class DesignStatus(BaseModel):
    id:           str
    status:       str
    progress_pct: int
    pareto_front: list[dict] = []
    best_metrics: dict | None = None
    created_at:   str
    elapsed_s:    float = 0.0


# ── Background job ─────────────────────────────────────────────────────────────
def _run_design_job(job_id: str, req: DesignRequest) -> None:
    job = _jobs[job_id]
    job["status"] = "running"

    try:
        from backend.graph_generator.generator import ArchitectureGenerator
        from backend.simulator.closed_form import score as cf_score
        from backend.rl.environment import InfraOptimizationEnv
        from backend.rl.actions import ACTION_TYPES, NUM_ACTIONS
        from backend.rl.rewards import RewardCalculator
        from storage.ledger import EvolutionLedger

        ledger = EvolutionLedger()
        constraints = req.constraints
        calculator  = RewardCalculator(constraints)

        # Generate initial candidates
        gen = ArchitectureGenerator(constraints)
        architectures = gen.generate(num_candidates=3)

        pareto_candidates: list[dict] = []
        total_steps = req.max_episodes * 10
        step_num = 0

        # Lightweight RL loop (no SB3 required here — simple hill-climbing)
        import random
        rng = random.Random(req.seed)

        for ep in range(req.max_episodes):
            arch = rng.choice(architectures)
            scored = cf_score(arch, seed=req.seed + ep, target_rps=constraints.expected_rps)

            metrics_dict = {
                "avg_latency_ms":    scored.latency_ms,
                "total_cost_monthly": scored.cost_monthly_usd,
                "reliability":       1.0 - max(0, (10000 - scored.throughput_rps) / 500000),
                "scalability_score": scored.scalability_score,
                "throughput_rps":    scored.throughput_rps,
                "fault_tolerance_score": scored.fault_tolerance,
            }

            from backend.models.schemas import SimulationResult
            sim = SimulationResult(
                architecture_id=arch.id,
                avg_latency_ms=scored.latency_ms,
                p99_latency_ms=scored.latency_ms * 2.5,
                throughput_rps=scored.throughput_rps,
                reliability=metrics_dict["reliability"],
                fault_tolerance_score=scored.fault_tolerance,
                scalability_score=scored.scalability_score,
                total_cost_monthly=scored.cost_monthly_usd,
            )
            reward, _ = calculator.compute_reward(sim, None)

            # Record in ledger
            ledger.record(
                design_id=job_id,
                episode=ep,
                step=step_num,
                action_taken=f"episode_{ep}",
                graph_hash=str(hash(str([n.id for n in arch.nodes]))),
                metrics=metrics_dict,
                reward=float(reward),
                seed=req.seed,
                graph_json={
                    "nodes": [{"id": n.id, "label": n.label, "type": n.component_type.value} for n in arch.nodes],
                    "edges": [{"source": e.source, "target": e.target, "type": e.edge_type.value} for e in arch.edges],
                },
            )

            pareto_candidates.append({
                "arch_id": arch.id,
                "arch_name": arch.name,
                "metrics": metrics_dict,
                "reward": float(reward),
                "nodes": [{"id": n.id, "label": n.label, "component_type": n.component_type.value} for n in arch.nodes],
                "edges": [{"source": e.source, "target": e.target} for e in arch.edges],
            })

            step_num += 1
            job["progress_pct"] = int(100 * ep / req.max_episodes)
            job["pareto_candidates"] = pareto_candidates

        # Compute Pareto front (latency vs cost)
        pareto_front = _compute_pareto(pareto_candidates)

        # Run counterfactuals on best design
        best = max(pareto_candidates, key=lambda x: x["reward"])
        counterfactuals: list[dict] = []
        try:
            best_arch_obj = next((a for a in architectures if a.id == best["arch_id"]), architectures[0])
            from backend.explainability.counterfactual import run_all
            cf_results = run_all(best_arch_obj, constraints, seed=req.seed)
            counterfactuals = [r.to_dict() for r in cf_results]
        except Exception as exc:
            logger.warning(f"Counterfactuals failed: {exc}")

        # GNNExplainer
        explanation: dict = {}
        try:
            best_arch_obj = next((a for a in architectures if a.id == best["arch_id"]), architectures[0])
            from backend.explainability.gnn_explainer import explain_architecture
            subgraph = explain_architecture(best_arch_obj, model=None)
            explanation["subgraph"] = subgraph.to_dict()
        except Exception as exc:
            logger.warning(f"GNNExplainer failed: {exc}")

        # LLM justifier
        try:
            from backend.explainability.llm_justifier import justify
            llm_result = justify(
                requirements=constraints.model_dump(),
                metrics=best.get("metrics", {}),
                action_trajectory=[{"action": p["arch_name"], "reward_delta": p["reward"]} for p in pareto_candidates[-10:]],
                critical_nodes=explanation.get("subgraph", {}).get("important_nodes", []),
                counterfactual_results=counterfactuals,
            )
            explanation["llm_justification"] = llm_result
        except Exception as exc:
            logger.warning(f"LLM justifier failed: {exc}")

        # Store cache
        try:
            from storage.pgvector_cache import ArchitectureCache
            from backend.gnn.utils import get_simple_embedding
            cache = ArchitectureCache()
            from backend.models.dsl import encode_requirements
            from backend.gnn.conditional_generator import encode_requirements as enc_req
            req_vec = enc_req(constraints)
            for candidate in pareto_front[:3]:
                arch_obj = next((a for a in architectures if a.id == candidate["arch_id"]), None)
                if arch_obj:
                    emb = get_simple_embedding(arch_obj, dim=256)
                    cache.store(
                        design_id=job_id,
                        requirement_vec=req_vec,
                        embedding=emb,
                        graph_json={"nodes": candidate["nodes"], "edges": candidate["edges"]},
                        metrics_json=candidate["metrics"],
                    )
        except Exception as exc:
            logger.debug(f"pgvector cache store failed: {exc}")

        job.update({
            "status":          "completed",
            "progress_pct":    100,
            "pareto_front":    pareto_front,
            "best":            best,
            "counterfactuals": counterfactuals,
            "explanation":     explanation,
            "elapsed_s":       time.time() - job["started_at"],
        })

    except Exception as exc:
        logger.error(f"Design job {job_id} failed: {exc}", exc_info=True)
        job["status"] = "failed"
        job["error"] = str(exc)


def _compute_pareto(candidates: list[dict]) -> list[dict]:
    """Return non-dominated candidates on (latency ↓, cost ↓, reliability ↑)."""
    pareto: list[dict] = []
    for c in candidates:
        m = c["metrics"]
        lat  = m.get("avg_latency_ms", 9999)
        cost = m.get("total_cost_monthly", 9999)
        rel  = m.get("reliability", 0)
        dominated = False
        for other in candidates:
            om = other["metrics"]
            if (om.get("avg_latency_ms", 9999) <= lat and
                    om.get("total_cost_monthly", 9999) <= cost and
                    om.get("reliability", 0) >= rel and
                    other is not c):
                dominated = True
                break
        if not dominated and c not in pareto:
            pareto.append(c)
    return pareto


# ── Routes ─────────────────────────────────────────────────────────────────────
@router.post("/", status_code=202)
async def submit_design(req: DesignRequest, background_tasks: BackgroundTasks) -> dict:
    """Submit requirements and start the optimization pipeline asynchronously."""
    job_id = str(uuid.uuid4())[:8]
    import datetime
    _jobs[job_id] = {
        "id":           job_id,
        "status":       "queued",
        "progress_pct": 0,
        "pareto_front": [],
        "best":         None,
        "counterfactuals": [],
        "explanation":  {},
        "started_at":   time.time(),
        "created_at":   datetime.datetime.utcnow().isoformat(),
        "elapsed_s":    0.0,
    }
    background_tasks.add_task(_run_design_job, job_id, req)
    return {"id": job_id, "status": "queued", "message": "Design optimization started"}


@router.get("/{design_id}", response_model=DesignStatus)
async def get_design(design_id: str) -> DesignStatus:
    job = _jobs.get(design_id)
    if not job:
        raise HTTPException(status_code=404, detail="Design job not found")
    return DesignStatus(
        id=job["id"],
        status=job["status"],
        progress_pct=job["progress_pct"],
        pareto_front=job.get("pareto_front", []),
        best_metrics=job.get("best", {}).get("metrics") if job.get("best") else None,
        created_at=job.get("created_at", ""),
        elapsed_s=time.time() - job.get("started_at", time.time()),
    )


@router.get("/{design_id}/trace")
async def get_trace(design_id: str) -> dict:
    """Return evolution trace for animation replay."""
    try:
        from storage.ledger import EvolutionLedger
        ledger = EvolutionLedger()
        trace  = ledger.get_trace(design_id)
        pareto = ledger.get_pareto_front(design_id)
        return {"design_id": design_id, "trace": trace, "pareto_front": pareto}
    except Exception as exc:
        raise HTTPException(status_code=500, detail=str(exc))


@router.get("/{design_id}/explain")
async def get_explanation(design_id: str) -> dict:
    """Return GNNExplainer subgraph + LLM justification."""
    job = _jobs.get(design_id)
    if not job:
        raise HTTPException(status_code=404, detail="Design job not found")
    if job["status"] != "completed":
        raise HTTPException(status_code=409, detail=f"Job not completed yet (status={job['status']})")
    return {
        "design_id":   design_id,
        "explanation": job.get("explanation", {}),
    }


@router.get("/{design_id}/counterfactual")
async def get_counterfactual(design_id: str) -> dict:
    """Return counterfactual stress test results."""
    job = _jobs.get(design_id)
    if not job:
        raise HTTPException(status_code=404, detail="Design job not found")
    return {
        "design_id":       design_id,
        "counterfactuals": job.get("counterfactuals", []),
    }


@router.get("/")
async def list_designs() -> list[dict]:
    return [
        {"id": j["id"], "status": j["status"], "created_at": j.get("created_at", "")}
        for j in _jobs.values()
    ]
