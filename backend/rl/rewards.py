"""
Multi-objective reward function for RL-based architecture optimization.
Balances latency, cost, reliability, and scalability.
"""
from backend.models.schemas import SimulationResult, InfraConstraints
from typing import Dict, Tuple

import logging

logger = logging.getLogger(__name__)


class RewardCalculator:
    """
    Computes multi-objective rewards for architecture optimization.
    Rewards are shaped to encourage:
    - Lower latency
    - Lower cost
    - Higher reliability
    - Higher scalability
    """

    def __init__(
        self,
        constraints: InfraConstraints,
        weights: Dict[str, float] = None,
    ):
        self.constraints = constraints
        self.weights = weights or {
            "latency": 0.30,
            "cost": 0.25,
            "reliability": 0.25,
            "scalability": 0.20,
        }

    def compute_reward(
        self,
        sim_result: SimulationResult,
        prev_result: SimulationResult = None,
    ) -> Tuple[float, Dict[str, float]]:
        """
        Compute the total reward and component-wise breakdown.
        Returns (total_reward, reward_components).
        """
        components = {}

        # ── Latency reward ──
        # Positive reward for being under the constraint, negative for over
        target_latency = self.constraints.max_latency_ms
        latency_ratio = sim_result.avg_latency_ms / max(target_latency, 1)

        if latency_ratio <= 1.0:
            # Under budget: reward scales with how much under
            components["latency"] = 1.0 - (latency_ratio * 0.5)
        else:
            # Over budget: increasingly negative
            components["latency"] = -1.0 * (latency_ratio - 1.0)

        # ── Cost reward ──
        target_cost = self.constraints.budget_monthly_usd
        cost_ratio = sim_result.total_cost_monthly / max(target_cost, 1)

        if cost_ratio <= 1.0:
            components["cost"] = 1.0 - (cost_ratio * 0.3)
        else:
            components["cost"] = -0.5 * (cost_ratio - 1.0)

        # ── Reliability reward ──
        target_reliability = self.constraints.min_reliability
        if sim_result.reliability >= target_reliability:
            excess = sim_result.reliability - target_reliability
            components["reliability"] = 0.5 + min(0.5, excess * 100)
        else:
            gap = target_reliability - sim_result.reliability
            components["reliability"] = -2.0 * gap * 100

        # ── Scalability reward ──
        components["scalability"] = sim_result.scalability_score

        # ── Improvement bonus ──
        improvement_bonus = 0.0
        if prev_result:
            if sim_result.avg_latency_ms < prev_result.avg_latency_ms:
                improvement_bonus += 0.1
            if sim_result.total_cost_monthly < prev_result.total_cost_monthly:
                improvement_bonus += 0.1
            if sim_result.reliability > prev_result.reliability:
                improvement_bonus += 0.1
            if sim_result.scalability_score > prev_result.scalability_score:
                improvement_bonus += 0.05

        # ── Penalty for too many nodes (complexity cost) ──
        num_nodes = len([b for b in sim_result.bottlenecks]) if sim_result.bottlenecks else 0
        complexity_penalty = -0.01 * max(0, num_nodes - 3)

        # ── Compute weighted total ──
        total = sum(
            self.weights.get(k, 0) * v
            for k, v in components.items()
        )
        total += improvement_bonus + complexity_penalty

        components["improvement_bonus"] = improvement_bonus
        components["complexity_penalty"] = complexity_penalty
        components["total"] = total

        return total, components

    def get_constraint_satisfaction(
        self, sim_result: SimulationResult
    ) -> Dict[str, bool]:
        """Check which constraints are satisfied."""
        return {
            "latency_ok": sim_result.avg_latency_ms <= self.constraints.max_latency_ms,
            "cost_ok": sim_result.total_cost_monthly <= self.constraints.budget_monthly_usd,
            "reliability_ok": sim_result.reliability >= self.constraints.min_reliability,
            "throughput_ok": sim_result.throughput_rps >= self.constraints.expected_rps,
        }
