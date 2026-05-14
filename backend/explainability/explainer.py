"""
Explainability Engine.
Generates human-readable explanations for architectural decisions.
"""
from typing import List, Dict, Any, Optional
from backend.models.schemas import (
    ArchitectureGraph, SimulationResult, InfraConstraints,
    ComponentType, ExplanationEntry, ActionType
)

import logging

logger = logging.getLogger(__name__)


class ExplainabilityEngine:
    """
    Generates explanations for why specific architectural decisions were made.
    Analyzes architecture topology, simulation results, and constraints.
    """

    def __init__(self, constraints: InfraConstraints):
        self.constraints = constraints

    def explain_architecture(
        self,
        architecture: ArchitectureGraph,
        sim_result: Optional[SimulationResult] = None,
    ) -> List[ExplanationEntry]:
        """Generate explanations for the entire architecture."""
        explanations = []

        # Analyze component decisions
        explanations.extend(self._explain_components(architecture))

        # Analyze performance-based decisions
        if sim_result:
            explanations.extend(self._explain_performance(architecture, sim_result))

        # Analyze constraint alignment
        explanations.extend(self._explain_constraints(architecture))

        return explanations

    def explain_action(
        self,
        action: ActionType,
        before_metrics: SimulationResult,
        after_metrics: SimulationResult,
    ) -> ExplanationEntry:
        """Explain why a specific action was taken."""
        evidence = {
            "latency_before": before_metrics.avg_latency_ms,
            "latency_after": after_metrics.avg_latency_ms,
            "cost_before": before_metrics.total_cost_monthly,
            "cost_after": after_metrics.total_cost_monthly,
            "reliability_before": before_metrics.reliability,
            "reliability_after": after_metrics.reliability,
        }

        reason = self._generate_action_reason(action, before_metrics, after_metrics)
        confidence = self._calculate_confidence(before_metrics, after_metrics)

        return ExplanationEntry(
            action=action,
            reason=reason,
            evidence=evidence,
            confidence=confidence,
        )

    def _explain_components(self, arch: ArchitectureGraph) -> List[ExplanationEntry]:
        """Explain why specific components are present."""
        explanations = []
        node_types = {n.component_type for n in arch.nodes}

        if ComponentType.LOAD_BALANCER in node_types:
            explanations.append(ExplanationEntry(
                action=ActionType.ADD_LOAD_BALANCER,
                reason=(
                    f"Load balancer added because expected traffic of "
                    f"{self.constraints.expected_rps} RPS exceeds single-server capacity. "
                    f"Distributes load across backend replicas for better throughput."
                ),
                evidence={"expected_rps": self.constraints.expected_rps},
                confidence=0.95,
            ))

        if ComponentType.REDIS_CACHE in node_types:
            explanations.append(ExplanationEntry(
                action=ActionType.ADD_CACHE,
                reason=(
                    f"Redis cache added because latency requirement of "
                    f"{self.constraints.max_latency_ms}ms is tight. "
                    f"Caching reduces database query load and improves response times "
                    f"for frequently accessed data."
                ),
                evidence={"max_latency_ms": self.constraints.max_latency_ms},
                confidence=0.90,
            ))

        if ComponentType.MESSAGE_QUEUE in node_types:
            explanations.append(ExplanationEntry(
                action=ActionType.ADD_QUEUE,
                reason=(
                    f"Message queue added to decouple synchronous processing. "
                    f"With scalability factor of {self.constraints.scalability_factor}x, "
                    f"async processing prevents request timeouts during traffic spikes."
                ),
                evidence={"scalability_factor": self.constraints.scalability_factor},
                confidence=0.85,
            ))

        db_nodes = [n for n in arch.nodes if n.component_type == ComponentType.POSTGRESQL]
        if len(db_nodes) > 1:
            explanations.append(ExplanationEntry(
                action=ActionType.REPLICATE_DB,
                reason=(
                    f"Database replicated {len(db_nodes)} times because reliability "
                    f"requirement of {self.constraints.min_reliability} demands redundancy. "
                    f"Read replicas also improve query throughput."
                ),
                evidence={
                    "min_reliability": self.constraints.min_reliability,
                    "db_count": len(db_nodes),
                },
                confidence=0.92,
            ))

        return explanations

    def _explain_performance(
        self, arch: ArchitectureGraph, sim_result: SimulationResult
    ) -> List[ExplanationEntry]:
        """Explain performance characteristics."""
        explanations = []

        if sim_result.bottlenecks:
            explanations.append(ExplanationEntry(
                action=ActionType.SPLIT_SERVICE,
                reason=(
                    f"Performance analysis identified bottlenecks at: "
                    f"{', '.join(sim_result.bottlenecks[:3])}. "
                    f"These components are limiting overall system throughput."
                ),
                evidence={"bottlenecks": sim_result.bottlenecks},
                confidence=0.88,
            ))

        if sim_result.avg_latency_ms > self.constraints.max_latency_ms:
            explanations.append(ExplanationEntry(
                action=ActionType.ADD_CACHE,
                reason=(
                    f"Current average latency ({sim_result.avg_latency_ms:.1f}ms) "
                    f"exceeds target ({self.constraints.max_latency_ms}ms). "
                    f"Recommend adding caching or increasing replicas."
                ),
                evidence={
                    "current_latency": sim_result.avg_latency_ms,
                    "target_latency": self.constraints.max_latency_ms,
                },
                confidence=0.93,
            ))

        return explanations

    def _explain_constraints(self, arch: ArchitectureGraph) -> List[ExplanationEntry]:
        """Explain constraint-driven decisions."""
        explanations = []

        if self.constraints.expected_users > 10000:
            explanations.append(ExplanationEntry(
                action=ActionType.INCREASE_REPLICAS,
                reason=(
                    f"Enterprise-grade architecture chosen because expected user base "
                    f"of {self.constraints.expected_users:,} requires high availability "
                    f"and horizontal scaling capability."
                ),
                evidence={"expected_users": self.constraints.expected_users},
                confidence=0.90,
            ))

        return explanations

    def _generate_action_reason(
        self, action: ActionType,
        before: SimulationResult,
        after: SimulationResult,
    ) -> str:
        """Generate reason for a specific action based on before/after comparison."""
        reasons = {
            ActionType.ADD_CACHE: (
                f"Redis cache added because database latency was a bottleneck. "
                f"Latency improved from {before.avg_latency_ms:.1f}ms to {after.avg_latency_ms:.1f}ms."
            ),
            ActionType.REMOVE_CACHE: (
                f"Cache removed because the cost savings "
                f"(${before.total_cost_monthly:.0f} → ${after.total_cost_monthly:.0f}) "
                f"outweigh the minor latency increase."
            ),
            ActionType.REPLICATE_DB: (
                f"Database replicated to improve reliability from "
                f"{before.reliability:.4f} to {after.reliability:.4f} and distribute read load."
            ),
            ActionType.SPLIT_SERVICE: (
                f"Service split to isolate concerns and improve fault isolation. "
                f"Scalability improved from {before.scalability_score:.3f} to {after.scalability_score:.3f}."
            ),
            ActionType.MERGE_SERVICES: (
                f"Services merged to reduce inter-service communication overhead. "
                f"Cost reduced from ${before.total_cost_monthly:.0f} to ${after.total_cost_monthly:.0f}."
            ),
            ActionType.ADD_QUEUE: (
                f"Message queue added to decouple synchronous bottlenecks. "
                f"Enables async processing for improved throughput."
            ),
            ActionType.INCREASE_REPLICAS: (
                f"Replicas increased to handle higher load. "
                f"Throughput improved from {before.throughput_rps:.0f} to {after.throughput_rps:.0f} RPS."
            ),
            ActionType.REDUCE_REPLICAS: (
                f"Replicas reduced to cut costs while maintaining acceptable performance. "
                f"Monthly cost: ${before.total_cost_monthly:.0f} → ${after.total_cost_monthly:.0f}."
            ),
            ActionType.ADD_LOAD_BALANCER: (
                f"Load balancer added to distribute traffic across service instances. "
                f"Improves fault tolerance and enables horizontal scaling."
            ),
            ActionType.REMOVE_COMPONENT: (
                f"Non-essential component removed to reduce infrastructure complexity and cost."
            ),
        }
        return reasons.get(action, f"Action {action.value} applied to optimize architecture.")

    def _calculate_confidence(
        self, before: SimulationResult, after: SimulationResult
    ) -> float:
        """Calculate confidence in the decision based on metric improvements."""
        improvements = 0
        total = 4

        if after.avg_latency_ms <= before.avg_latency_ms:
            improvements += 1
        if after.total_cost_monthly <= before.total_cost_monthly:
            improvements += 1
        if after.reliability >= before.reliability:
            improvements += 1
        if after.scalability_score >= before.scalability_score:
            improvements += 1

        return round(improvements / total, 2)
