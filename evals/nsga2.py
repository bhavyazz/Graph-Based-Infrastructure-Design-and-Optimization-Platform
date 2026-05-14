"""
NSGA-II baseline for infrastructure architecture optimization.

Runs a pure evolutionary multi-objective search over the same action space
used by the RL agent, using NSGA-II selection (fast non-dominated sort +
crowding distance).  Provides a fair apples-to-apples baseline against the
GNN+PPO pipeline.

Usage:
    python -m evals.nsga2 --config configs/example.yaml --generations 50
"""
from __future__ import annotations

import argparse
import json
import logging
import random
import time
from copy import deepcopy
from dataclasses import dataclass, field
from pathlib import Path
from typing import Any

import yaml

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


# ── Fitness tuple ─────────────────────────────────────────────────────────────

@dataclass
class Individual:
    genome: dict              # blueprint dict understood by closed_form.score()
    objectives: list[float] = field(default_factory=list)  # (latency, cost, -reliability)
    rank: int = 0
    crowding: float = 0.0

    def dominates(self, other: "Individual") -> bool:
        """True if self dominates other on all objectives (lower is better)."""
        at_least_one_better = False
        for s, o in zip(self.objectives, other.objectives):
            if s > o:
                return False
            if s < o:
                at_least_one_better = True
        return at_least_one_better


# ── Genome encoding ───────────────────────────────────────────────────────────

COMPONENT_TYPES = [
    "api_gateway", "load_balancer", "backend_service", "service_replica",
    "postgresql", "redis_cache", "message_queue", "worker_service", "cdn",
]

EDGE_TEMPLATES = [
    ("api_gateway", "load_balancer"),
    ("load_balancer", "backend_service"),
    ("backend_service", "postgresql"),
    ("backend_service", "redis_cache"),
    ("backend_service", "message_queue"),
    ("message_queue", "worker_service"),
    ("api_gateway", "cdn"),
]


def random_genome(rng: random.Random, n_nodes: int = 6) -> dict:
    """Create a random architecture blueprint."""
    nodes = []
    for i in range(n_nodes):
        ctype = rng.choice(COMPONENT_TYPES)
        nodes.append({
            "id": f"n{i}",
            "type": ctype,
            "replicas": rng.randint(1, 4),
            "cpu_cores": rng.choice([1, 2, 4, 8]),
            "memory_gb": rng.choice([2, 4, 8, 16]),
        })

    edges = []
    seen = set()
    for src_type, dst_type in EDGE_TEMPLATES:
        srcs = [n for n in nodes if n["type"] == src_type]
        dsts = [n for n in nodes if n["type"] == dst_type]
        if srcs and dsts:
            s = rng.choice(srcs)["id"]
            d = rng.choice(dsts)["id"]
            key = (s, d)
            if key not in seen:
                seen.add(key)
                edges.append({"source": s, "target": d, "bandwidth_gbps": rng.uniform(0.1, 10.0)})

    return {"nodes": nodes, "edges": edges}


def mutate(genome: dict, rng: random.Random, p_node: float = 0.2, p_edge: float = 0.15) -> dict:
    g = deepcopy(genome)
    for node in g["nodes"]:
        if rng.random() < p_node:
            node["replicas"] = max(1, node["replicas"] + rng.randint(-1, 2))
        if rng.random() < p_node * 0.3:
            node["type"] = rng.choice(COMPONENT_TYPES)
    for edge in g["edges"]:
        if rng.random() < p_edge:
            edge["bandwidth_gbps"] = max(0.1, edge["bandwidth_gbps"] + rng.gauss(0, 1.0))
    if rng.random() < 0.1 and len(g["nodes"]) < 12:
        ctype = rng.choice(COMPONENT_TYPES)
        nid = f"n{len(g['nodes'])}"
        g["nodes"].append({
            "id": nid, "type": ctype,
            "replicas": rng.randint(1, 3),
            "cpu_cores": rng.choice([2, 4]),
            "memory_gb": rng.choice([4, 8]),
        })
    return g


def crossover(a: dict, b: dict, rng: random.Random) -> dict:
    split = rng.randint(1, max(1, min(len(a["nodes"]), len(b["nodes"])) - 1))
    nodes = deepcopy(a["nodes"][:split]) + deepcopy(b["nodes"][split:])
    for i, n in enumerate(nodes):
        n["id"] = f"n{i}"
    edges = deepcopy(a["edges"]) if rng.random() < 0.5 else deepcopy(b["edges"])
    valid_ids = {n["id"] for n in nodes}
    edges = [e for e in edges if e["source"] in valid_ids and e["target"] in valid_ids]
    return {"nodes": nodes, "edges": edges}


# ── Objective evaluation ──────────────────────────────────────────────────────

def evaluate(genome: dict, constraints: dict) -> list[float]:
    """
    Return [latency_ms, cost_monthly, neg_reliability].
    Lower is better for all three (negate reliability since NSGA-II minimises).
    Falls back to heuristic if closed_form unavailable.
    """
    try:
        from backend.simulator.closed_form import score
        from backend.models.schemas import ArchitectureGraph, GraphNode, GraphEdge, ComponentType, NodeMetadata

        nodes = []
        for n in genome["nodes"]:
            try:
                ct = ComponentType(n["type"])
            except ValueError:
                ct = ComponentType.backend_service
            meta = NodeMetadata(
                replicas=n.get("replicas", 1),
                cpu_cores=n.get("cpu_cores", 2),
                memory_gb=n.get("memory_gb", 4),
            )
            nodes.append(GraphNode(id=n["id"], component_type=ct, label=n["type"], metadata=meta))

        edges = [
            GraphEdge(
                id=f"{e['source']}-{e['target']}",
                source=e["source"], target=e["target"],
                bandwidth_gbps=e.get("bandwidth_gbps", 1.0),
            )
            for e in genome["edges"]
        ]
        arch = ArchitectureGraph(nodes=nodes, edges=edges)
        result = score(arch, constraints)
        return [
            result.avg_latency_ms,
            result.total_cost_monthly,
            -result.reliability,
        ]
    except Exception as exc:
        logger.debug("closed_form unavailable: %s — using heuristic", exc)
        return _heuristic_objectives(genome, constraints)


def _heuristic_objectives(genome: dict, constraints: dict) -> list[float]:
    nodes = genome["nodes"]
    total_replicas = sum(n.get("replicas", 1) for n in nodes)
    n_db = sum(1 for n in nodes if n["type"] == "postgresql")
    n_cache = sum(1 for n in nodes if n["type"] == "redis_cache")
    n_lb = sum(1 for n in nodes if n["type"] == "load_balancer")

    latency = max(5.0, 500.0 / max(1, total_replicas) - n_cache * 20 - n_lb * 5)
    cost = total_replicas * 80 + n_db * 150
    reliability = min(0.9999, 0.95 + n_db * 0.01 + n_cache * 0.005 + n_lb * 0.003)
    return [latency, cost, -reliability]


# ── NSGA-II selection ─────────────────────────────────────────────────────────

def fast_non_dominated_sort(pop: list[Individual]) -> list[list[int]]:
    n = len(pop)
    dominated_by: list[list[int]] = [[] for _ in range(n)]
    domination_count = [0] * n
    fronts: list[list[int]] = [[]]

    for i in range(n):
        for j in range(n):
            if i == j:
                continue
            if pop[i].dominates(pop[j]):
                dominated_by[i].append(j)
            elif pop[j].dominates(pop[i]):
                domination_count[i] += 1
        if domination_count[i] == 0:
            pop[i].rank = 0
            fronts[0].append(i)

    k = 0
    while fronts[k]:
        next_front: list[int] = []
        for i in fronts[k]:
            for j in dominated_by[i]:
                domination_count[j] -= 1
                if domination_count[j] == 0:
                    pop[j].rank = k + 1
                    next_front.append(j)
        k += 1
        fronts.append(next_front)

    return [f for f in fronts if f]


def crowding_distance(front: list[int], pop: list[Individual]) -> None:
    n_obj = len(pop[0].objectives)
    for i in front:
        pop[i].crowding = 0.0

    for m in range(n_obj):
        sorted_front = sorted(front, key=lambda i: pop[i].objectives[m])
        obj_min = pop[sorted_front[0]].objectives[m]
        obj_max = pop[sorted_front[-1]].objectives[m]
        span = obj_max - obj_min or 1e-9

        pop[sorted_front[0]].crowding = float("inf")
        pop[sorted_front[-1]].crowding = float("inf")
        for k in range(1, len(sorted_front) - 1):
            pop[sorted_front[k]].crowding += (
                (pop[sorted_front[k + 1]].objectives[m] - pop[sorted_front[k - 1]].objectives[m])
                / span
            )


def tournament_select(pop: list[Individual], rng: random.Random) -> Individual:
    a, b = rng.sample(pop, 2)
    if a.rank < b.rank:
        return a
    if b.rank < a.rank:
        return b
    return a if a.crowding >= b.crowding else b


# ── Main NSGA-II loop ─────────────────────────────────────────────────────────

def run_nsga2(
    constraints: dict,
    pop_size: int = 50,
    generations: int = 50,
    seed: int = 42,
) -> dict[str, Any]:
    rng = random.Random(seed)
    t0 = time.perf_counter()

    population = [
        Individual(genome=random_genome(rng))
        for _ in range(pop_size)
    ]

    for ind in population:
        ind.objectives = evaluate(ind.genome, constraints)

    pareto_history: list[int] = []
    best_latency_history: list[float] = []

    for gen in range(generations):
        offspring = []
        while len(offspring) < pop_size:
            p1 = tournament_select(population, rng)
            p2 = tournament_select(population, rng)
            child_genome = crossover(p1.genome, p2.genome, rng)
            child_genome = mutate(child_genome, rng)
            child = Individual(genome=child_genome)
            child.objectives = evaluate(child.genome, constraints)
            offspring.append(child)

        combined = population + offspring
        fronts = fast_non_dominated_sort(combined)
        for front in fronts:
            crowding_distance(front, combined)

        new_pop: list[Individual] = []
        for front in fronts:
            if len(new_pop) + len(front) <= pop_size:
                new_pop.extend(combined[i] for i in front)
            else:
                needed = pop_size - len(new_pop)
                sorted_front = sorted(front, key=lambda i: -combined[i].crowding)
                new_pop.extend(combined[i] for i in sorted_front[:needed])
                break

        population = new_pop
        fronts = fast_non_dominated_sort(population)
        n_pareto = len(fronts[0]) if fronts else 0
        pareto_history.append(n_pareto)

        best_lat = min(ind.objectives[0] for ind in population)
        best_latency_history.append(round(best_lat, 2))

        if (gen + 1) % 10 == 0:
            logger.info("Gen %d/%d | pareto front: %d | best latency: %.1f ms",
                        gen + 1, generations, n_pareto, best_lat)

    elapsed = time.perf_counter() - t0
    fronts = fast_non_dominated_sort(population)
    pareto_front = [population[i] for i in fronts[0]] if fronts else []

    return {
        "elapsed_s": round(elapsed, 2),
        "generations": generations,
        "pop_size": pop_size,
        "seed": seed,
        "pareto_front": [
            {
                "objectives": ind.objectives,
                "latency_ms": ind.objectives[0],
                "cost_monthly": ind.objectives[1],
                "reliability": -ind.objectives[2],
                "genome_summary": {
                    "n_nodes": len(ind.genome["nodes"]),
                    "n_edges": len(ind.genome["edges"]),
                },
            }
            for ind in pareto_front
        ],
        "history": {
            "pareto_size": pareto_history,
            "best_latency_ms": best_latency_history,
        },
        "stats": {
            "final_pareto_size": len(pareto_front),
            "best_latency_ms": min(ind.objectives[0] for ind in pareto_front) if pareto_front else None,
            "best_cost": min(ind.objectives[1] for ind in pareto_front) if pareto_front else None,
            "best_reliability": max(-ind.objectives[2] for ind in pareto_front) if pareto_front else None,
        },
    }


# ── CLI ───────────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser(description="NSGA-II baseline for infra optimization")
    parser.add_argument("--config", default="configs/example.yaml")
    parser.add_argument("--generations", type=int, default=50)
    parser.add_argument("--pop-size", type=int, default=50)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--out", default=None, help="JSON output path")
    args = parser.parse_args()

    cfg_path = Path(args.config)
    if not cfg_path.exists():
        logger.error("Config not found: %s", cfg_path)
        return

    with cfg_path.open() as f:
        cfg = yaml.safe_load(f)

    nfr = cfg.get("nfr", {})
    constraints = {
        "expected_rps": cfg.get("traffic", {}).get("expected_rps", 5000),
        "max_latency_ms": nfr.get("latency_target_p99_ms", 200),
        "budget_monthly_usd": nfr.get("budget_monthly_usd", 5000),
        "min_reliability": nfr.get("min_reliability", 0.999),
        "scalability_factor": nfr.get("scalability_goal", 2.0),
        "region": nfr.get("region", "us-east-1"),
    }

    logger.info("Running NSGA-II: pop=%d, gens=%d, seed=%d", args.pop_size, args.generations, args.seed)
    result = run_nsga2(constraints, pop_size=args.pop_size, generations=args.generations, seed=args.seed)

    out = json.dumps(result, indent=2)
    if args.out:
        Path(args.out).write_text(out)
        logger.info("Saved to %s", args.out)
    else:
        print(out)


if __name__ == "__main__":
    main()
