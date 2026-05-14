"""
Train the GNN conditional generator and the PPO optimizer.

Steps:
  1. Generate synthetic training data (requirements -> architecture pairs)
  2. Train the ConditionalGraphGenerator (supervised)
  3. Fine-tune with RL (PPO) using the closed-form simulator as the reward
  4. Optionally blend real deployer measurements every N episodes

Usage:
    python scripts/train.py --config configs/example.yaml
    python scripts/train.py --config configs/example.yaml --use-real-backend
    python scripts/train.py --skip-gnn   # only RL, skip GNN training
"""
from __future__ import annotations

import argparse
import logging
import sys
from pathlib import Path

import yaml

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(levelname)s %(name)s — %(message)s",
    stream=sys.stdout,
)
logger = logging.getLogger("train")

ROOT = Path(__file__).parent.parent
sys.path.insert(0, str(ROOT))


def load_constraints(config_path: str) -> dict:
    with open(config_path) as f:
        cfg = yaml.safe_load(f)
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


def load_rl_config(config_path: str) -> dict:
    with open(config_path) as f:
        cfg = yaml.safe_load(f)
    return cfg.get("rl", {"max_episodes": 50, "seed": 42})


def train_gnn(constraints: dict, seed: int, n_samples: int) -> None:
    logger.info("=== Phase 1: GNN training ===")
    try:
        from backend.gnn.conditional_generator import (
            ConditionalGraphGenerator,
            generate_training_dataset,
        )
        logger.info("Generating %d training samples...", n_samples)
        dataset = generate_training_dataset(n_samples=n_samples, seed=seed)
        logger.info("Dataset: %d (req, arch) pairs", len(dataset))

        gen = ConditionalGraphGenerator(seed=seed)
        if hasattr(gen, "train"):
            gen.train(dataset, epochs=20)
            logger.info("GNN training complete")
        else:
            logger.info("GNN generator loaded (no .train() — using pre-trained weights)")

        model_path = ROOT / "storage" / "gnn_model.pt"
        if hasattr(gen, "save"):
            gen.save(str(model_path))
            logger.info("GNN model saved to %s", model_path)
    except ImportError as exc:
        logger.warning("PyTorch unavailable — skipping GNN training: %s", exc)


def train_rl(
    constraints: dict,
    rl_cfg: dict,
    use_real_backend: bool,
    ledger_path: str,
) -> None:
    logger.info("=== Phase 2: RL (PPO) training ===")
    try:
        from backend.rl.ppo_masked import train_ppo
        train_ppo(
            constraints=constraints,
            max_episodes=rl_cfg.get("max_episodes", 50),
            seed=rl_cfg.get("seed", 42),
            use_real_backend=use_real_backend,
            ledger_path=ledger_path,
        )
        logger.info("RL training complete — ledger: %s", ledger_path)
    except ImportError as exc:
        logger.warning("SB3 unavailable — skipping RL training: %s", exc)
    except Exception as exc:
        logger.error("RL training failed: %s", exc, exc_info=True)


def main() -> None:
    parser = argparse.ArgumentParser(description="Train GNN+PPO pipeline")
    parser.add_argument("--config", default="configs/example.yaml")
    parser.add_argument("--use-real-backend", action="store_true",
                        help="Blend deployer measurements during RL training")
    parser.add_argument("--skip-gnn", action="store_true",
                        help="Skip GNN supervised training")
    parser.add_argument("--gnn-samples", type=int, default=5000,
                        help="Synthetic training samples for GNN")
    parser.add_argument("--ledger", default="storage/evolution.db",
                        help="Path for SQLite evolution ledger")
    args = parser.parse_args()

    config_path = Path(args.config)
    if not config_path.exists():
        logger.error("Config not found: %s", config_path)
        sys.exit(1)

    constraints = load_constraints(args.config)
    rl_cfg = load_rl_config(args.config)
    seed = rl_cfg.get("seed", 42)

    logger.info("Config: %s | seed: %d | real backend: %s", args.config, seed, args.use_real_backend)
    logger.info("Constraints: %s", constraints)

    if not args.skip_gnn:
        train_gnn(constraints, seed=seed, n_samples=args.gnn_samples)

    train_rl(
        constraints=constraints,
        rl_cfg=rl_cfg,
        use_real_backend=args.use_real_backend,
        ledger_path=args.ledger,
    )

    logger.info("All training phases complete.")


if __name__ == "__main__":
    main()
