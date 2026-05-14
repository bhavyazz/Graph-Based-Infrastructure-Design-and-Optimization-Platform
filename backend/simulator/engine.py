"""
Distributed Systems Simulator Engine.
Estimates performance metrics for architecture graphs under various conditions.
Acts as the RL environment for training.
"""
import random
import math
import numpy as np
import networkx as nx
from typing import Dict, List, Optional, Tuple, Any
from copy import deepcopy

from backend.models.schemas import (
    ArchitectureGraph, SimulationResult, ComponentType, EdgeType
)
from backend.graph_generator.generator import to_networkx
from backend.graph_generator.components import get_monthly_cost
from backend.simulator.params import SimulatorParams, DEFAULT_PARAMS
from backend.simulator.scenarios import Scenario, ScenarioType, SCENARIOS

import logging

logger = logging.getLogger(__name__)


class SimulationEngine:
    """
    Core simulation engine that estimates infrastructure performance.
    Supports configurable parameters and various failure scenarios.
    """

    def __init__(self, params: Optional[SimulatorParams] = None):
        self.params = params or SimulatorParams()

    def simulate(
        self,
        architecture: ArchitectureGraph,
        scenario_name: str = "normal",
        num_requests: int = 10000,
    ) -> SimulationResult:
        """
        Run a full simulation of the architecture under the given scenario.
        Returns comprehensive performance metrics.
        """
        scenario = SCENARIOS.get(scenario_name, SCENARIOS["normal"])
        G = to_networkx(architecture)

        # Find request paths through the graph
        paths = self._find_request_paths(G)

        if not paths:
            return SimulationResult(
                architecture_id=architecture.id,
                avg_latency_ms=float("inf"),
                p99_latency_ms=float("inf"),
                throughput_rps=0,
                reliability=0,
                fault_tolerance_score=0,
                scalability_score=0,
                total_cost_monthly=self._calculate_total_cost(architecture),
                bottlenecks=["No valid request paths found"],
            )

        # Simulate individual requests
        latencies = []
        successes = 0
        failures = 0
        bottleneck_counts: Dict[str, int] = {}

        effective_rps = (
            self.params.get("traffic", "normal_rps", 1000) * scenario.rps_multiplier
        )

        for i in range(num_requests):
            # Determine current time in scenario
            t = (i / num_requests) * scenario.duration_s

            # Pick a random path
            path = random.choice(paths)

            # Simulate request through path
            result = self._simulate_request(G, path, scenario, t)

            if result["success"]:
                successes += 1
                latencies.append(result["total_latency_ms"])
            else:
                failures += 1

            if result.get("bottleneck"):
                bottleneck_counts[result["bottleneck"]] = (
                    bottleneck_counts.get(result["bottleneck"], 0) + 1
                )

        # Calculate aggregate metrics
        latencies_arr = np.array(latencies) if latencies else np.array([0])

        # Reliability = success rate
        reliability = successes / max(1, successes + failures)

        # Fault tolerance = how well the system handles failures
        fault_tolerance = self._calculate_fault_tolerance(G, architecture)

        # Scalability = how well throughput scales with load
        scalability = self._calculate_scalability(G, architecture, effective_rps)

        # Total cost
        total_cost = self._calculate_total_cost(architecture)

        # Top bottlenecks
        sorted_bottlenecks = sorted(
            bottleneck_counts.items(), key=lambda x: -x[1]
        )
        top_bottlenecks = [b[0] for b in sorted_bottlenecks[:5]]

        return SimulationResult(
            architecture_id=architecture.id,
            avg_latency_ms=round(float(np.mean(latencies_arr)), 2),
            p99_latency_ms=round(float(np.percentile(latencies_arr, 99)), 2),
            throughput_rps=round(effective_rps * reliability, 2),
            reliability=round(reliability, 6),
            fault_tolerance_score=round(fault_tolerance, 4),
            scalability_score=round(scalability, 4),
            total_cost_monthly=round(total_cost, 2),
            bottlenecks=top_bottlenecks,
            details={
                "scenario": scenario.name,
                "num_requests": num_requests,
                "successes": successes,
                "failures": failures,
                "latency_p50": round(float(np.percentile(latencies_arr, 50)), 2),
                "latency_p95": round(float(np.percentile(latencies_arr, 95)), 2),
                "latency_std": round(float(np.std(latencies_arr)), 2),
                "effective_rps": effective_rps,
            },
        )

    def _find_request_paths(self, G: nx.DiGraph) -> List[List[str]]:
        """Find all valid request paths from entry points to data stores."""
        # Find entry points (nodes with no incoming edges from outside)
        entry_types = {"cdn", "api_gateway"}
        entry_nodes = [
            n for n, d in G.nodes(data=True)
            if d.get("component_type") in entry_types
        ]

        if not entry_nodes:
            # Fall back to nodes with no predecessors
            entry_nodes = [n for n in G.nodes() if G.in_degree(n) == 0]

        # Find terminal nodes (data stores, etc.)
        terminal_types = {"postgresql", "redis_cache"}
        terminal_nodes = [
            n for n, d in G.nodes(data=True)
            if d.get("component_type") in terminal_types
        ]

        paths = []
        for entry in entry_nodes:
            for terminal in terminal_nodes:
                try:
                    for path in nx.all_simple_paths(G, entry, terminal, cutoff=10):
                        paths.append(path)
                except nx.NetworkXError:
                    continue

        # If no paths to terminals, use all paths from entry
        if not paths:
            for entry in entry_nodes:
                for node in G.nodes():
                    if node != entry:
                        try:
                            for path in nx.all_simple_paths(G, entry, node, cutoff=5):
                                if len(path) > 1:
                                    paths.append(path)
                        except nx.NetworkXError:
                            continue

        return paths[:50]  # Limit to avoid explosion

    def _simulate_request(
        self, G: nx.DiGraph, path: List[str], scenario: Scenario, time_s: float
    ) -> Dict[str, Any]:
        """Simulate a single request through a path."""
        total_latency = 0.0
        success = True
        bottleneck = None
        max_latency_component = (None, 0)

        for i, node_id in enumerate(path):
            node_data = G.nodes[node_id]
            comp_type = node_data.get("component_type", "backend_service")

            # Get latency for this component
            lat_range = self.params.get_latency_range(comp_type)
            base_latency = random.uniform(lat_range[0], lat_range[1])

            # Apply scenario modifiers
            if scenario.extra_latency_ms > 0:
                base_latency += scenario.extra_latency_ms * random.uniform(0.5, 1.5)

            # Cache hit/miss logic
            if comp_type == "redis_cache":
                cache_hit_ratio = (
                    scenario.cache_hit_ratio_override
                    if scenario.cache_hit_ratio_override is not None
                    else self.params.get("cache", "hit_ratio", 0.85)
                )
                if random.random() > cache_hit_ratio:
                    # Cache miss — add penalty
                    miss_penalty = self.params.get("cache", "miss_penalty_ms", 50)
                    base_latency += miss_penalty

            # Replication benefit
            replicas = node_data.get("replicas", 1)
            if replicas > 1:
                reduction = self.params.get("replication", "latency_reduction_factor", 0.7)
                base_latency *= reduction

            # Add network hop latency if not first node
            if i > 0:
                hop_range = self.params.get_latency_range("network_hop")
                base_latency += random.uniform(hop_range[0], hop_range[1])

            # Check for node failure
            reliability = self.params.get_reliability(comp_type)

            # Apply scenario failures
            if scenario.scenario_type == ScenarioType.DB_FAILURE:
                if comp_type == "postgresql" and scenario.failure_start_s <= time_s <= (
                    scenario.failure_start_s + scenario.failure_duration_s
                ):
                    if node_data.get("replicas", 1) <= 1:
                        success = False
                        bottleneck = f"DB failure: {node_id}"
                        break
                    else:
                        base_latency *= 2  # Failover penalty

            if scenario.scenario_type == ScenarioType.NODE_FAILURE:
                if node_id in scenario.failed_node_ids:
                    success = False
                    bottleneck = f"Node failure: {node_id}"
                    break

            # Random failure check
            if random.random() > reliability:
                success = False
                bottleneck = f"Random failure: {node_id} ({comp_type})"
                break

            # Packet loss
            if scenario.packet_loss_pct > 0 and random.random() * 100 < scenario.packet_loss_pct:
                base_latency *= 3  # Retry penalty

            # Track bottleneck
            if base_latency > max_latency_component[1]:
                max_latency_component = (node_id, base_latency)

            total_latency += base_latency

        # Apply traffic spike load factor
        if scenario.rps_multiplier > 1:
            ramp_factor = min(1.0, time_s / max(scenario.rps_ramp_up_s, 1))
            load_multiplier = 1 + (scenario.rps_multiplier - 1) * ramp_factor
            # Higher load = higher latency (queueing effect)
            queuing_factor = 1 + 0.5 * math.log(max(1, load_multiplier))
            total_latency *= queuing_factor

        return {
            "total_latency_ms": total_latency,
            "success": success,
            "bottleneck": max_latency_component[0] if success else bottleneck,
        }

    def _calculate_fault_tolerance(
        self, G: nx.DiGraph, architecture: ArchitectureGraph
    ) -> float:
        """
        Calculate fault tolerance score (0-1).
        Based on redundancy, replication, and path diversity.
        """
        score = 0.0

        # Check for replicated components
        replicated = sum(
            1 for n in architecture.nodes if n.metadata.replicas > 1
        )
        total = len(architecture.nodes)
        replication_score = replicated / max(total, 1)

        # Check for multiple paths (redundancy)
        entry_nodes = [
            n for n, d in G.nodes(data=True)
            if d.get("component_type") in {"cdn", "api_gateway"}
        ]
        terminal_nodes = [
            n for n, d in G.nodes(data=True)
            if d.get("component_type") in {"postgresql", "redis_cache"}
        ]

        path_diversity = 0
        for entry in entry_nodes[:3]:
            for terminal in terminal_nodes[:3]:
                try:
                    paths = list(nx.all_simple_paths(G, entry, terminal, cutoff=8))
                    path_diversity += min(len(paths), 5)
                except nx.NetworkXError:
                    continue

        path_score = min(1.0, path_diversity / 10)

        # Check for load balancers
        has_lb = any(
            n.component_type == ComponentType.LOAD_BALANCER
            for n in architecture.nodes
        )

        # Composite score
        score = 0.4 * replication_score + 0.35 * path_score + 0.25 * (1.0 if has_lb else 0.0)
        return min(1.0, score)

    def _calculate_scalability(
        self, G: nx.DiGraph, architecture: ArchitectureGraph, target_rps: float
    ) -> float:
        """
        Calculate scalability score (0-1).
        Based on how well the architecture can handle increased load.
        """
        # Find minimum throughput in any path (bottleneck)
        min_throughput = float("inf")
        for node in architecture.nodes:
            effective_throughput = (
                node.metadata.throughput_rps * node.metadata.replicas
            )
            min_throughput = min(min_throughput, effective_throughput)

        if min_throughput == 0:
            return 0.0

        # Ratio of current capacity to target
        capacity_ratio = min_throughput / max(target_rps, 1)

        # Check for horizontal scaling capability
        has_lb = any(
            n.component_type == ComponentType.LOAD_BALANCER
            for n in architecture.nodes
        )
        has_queue = any(
            n.component_type == ComponentType.MESSAGE_QUEUE
            for n in architecture.nodes
        )
        has_cache = any(
            n.component_type == ComponentType.REDIS_CACHE
            for n in architecture.nodes
        )

        scaling_features = sum([has_lb, has_queue, has_cache]) / 3

        # Composite score
        score = 0.6 * min(1.0, capacity_ratio) + 0.4 * scaling_features
        return min(1.0, score)

    def _calculate_total_cost(self, architecture: ArchitectureGraph) -> float:
        """Calculate total monthly infrastructure cost."""
        total = 0.0
        for node in architecture.nodes:
            total += get_monthly_cost(node.metadata)
        return total

    def run_all_scenarios(
        self, architecture: ArchitectureGraph, num_requests: int = 5000
    ) -> Dict[str, SimulationResult]:
        """Run simulation under all predefined scenarios."""
        results = {}
        for name in SCENARIOS:
            results[name] = self.simulate(architecture, name, num_requests)
        return results
