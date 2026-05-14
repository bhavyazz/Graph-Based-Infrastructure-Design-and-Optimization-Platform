"""
Comparison harness: GNN+PPO vs NSGA-II vs Random baseline.

Runs each method on the same constraint set with the same budget of
objective evaluations, then reports summary statistics and a JSON
result file suitable for plotting.

Usage:
    python -m evals.comparison --config configs/example.yaml --budget 2500
"""
from __future__ import annotations

import argparse
import json
import logging
import time
from pathlib import Path

import yaml

from evals.nsga2 import run_nsga2, random_genome, evaluate, Individual

logger = logging.getLogger(__name__)
logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(message)s")


# ── Random baseline ───────────────────────────────────────────────────────────

def run_random_baseline(
    constraints: dict,
    n_samples: int = 500,
    seed: int = 42,
) -> dict:
    import random
    rng = random.Random(seed)
    t0 = time.perf_counter()
    pop = [Individual(genome=random_genome(rng)) for _ in range(n_samples)]
    for ind in pop:
        ind.objectives = evaluate(ind.genome, constraints)

    best_lat = min(ind.objectives[0] for ind in pop)
    best_cost = min(ind.objectives[1] for ind in pop)
    best_rel = max(-ind.objectives[2] for ind in pop)
    elapsed = time.perf_counter() - t0

    return {
        "method": "random",
        "elapsed_s": round(elapsed, 2),
        "n_evaluations": n_samples,
        "best_latency_ms": round(best_lat, 2),
        "best_cost": round(best_cost, 2),
        "best_reliability": round(best_rel, 5),
        "pareto_size": None,
    }


# ── GNN+PPO result reader ─────────────────────────────────────────────────────

def load_rl_result(ledger_path: str | None, constraints: dict) -> dict | None:
    """Read best result from the SQLite ledger if available."""
    if not ledger_path:
        return None
    try:
        from storage.ledger import Ledger
        ledger = Ledger(ledger_path)
        best = ledger.get_best(limit=1)
        if not best:
            return None
        b = best[0]
        metrics = json.loads(b["metrics"]) if isinstance(b.get("metrics"), str) else (b.get("metrics") or {})
        return {
            "method": "gnn_ppo",
            "elapsed_s": None,
            "n_evaluations": b.get("episode"),
            "best_latency_ms": metrics.get("avg_latency_ms"),
            "best_cost": metrics.get("total_cost_monthly"),
            "best_reliability": metrics.get("reliability"),
            "pareto_size": None,
        }
    except Exception as exc:
        logger.warning("Could not load RL ledger: %s", exc)
        return None


# ── Hypervolume indicator ─────────────────────────────────────────────────────

def hypervolume_2d(
    pareto_front: list[dict],
    ref_latency: float = 2000.0,
    ref_cost: float = 50000.0,
) -> float:
    """2-objective hypervolume (latency vs cost) with given reference point."""
    points = sorted(
        [(p["latency_ms"], p["cost_monthly"]) for p in pareto_front],
        key=lambda x: x[0],
    )
    hv = 0.0
    prev_lat = ref_latency
    for lat, cost in reversed(points):
        if lat < ref_latency and cost < ref_cost:
            hv += (prev_lat - lat) * (ref_cost - cost)
            prev_lat = lat
    return round(hv, 2)


# ── Main comparison ───────────────────────────────────────────────────────────

def run_comparison(
    constraints: dict,
    budget: int = 2500,
    seed: int = 42,
    ledger_path: str | None = None,
) -> dict:
    pop_size = 50
    generations = max(10, budget // pop_size)

    logger.info("NSGA-II: pop=%d, gens=%d (budget ~%d evals)", pop_size, generations, pop_size * generations)
    nsga2_result = run_nsga2(constraints, pop_size=pop_size, generations=generations, seed=seed)

    n_random = min(budget, 1000)
    logger.info("Random baseline: %d samples", n_random)
    random_result = run_random_baseline(constraints, n_samples=n_random, seed=seed)

    rl_result = load_rl_result(ledger_path, constraints)

    nsga2_summary = {
        "method": "nsga2",
        "elapsed_s": nsga2_result["elapsed_s"],
        "n_evaluations": pop_size * generations,
        "best_latency_ms": nsga2_result["stats"]["best_latency_ms"],
        "best_cost": nsga2_result["stats"]["best_cost"],
        "best_reliability": nsga2_result["stats"]["best_reliability"],
        "pareto_size": nsga2_result["stats"]["final_pareto_size"],
        "hypervolume_2d": hypervolume_2d(nsga2_result["pareto_front"]),
        "convergence_history": nsga2_result["history"]["best_latency_ms"],
    }

    results = [nsga2_summary, random_result]
    if rl_result:
        results.append(rl_result)

    comparison = {
        "constraints": constraints,
        "budget_evaluations": budget,
        "seed": seed,
        "results": results,
        "winner": _pick_winner(results, constraints),
    }

    _print_table(comparison)
    return comparison


def _pick_winner(results: list[dict], constraints: dict) -> str:
    max_lat = constraints.get("max_latency_ms", 200)
    budget = constraints.get("budget_monthly_usd", 5000)

    scores = {}
    for r in results:
        lat = r.get("best_latency_ms") or float("inf")
        cost = r.get("best_cost") or float("inf")
        rel = r.get("best_reliability") or 0.0
        lat_norm = lat / max(max_lat, 1)
        cost_norm = cost / max(budget, 1)
        scores[r["method"]] = 0.4 * lat_norm + 0.35 * cost_norm + 0.25 * (1 - rel)

    return min(scores, key=lambda m: scores[m])


def _print_table(comparison: dict) -> None:
    header = f"{'Method':<12} {'Latency ms':>11} {'Cost $/mo':>10} {'Reliability':>12} {'Pareto':>7} {'Time s':>7}"
    logger.info("\n%s\n%s", header, "-" * len(header))
    for r in comparison["results"]:
        logger.info(
            "%-12s %11s %10s %12s %7s %7s",
            r["method"],
            f"{r['best_latency_ms']:.1f}" if r.get("best_latency_ms") else "N/A",
            f"{r['best_cost']:.0f}" if r.get("best_cost") else "N/A",
            f"{r['best_reliability']:.5f}" if r.get("best_reliability") else "N/A",
            str(r.get("pareto_size") or "-"),
            f"{r['elapsed_s']:.1f}" if r.get("elapsed_s") else "N/A",
        )
    logger.info("Winner: %s", comparison["winner"])


# ── CLI ───────────────────────────────────────────────────────────────────────

def main() -> None:
    parser = argparse.ArgumentParser()
    parser.add_argument("--config", default="configs/example.yaml")
    parser.add_argument("--budget", type=int, default=2500)
    parser.add_argument("--seed", type=int, default=42)
    parser.add_argument("--ledger", default=None, help="Path to SQLite ledger from RL run")
    parser.add_argument("--out", default="evals/comparison_result.json")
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

    result = run_comparison(constraints, budget=args.budget, seed=args.seed, ledger_path=args.ledger)

    out_path = Path(args.out)
    out_path.parent.mkdir(parents=True, exist_ok=True)
    out_path.write_text(json.dumps(result, indent=2))
    logger.info("Saved to %s", out_path)


if __name__ == "__main__":
    main()
