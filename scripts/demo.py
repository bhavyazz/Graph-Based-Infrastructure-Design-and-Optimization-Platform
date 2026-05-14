"""
End-to-end demo: load configs/example.yaml, run design job, print results.

Usage:
    python scripts/demo.py
    python scripts/demo.py --config configs/example.yaml --use-real-backend
    python scripts/demo.py --compare   # also run NSGA-II comparison
"""
from __future__ import annotations

import argparse
import asyncio
import json
import logging
import sys
import time
from pathlib import Path

import yaml

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s — %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("demo")

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))


def _load_cfg(config_path: str) -> dict:
    with open(config_path) as f:
        return yaml.safe_load(f)


def _constraints_from_cfg(cfg: dict) -> dict:
    nfr = cfg.get("nfr", {})
    return {
        "expected_rps": cfg.get("traffic", {}).get("expected_rps", 5000),
        "max_latency_ms": nfr.get("latency_target_p99_ms", 200),
        "budget_monthly_usd": nfr.get("budget_monthly_usd", 5000),
        "min_reliability": nfr.get("min_reliability", 0.999),
        "scalability_factor": nfr.get("scalability_goal", 2.0),
        "region": nfr.get("region", "us-east-1"),
        "compliance": cfg.get("compliance", []),
    }


async def run_design_job(constraints: dict, max_episodes: int, seed: int, use_real_backend: bool) -> dict:
    from backend.api.design import _run_design_job
    from backend.models.dsl import DesignDSL

    job_id = f"demo-{int(time.time())}"
    store: dict = {job_id: {"status": "running", "id": job_id}}

    await _run_design_job(
        job_id=job_id,
        constraints=constraints,
        max_episodes=max_episodes,
        seed=seed,
        use_real_backend=use_real_backend,
        jobs=store,
    )
    return store[job_id]


def print_summary(job: dict) -> None:
    status = job.get("status")
    logger.info("Job status: %s", status)
    if status != "completed":
        logger.error("Job did not complete: %s", job.get("error"))
        return

    candidates = job.get("candidates", [])
    pareto = job.get("pareto_front", [])
    logger.info("Candidates generated: %d | Pareto front: %d", len(candidates), len(pareto))

    if pareto:
        best = min(pareto, key=lambda c: c.get("metrics", {}).get("avg_latency_ms", 1e9))
        m = best.get("metrics", {})
        logger.info(
            "Best Pareto design: %s | latency=%.1f ms | cost=$%.0f/mo | rel=%.5f",
            best.get("arch_name", best.get("arch_id")),
            m.get("avg_latency_ms", 0),
            m.get("total_cost_monthly", 0),
            m.get("reliability", 0),
        )

    explanation = job.get("explanation")
    if explanation:
        logger.info("LLM headline: %s", explanation.get("headline", "(none)"))

    cf = job.get("counterfactuals", [])
    if cf:
        passed = sum(1 for c in cf if c.get("survived"))
        logger.info("Counterfactuals: %d/%d passed", passed, len(cf))

    trace = job.get("trace", [])
    if trace:
        logger.info("Evolution trace: %d steps", len(trace))
        final_reward = trace[-1].get("reward", "N/A")
        logger.info("Final RL reward: %s", final_reward)


def run_comparison(constraints: dict, seed: int) -> None:
    logger.info("=== NSGA-II comparison ===")
    from evals.comparison import run_comparison as cmp
    result = cmp(constraints, budget=1000, seed=seed)
    logger.info("Comparison winner: %s", result["winner"])
    out = ROOT / "evals" / "demo_comparison.json"
    out.write_text(json.dumps(result, indent=2))
    logger.info("Comparison saved to %s", out)


def main() -> None:
    parser = argparse.ArgumentParser(description="End-to-end platform demo")
    parser.add_argument("--config", default="configs/example.yaml")
    parser.add_argument("--use-real-backend", action="store_true")
    parser.add_argument("--compare", action="store_true", help="Run NSGA-II comparison")
    args = parser.parse_args()

    cfg_path = Path(args.config)
    if not cfg_path.exists():
        logger.error("Config not found: %s", cfg_path)
        sys.exit(1)

    cfg = _load_cfg(args.config)
    constraints = _constraints_from_cfg(cfg)
    rl_cfg = cfg.get("rl", {})
    max_episodes = rl_cfg.get("max_episodes", 50)
    seed = rl_cfg.get("seed", 42)

    logger.info("=== Infrastructure Optimization Platform — Demo ===")
    logger.info("Config: %s | episodes: %d | seed: %d", args.config, max_episodes, seed)

    logger.info("=== Running design job (RL + GNN) ===")
    t0 = time.perf_counter()
    try:
        job = asyncio.run(run_design_job(
            constraints=constraints,
            max_episodes=max_episodes,
            seed=seed,
            use_real_backend=args.use_real_backend,
        ))
        elapsed = time.perf_counter() - t0
        logger.info("Design job completed in %.1f s", elapsed)
        print_summary(job)
    except Exception as exc:
        logger.error("Design job failed: %s", exc, exc_info=True)
        sys.exit(1)

    if args.compare:
        run_comparison(constraints, seed=seed)

    logger.info("=== Demo complete ===")


if __name__ == "__main__":
    main()
