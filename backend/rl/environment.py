"""
Gymnasium-compatible RL Environment for architecture optimization.
Wraps the simulator to provide state/action/reward loop.
"""
import gymnasium as gym
from gymnasium import spaces
import numpy as np
from typing import Optional, Dict, Any, Tuple, List
from copy import deepcopy

from backend.models.schemas import (
    ArchitectureGraph, InfraConstraints, SimulationResult, RLTrainingStep, ActionType
)
from backend.graph_generator.generator import ArchitectureGenerator
from backend.simulator.engine import SimulationEngine
from backend.gnn.encoder import GraphEncoder
from backend.gnn.utils import get_simple_embedding
from backend.rl.actions import (
    apply_action, get_valid_actions, ACTION_TYPES, NUM_ACTIONS
)
from backend.rl.rewards import RewardCalculator

import logging

logger = logging.getLogger(__name__)


class InfraOptimizationEnv(gym.Env):
    """
    Gymnasium environment for infrastructure architecture optimization.

    State: graph embedding + constraint features + current metrics
    Action: discrete architecture modifications
    Reward: multi-objective score based on latency/cost/reliability/scalability
    """

    metadata = {"render_modes": ["human"]}

    def __init__(
        self,
        constraints: InfraConstraints,
        max_steps: int = 50,
        sim_requests: int = 3000,
    ):
        super().__init__()

        self.constraints = constraints
        self.max_steps = max_steps
        self.sim_requests = sim_requests

        # Components
        self.simulator = SimulationEngine()
        self.encoder = GraphEncoder()
        self.reward_calculator = RewardCalculator(constraints)

        # Determine embedding dimension
        self.embedding_dim = self.encoder.embedding_dim
        # State = embedding + constraints (7 features) + metrics (7 features)
        self.state_dim = self.embedding_dim + 7 + 7

        # Action and observation spaces
        self.action_space = spaces.Discrete(NUM_ACTIONS)
        self.observation_space = spaces.Box(
            low=-np.inf, high=np.inf,
            shape=(self.state_dim,),
            dtype=np.float32,
        )

        # Internal state
        self.current_architecture: Optional[ArchitectureGraph] = None
        self.current_sim_result: Optional[SimulationResult] = None
        self.prev_sim_result: Optional[SimulationResult] = None
        self.step_count = 0
        self.history: List[RLTrainingStep] = []
        self.best_reward = float("-inf")
        self.best_architecture: Optional[ArchitectureGraph] = None

    def reset(
        self, seed: Optional[int] = None, options: Optional[Dict] = None
    ) -> Tuple[np.ndarray, Dict]:
        """Reset the environment with a new initial architecture."""
        super().reset(seed=seed)

        # Generate initial architecture
        generator = ArchitectureGenerator(self.constraints)
        architectures = generator.generate(num_candidates=1)
        self.current_architecture = architectures[0]

        # Run initial simulation
        self.current_sim_result = self.simulator.simulate(
            self.current_architecture,
            num_requests=self.sim_requests,
        )
        self.prev_sim_result = None
        self.step_count = 0
        self.history = []

        obs = self._get_observation()
        info = self._get_info()

        return obs, info

    def step(self, action: int) -> Tuple[np.ndarray, float, bool, bool, Dict]:
        """
        Apply an action and return the new state.
        """
        self.step_count += 1

        # Apply action to architecture
        new_arch, explanation = apply_action(self.current_architecture, action)

        # Simulate the new architecture
        new_sim_result = self.simulator.simulate(
            new_arch, num_requests=self.sim_requests
        )

        # Calculate reward
        reward, reward_components = self.reward_calculator.compute_reward(
            new_sim_result, self.current_sim_result
        )

        # Track best
        if reward > self.best_reward:
            self.best_reward = reward
            self.best_architecture = deepcopy(new_arch)

        # Record training step
        training_step = RLTrainingStep(
            episode=0,  # Set by agent
            step=self.step_count,
            action={"action_type": ACTION_TYPES[action % NUM_ACTIONS].value},
            reward=reward,
            state_metrics={
                "avg_latency_ms": new_sim_result.avg_latency_ms,
                "cost": new_sim_result.total_cost_monthly,
                "reliability": new_sim_result.reliability,
                "scalability": new_sim_result.scalability_score,
                "throughput_rps": new_sim_result.throughput_rps,
            },
            explanation=explanation,
        )
        self.history.append(training_step)

        # Update state
        self.prev_sim_result = self.current_sim_result
        self.current_sim_result = new_sim_result
        self.current_architecture = new_arch

        # Check termination
        terminated = self.step_count >= self.max_steps
        truncated = False

        # Early termination if constraints are perfectly satisfied
        satisfaction = self.reward_calculator.get_constraint_satisfaction(new_sim_result)
        if all(satisfaction.values()) and reward > 0.8:
            terminated = True

        obs = self._get_observation()
        info = self._get_info()
        info["reward_components"] = reward_components
        info["explanation"] = explanation
        info["constraint_satisfaction"] = satisfaction

        return obs, reward, terminated, truncated, info

    def _get_observation(self) -> np.ndarray:
        """Build the observation vector."""
        # Graph embedding
        embedding = get_simple_embedding(
            self.current_architecture, dim=self.embedding_dim
        )

        # Constraint features (normalized)
        constraint_features = [
            self.constraints.expected_users / 100000,
            self.constraints.expected_rps / 50000,
            self.constraints.max_latency_ms / 1000,
            self.constraints.budget_monthly_usd / 50000,
            self.constraints.min_reliability,
            self.constraints.scalability_factor / 10,
            len(self.constraints.compliance) / 5,
        ]

        # Current metric features (normalized)
        if self.current_sim_result:
            metric_features = [
                self.current_sim_result.avg_latency_ms / 1000,
                self.current_sim_result.p99_latency_ms / 5000,
                self.current_sim_result.throughput_rps / 50000,
                self.current_sim_result.reliability,
                self.current_sim_result.fault_tolerance_score,
                self.current_sim_result.scalability_score,
                self.current_sim_result.total_cost_monthly / 50000,
            ]
        else:
            metric_features = [0.0] * 7

        # Concatenate
        obs = np.array(
            embedding + constraint_features + metric_features,
            dtype=np.float32,
        )

        # Pad or truncate to match observation space
        if len(obs) < self.state_dim:
            obs = np.pad(obs, (0, self.state_dim - len(obs)))
        elif len(obs) > self.state_dim:
            obs = obs[:self.state_dim]

        return obs

    def _get_info(self) -> Dict[str, Any]:
        """Return auxiliary info."""
        return {
            "step": self.step_count,
            "architecture_id": self.current_architecture.id if self.current_architecture else None,
            "num_nodes": len(self.current_architecture.nodes) if self.current_architecture else 0,
            "num_edges": len(self.current_architecture.edges) if self.current_architecture else 0,
            "sim_result": self.current_sim_result.model_dump() if self.current_sim_result else None,
            "best_reward": self.best_reward,
        }

    def render(self, mode="human"):
        """Render current state."""
        if self.current_sim_result:
            print(f"\n--- Step {self.step_count} ---")
            print(f"  Nodes: {len(self.current_architecture.nodes)}")
            print(f"  Edges: {len(self.current_architecture.edges)}")
            print(f"  Avg Latency: {self.current_sim_result.avg_latency_ms:.2f}ms")
            print(f"  Cost: ${self.current_sim_result.total_cost_monthly:.2f}/mo")
            print(f"  Reliability: {self.current_sim_result.reliability:.4f}")
            print(f"  Scalability: {self.current_sim_result.scalability_score:.4f}")
