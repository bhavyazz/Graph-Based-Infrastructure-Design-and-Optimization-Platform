"""
RL Agent for architecture optimization.
Supports Stable-Baselines3 PPO as well as a simpler built-in agent.
"""
import numpy as np
import json
import time
from typing import Dict, List, Optional, Any, Tuple
from copy import deepcopy
from pathlib import Path

from backend.models.schemas import (
    InfraConstraints, ArchitectureGraph, RLTrainingStep, RLTrainingSession
)
from backend.rl.environment import InfraOptimizationEnv
from backend.rl.actions import ACTION_TYPES, NUM_ACTIONS
from backend.config import RL_CONFIG, MODELS_DIR

import logging

logger = logging.getLogger(__name__)

# Try importing Stable-Baselines3
try:
    from stable_baselines3 import PPO
    from stable_baselines3.common.callbacks import BaseCallback
    HAS_SB3 = True
except ImportError:
    HAS_SB3 = False
    logger.info("Stable-Baselines3 not available. Using built-in agent.")


class TrainingProgressCallback(BaseCallback if HAS_SB3 else object):
    """Callback to track training progress for visualization."""

    def __init__(self, verbose=0):
        if HAS_SB3:
            super().__init__(verbose)
        self.episode_rewards = []
        self.episode_lengths = []
        self.current_episode_reward = 0
        self.current_episode_length = 0
        self.training_data = []

    def _on_step(self) -> bool:
        self.current_episode_reward += self.locals.get("rewards", [0])[0]
        self.current_episode_length += 1

        # Check for episode end
        dones = self.locals.get("dones", [False])
        if any(dones):
            self.episode_rewards.append(self.current_episode_reward)
            self.episode_lengths.append(self.current_episode_length)
            self.training_data.append({
                "episode": len(self.episode_rewards),
                "reward": self.current_episode_reward,
                "length": self.current_episode_length,
            })
            self.current_episode_reward = 0
            self.current_episode_length = 0

        return True


class BuiltInAgent:
    """
    A simpler exploration/exploitation agent for when SB3 is not available.
    Uses epsilon-greedy action selection with reward tracking.
    """

    def __init__(
        self,
        env: InfraOptimizationEnv,
        epsilon_start: float = 1.0,
        epsilon_end: float = 0.05,
        epsilon_decay: float = 0.995,
    ):
        self.env = env
        self.epsilon = epsilon_start
        self.epsilon_end = epsilon_end
        self.epsilon_decay = epsilon_decay

        # Simple Q-table approximation using action reward history
        self.action_rewards: Dict[int, List[float]] = {i: [] for i in range(NUM_ACTIONS)}

    def select_action(self, obs: np.ndarray) -> int:
        """Select action using epsilon-greedy strategy."""
        if np.random.random() < self.epsilon:
            # Explore
            return np.random.randint(NUM_ACTIONS)
        else:
            # Exploit: pick action with highest average reward
            avg_rewards = {}
            for a, rewards in self.action_rewards.items():
                if rewards:
                    avg_rewards[a] = np.mean(rewards[-20:])  # Last 20 experiences
                else:
                    avg_rewards[a] = 0.0

            return max(avg_rewards, key=avg_rewards.get)

    def update(self, action: int, reward: float):
        """Update action reward history."""
        self.action_rewards[action].append(reward)
        self.epsilon = max(self.epsilon_end, self.epsilon * self.epsilon_decay)

    def train(
        self,
        num_episodes: int = 50,
        max_steps: int = 30,
        callback=None,
    ) -> Dict[str, Any]:
        """Train the agent."""
        all_history = []
        episode_rewards = []
        best_total_reward = float("-inf")
        best_architecture = None

        for episode in range(num_episodes):
            obs, info = self.env.reset()
            episode_reward = 0
            episode_history = []

            for step in range(max_steps):
                action = self.select_action(obs)
                obs, reward, terminated, truncated, info = self.env.step(action)

                self.update(action, reward)
                episode_reward += reward

                step_data = {
                    "episode": episode + 1,
                    "step": step + 1,
                    "action": ACTION_TYPES[action % NUM_ACTIONS].value,
                    "reward": round(reward, 4),
                    "total_reward": round(episode_reward, 4),
                    "metrics": info.get("sim_result", {}),
                    "explanation": info.get("explanation", ""),
                    "epsilon": round(self.epsilon, 4),
                }
                episode_history.append(step_data)

                if terminated or truncated:
                    break

            episode_rewards.append(episode_reward)
            all_history.extend(episode_history)

            if episode_reward > best_total_reward:
                best_total_reward = episode_reward
                best_architecture = deepcopy(self.env.current_architecture)

            if callback:
                callback(episode + 1, episode_reward, self.env.current_architecture)

            logger.info(
                f"Episode {episode+1}/{num_episodes}: "
                f"reward={episode_reward:.3f}, "
                f"epsilon={self.epsilon:.3f}, "
                f"nodes={len(self.env.current_architecture.nodes)}"
            )

        return {
            "episode_rewards": episode_rewards,
            "history": all_history,
            "best_reward": best_total_reward,
            "best_architecture": best_architecture,
            "final_epsilon": self.epsilon,
        }


class OptimizationAgent:
    """
    High-level agent that manages RL-based architecture optimization.
    Supports both SB3 and built-in agents.
    """

    def __init__(self, constraints: InfraConstraints):
        self.constraints = constraints
        self.env = InfraOptimizationEnv(
            constraints=constraints,
            max_steps=RL_CONFIG["max_steps_per_episode"],
        )
        self.session: Optional[RLTrainingSession] = None
        self.sb3_model = None
        self.builtin_agent = None

    def optimize(
        self,
        architecture: Optional[ArchitectureGraph] = None,
        max_iterations: int = 50,
        use_sb3: bool = True,
        progress_callback=None,
    ) -> Dict[str, Any]:
        """
        Run the optimization loop.

        Returns dict with:
        - original_architecture
        - optimized_architecture
        - training_history
        - improvements
        - explanations
        """
        start_time = time.time()

        # Initialize session
        self.session = RLTrainingSession(constraints=self.constraints)
        self.session.status = "training"

        # Set initial architecture if provided
        if architecture:
            self.env.current_architecture = deepcopy(architecture)
            self.env.current_sim_result = self.env.simulator.simulate(
                architecture, num_requests=self.env.sim_requests
            )

        original_arch = deepcopy(self.env.current_architecture) if self.env.current_architecture else None

        # Run initial reset if no architecture
        if original_arch is None:
            obs, info = self.env.reset()
            original_arch = deepcopy(self.env.current_architecture)

        # Get original metrics
        original_metrics = self.env.simulator.simulate(original_arch)

        # Choose agent
        if use_sb3 and HAS_SB3:
            result = self._train_sb3(max_iterations, progress_callback)
        else:
            result = self._train_builtin(max_iterations, progress_callback)

        # Compute improvements
        optimized_arch = result["best_architecture"] or self.env.current_architecture
        optimized_metrics = self.env.simulator.simulate(optimized_arch)

        improvements = {
            "latency_reduction_pct": round(
                (1 - optimized_metrics.avg_latency_ms / max(original_metrics.avg_latency_ms, 0.01)) * 100, 2
            ),
            "cost_change_pct": round(
                (optimized_metrics.total_cost_monthly / max(original_metrics.total_cost_monthly, 0.01) - 1) * 100, 2
            ),
            "reliability_improvement": round(
                optimized_metrics.reliability - original_metrics.reliability, 6
            ),
            "scalability_improvement": round(
                optimized_metrics.scalability_score - original_metrics.scalability_score, 4
            ),
        }

        # Collect explanations
        explanations = []
        for step in result.get("history", []):
            if step.get("explanation"):
                explanations.append({
                    "step": step["step"],
                    "action": step["action"],
                    "explanation": step["explanation"],
                    "reward": step["reward"],
                })

        # Update session
        self.session.status = "completed"
        self.session.best_reward = result["best_reward"]
        self.session.best_architecture_id = optimized_arch.id
        self.session.episodes_completed = max_iterations

        elapsed = time.time() - start_time

        return {
            "original_architecture": original_arch,
            "optimized_architecture": optimized_arch,
            "original_metrics": original_metrics,
            "optimized_metrics": optimized_metrics,
            "training_history": result.get("history", []),
            "episode_rewards": result.get("episode_rewards", []),
            "improvements": improvements,
            "explanations": explanations,
            "training_time_s": round(elapsed, 2),
            "session": self.session,
        }

    def _train_sb3(self, max_iterations: int, callback=None) -> Dict:
        """Train using Stable-Baselines3 PPO."""
        progress_cb = TrainingProgressCallback()

        self.sb3_model = PPO(
            "MlpPolicy",
            self.env,
            learning_rate=RL_CONFIG["learning_rate"],
            gamma=RL_CONFIG["gamma"],
            n_steps=min(RL_CONFIG["n_steps"], max_iterations * self.env.max_steps),
            batch_size=RL_CONFIG["batch_size"],
            n_epochs=RL_CONFIG["n_epochs"],
            verbose=0,
        )

        total_timesteps = max_iterations * self.env.max_steps
        self.sb3_model.learn(
            total_timesteps=total_timesteps,
            callback=progress_cb,
        )

        return {
            "episode_rewards": progress_cb.episode_rewards,
            "history": progress_cb.training_data,
            "best_reward": max(progress_cb.episode_rewards) if progress_cb.episode_rewards else 0,
            "best_architecture": self.env.best_architecture,
        }

    def _train_builtin(self, max_iterations: int, callback=None) -> Dict:
        """Train using built-in epsilon-greedy agent."""
        self.builtin_agent = BuiltInAgent(self.env)
        return self.builtin_agent.train(
            num_episodes=max_iterations,
            max_steps=self.env.max_steps,
            callback=callback,
        )

    def save_model(self, path: str = None):
        """Save trained model."""
        path = path or str(MODELS_DIR / "rl_model")
        if self.sb3_model:
            self.sb3_model.save(path)
            logger.info(f"SB3 model saved to {path}")

    def load_model(self, path: str = None):
        """Load trained model."""
        path = path or str(MODELS_DIR / "rl_model")
        if HAS_SB3:
            self.sb3_model = PPO.load(path, env=self.env)
            logger.info(f"SB3 model loaded from {path}")
