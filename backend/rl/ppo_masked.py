"""
PPO + action masking training pipeline.

Uses Stable-Baselines3 with MaskablePPO (sb3-contrib) or falls back to
standard PPO with manual action filtering.

Two-phase training:
  Phase 1 (simulator) — reward from closed_form.score()
  Phase 2 (real)      — every N steps call deployer for real metrics
"""
from __future__ import annotations

import logging
import os
import time
from pathlib import Path
from typing import Any, Callable

import numpy as np

logger = logging.getLogger(__name__)

try:
    from sb3_contrib import MaskablePPO
    from sb3_contrib.common.maskable.policies import MaskableActorCriticPolicy
    HAS_MASKED_PPO = True
except ImportError:
    logger.warning("sb3-contrib not available — using standard PPO without masking")
    HAS_MASKED_PPO = False

try:
    from stable_baselines3 import PPO
    from stable_baselines3.common.callbacks import BaseCallback, EvalCallback
    from stable_baselines3.common.monitor import Monitor
    from stable_baselines3.common.env_checker import check_env
    HAS_SB3 = True
except ImportError:
    logger.warning("stable-baselines3 not available")
    HAS_SB3 = False

from backend.models.schemas import InfraConstraints
from backend.rl.environment import InfraOptimizationEnv
from backend.rl.rewards import RewardCalculator


MODELS_DIR = Path(__file__).parents[1] / "trained_models"
MODELS_DIR.mkdir(exist_ok=True)


class LedgerCallback:
    """
    After each step, write (graph_json, metrics, action, reward, seed) to the
    SQLite evolution ledger.  Imports lazily to avoid circular deps.
    """

    def __init__(self, design_id: str, seed: int) -> None:
        self.design_id = design_id
        self.seed = seed
        self._ledger: Any = None

    def _get_ledger(self):
        if self._ledger is None:
            try:
                from storage.ledger import EvolutionLedger
                self._ledger = EvolutionLedger()
            except Exception:
                pass
        return self._ledger

    def record(self, episode: int, step: int, action: int, reward: float, metrics: dict, graph_json: dict) -> None:
        ledger = self._get_ledger()
        if ledger is None:
            return
        ledger.record(
            design_id=self.design_id,
            episode=episode,
            step=step,
            action_taken=str(action),
            graph_hash=str(hash(str(graph_json))),
            metrics=metrics,
            reward=reward,
            seed=self.seed,
        )


class RealBackendRewardWrapper:
    """
    Wraps InfraOptimizationEnv so that every N steps the reward is
    computed from the real deployer instead of the NetworkX simulator.
    """

    def __init__(
        self,
        env: InfraOptimizationEnv,
        deployer_url: str,
        real_every_n: int = 10,
    ) -> None:
        self.env = env
        self.deployer_url = deployer_url
        self.real_every_n = real_every_n
        self._step_count = 0
        import httpx
        self._client = httpx.Client(timeout=120.0)

    def step(self, action: int):
        obs, reward, terminated, truncated, info = self.env.step(action)
        self._step_count += 1

        if self._step_count % self.real_every_n == 0:
            real_reward = self._get_real_reward(info)
            if real_reward is not None:
                # Blend: 70% real, 30% simulator
                reward = 0.7 * real_reward + 0.3 * reward
                info["real_reward"] = real_reward

        return obs, reward, terminated, truncated, info

    def _get_real_reward(self, info: dict) -> float | None:
        arch = self.env.current_architecture
        if arch is None:
            return None
        try:
            blueprint = {
                "nodes": [
                    {
                        "id": n.id,
                        "label": n.label,
                        "component_type": n.component_type.value,
                        "replicas": n.metadata.replicas,
                    }
                    for n in arch.nodes
                ],
                "edges": [
                    {"source": e.source, "target": e.target, "protocol": e.edge_type.value}
                    for e in arch.edges
                ],
                "constraints": arch.constraints.model_dump() if arch.constraints else {},
            }
            resp = self._client.post(f"{self.deployer_url}/deploy", json={"blueprint": blueprint})
            if resp.status_code == 200:
                metrics = resp.json()
                return self._metrics_to_reward(metrics, arch.constraints)
        except Exception as exc:
            logger.debug(f"Real reward fetch failed: {exc}")
        return None

    def _metrics_to_reward(self, metrics: dict, constraints: InfraConstraints | None) -> float:
        if constraints is None:
            return 0.0
        calculator = RewardCalculator(constraints)
        from backend.models.schemas import SimulationResult
        sim = SimulationResult(
            architecture_id="real",
            avg_latency_ms=metrics.get("latency_p95_ms", 200),
            p99_latency_ms=metrics.get("latency_p99_ms", 500),
            throughput_rps=metrics.get("throughput_rps", 100),
            reliability=1.0 - metrics.get("error_rate", 0),
            fault_tolerance_score=metrics.get("fault_tolerance", 0.5),
            scalability_score=metrics.get("scalability_score", 0.5),
            total_cost_monthly=metrics.get("cost_monthly_usd", 9999),
        )
        reward, _ = calculator.compute_reward(sim, None)
        return reward


def train_ppo(
    constraints: InfraConstraints,
    design_id: str,
    total_timesteps: int = 50_000,
    seed: int = 42,
    real_backend_url: str | None = None,
    real_every_n: int = 10,
    tensorboard_log: str | None = None,
) -> dict[str, Any]:
    """
    Train PPO (masked if available) on the infrastructure optimization env.

    Returns:
        dict with keys: model_path, best_reward, final_arch, history
    """
    if not HAS_SB3:
        raise ImportError("stable-baselines3 is required for RL training")

    env = InfraOptimizationEnv(constraints=constraints, max_steps=50, sim_requests=3000)

    if real_backend_url:
        wrapped = RealBackendRewardWrapper(env, real_backend_url, real_every_n)
        # Monkey-patch step on the env for SB3 compatibility
        env.step = wrapped.step  # type: ignore[method-assign]

    env = Monitor(env)

    ledger_cb = LedgerCallback(design_id=design_id, seed=seed)

    ppo_kwargs: dict[str, Any] = {
        "policy": "MlpPolicy",
        "env": env,
        "learning_rate": 3e-4,
        "n_steps": 512,
        "batch_size": 64,
        "n_epochs": 10,
        "gamma": 0.99,
        "gae_lambda": 0.95,
        "clip_range": 0.2,
        "verbose": 1,
        "seed": seed,
    }
    if tensorboard_log:
        ppo_kwargs["tensorboard_log"] = tensorboard_log

    if HAS_MASKED_PPO:
        model = MaskablePPO(MaskableActorCriticPolicy, **{k: v for k, v in ppo_kwargs.items() if k != "policy"})
    else:
        model = PPO(**ppo_kwargs)

    logger.info(f"Starting PPO training: {total_timesteps} timesteps, seed={seed}")
    t0 = time.time()

    model.learn(total_timesteps=total_timesteps, progress_bar=True)

    elapsed = time.time() - t0
    logger.info(f"Training complete in {elapsed:.1f}s")

    model_path = str(MODELS_DIR / f"ppo_{design_id}_{seed}.zip")
    model.save(model_path)
    logger.info(f"Model saved to {model_path}")

    # Extract best architecture from env
    inner_env = env.env if hasattr(env, "env") else env
    best_arch = getattr(inner_env, "best_architecture", None)
    history   = getattr(inner_env, "history", [])

    return {
        "model_path": model_path,
        "best_reward": getattr(inner_env, "best_reward", 0.0),
        "final_arch": best_arch,
        "history": history,
        "elapsed_seconds": elapsed,
    }


def load_and_run(
    model_path: str,
    constraints: InfraConstraints,
    n_episodes: int = 5,
    seed: int = 42,
) -> list[dict]:
    """Load a saved model and run inference episodes."""
    if not HAS_SB3:
        raise ImportError("stable-baselines3 required")

    env = InfraOptimizationEnv(constraints=constraints, max_steps=50)

    if HAS_MASKED_PPO:
        model = MaskablePPO.load(model_path, env=env)
    else:
        model = PPO.load(model_path, env=env)

    results = []
    for ep in range(n_episodes):
        obs, _ = env.reset(seed=seed + ep)
        done = False
        episode_reward = 0.0
        while not done:
            action, _ = model.predict(obs, deterministic=True)
            obs, reward, terminated, truncated, info = env.step(int(action))
            episode_reward += reward
            done = terminated or truncated
        results.append({
            "episode": ep,
            "total_reward": episode_reward,
            "arch_id": env.current_architecture.id if env.current_architecture else None,
            "sim_result": env.current_sim_result.model_dump() if env.current_sim_result else None,
        })

    return results
