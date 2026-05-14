"""
Counterfactual Harness.

After final design selection, re-run the simulator under 5 stress scenarios
and report metric deltas. Persists results as part of the decision package.

Scenarios:
  load_2x        — double the target RPS
  load_5x        — 5x the target RPS
  kill_random_node — remove a random non-critical node
  drop_db_replica  — kill all but one DB replica
  halve_budget     — check if the design still satisfies halved budget constraint
"""
from __future__ import annotations

import copy
import logging
import random
from dataclasses import dataclass, field, asdict
from typing import Any

from backend.models.schemas import (
    ArchitectureGraph, InfraConstraints, ComponentType, SimulationResult
)
from backend.simulator.closed_form import score as cf_score

logger = logging.getLogger(__name__)


@dataclass
class CounterfactualResult:
    scenario:        str
    survived:        bool
    metric_deltas:   dict[str, float] = field(default_factory=dict)
    baseline_metrics: dict[str, float] = field(default_factory=dict)
    stress_metrics:  dict[str, float] = field(default_factory=dict)
    notes:           str = ""

    def to_dict(self) -> dict:
        return asdict(self)


def run_all(
    arch: ArchitectureGraph,
    constraints: InfraConstraints,
    seed: int = 42,
    custom_scenarios: list[dict] | None = None,
) -> list[CounterfactualResult]:
    """
    Run all counterfactual scenarios on `arch` and return results list.
    """
    baseline = cf_score(arch, seed=seed, target_rps=constraints.expected_rps)
    baseline_dict = {
        "avg_latency_ms":     baseline.latency_ms,
        "cost_monthly_usd":   baseline.cost_monthly_usd,
        "fault_tolerance":    baseline.fault_tolerance,
        "scalability_score":  baseline.scalability_score,
        "throughput_rps":     baseline.throughput_rps,
    }

    default_scenarios = [
        {"name": "load_2x",           "rps_multiplier": 2.0},
        {"name": "load_5x",           "rps_multiplier": 5.0},
        {"name": "kill_random_node",  "kill_random": True},
        {"name": "drop_db_replica",   "kill_db_replica": True},
        {"name": "halve_budget",      "budget_multiplier": 0.5},
    ]
    scenarios = custom_scenarios or default_scenarios

    results: list[CounterfactualResult] = []
    rng = random.Random(seed)

    for scenario_cfg in scenarios:
        result = _run_scenario(arch, constraints, baseline_dict, scenario_cfg, rng, seed)
        results.append(result)

    return results


def _run_scenario(
    arch: ArchitectureGraph,
    constraints: InfraConstraints,
    baseline: dict[str, float],
    cfg: dict,
    rng: random.Random,
    seed: int,
) -> CounterfactualResult:
    name = cfg.get("name", "unknown")
    notes: list[str] = []

    # Deep-copy arch to modify
    stress_arch = _deepcopy_arch(arch)
    stress_constraints = copy.deepcopy(constraints)

    rps = constraints.expected_rps

    if cfg.get("rps_multiplier", 1.0) != 1.0:
        rps *= cfg["rps_multiplier"]
        notes.append(f"RPS scaled to {rps:.0f}")

    if cfg.get("kill_random"):
        removable = [n for n in stress_arch.nodes
                     if n.component_type not in (ComponentType.POSTGRESQL, ComponentType.API_GATEWAY)]
        if removable:
            victim = rng.choice(removable)
            stress_arch.nodes = [n for n in stress_arch.nodes if n.id != victim.id]
            stress_arch.edges = [e for e in stress_arch.edges
                                  if e.source != victim.id and e.target != victim.id]
            notes.append(f"Killed node {victim.label} ({victim.component_type.value})")

    if cfg.get("kill_db_replica"):
        db_nodes = [n for n in stress_arch.nodes if n.component_type == ComponentType.POSTGRESQL]
        if len(db_nodes) > 1:
            victim = db_nodes[-1]
            stress_arch.nodes = [n for n in stress_arch.nodes if n.id != victim.id]
            stress_arch.edges = [e for e in stress_arch.edges
                                  if e.source != victim.id and e.target != victim.id]
            notes.append(f"Removed DB replica: {victim.id}")
        else:
            notes.append("No DB replicas to kill (already minimal)")

    if cfg.get("budget_multiplier", 1.0) != 1.0:
        stress_constraints.budget_monthly_usd *= cfg["budget_multiplier"]
        notes.append(f"Budget capped at ${stress_constraints.budget_monthly_usd:.0f}")

    stress = cf_score(stress_arch, seed=seed + 1, target_rps=rps)
    stress_dict = {
        "avg_latency_ms":    stress.latency_ms,
        "cost_monthly_usd":  stress.cost_monthly_usd,
        "fault_tolerance":   stress.fault_tolerance,
        "scalability_score": stress.scalability_score,
        "throughput_rps":    stress.throughput_rps,
    }

    deltas = {k: round(stress_dict[k] - baseline[k], 4) for k in baseline}

    survived = (
        stress.latency_ms <= stress_constraints.max_latency_ms * 1.5 and
        stress.cost_monthly_usd <= stress_constraints.budget_monthly_usd * 1.2 and
        stress.throughput_rps > 0
    )

    return CounterfactualResult(
        scenario=name,
        survived=survived,
        metric_deltas=deltas,
        baseline_metrics=baseline,
        stress_metrics=stress_dict,
        notes="; ".join(notes),
    )


def _deepcopy_arch(arch: ArchitectureGraph) -> ArchitectureGraph:
    import json
    data = arch.model_dump()
    return ArchitectureGraph.model_validate(data)
