"""
Closed-form NetworkX-based fast scorer.

Metrics:
  latency      — sum of weighted shortest-path edge latencies under M/M/c queueing
  cost         — sum of node hourly costs * 730 h/month (from AWS pricing)
  fault_tolerance — k-edge connectivity + Monte Carlo failure rollouts
  scalability  — max sustained QPS from M/M/c per bottleneck node
  throughput   — effective throughput = min(capacity) * (1 - bottleneck_load)

All results are deterministic given a seed.
"""
from __future__ import annotations

import json
import math
import os
import random
from dataclasses import dataclass
from pathlib import Path
from typing import Any

import networkx as nx
import numpy as np

from backend.models.schemas import ArchitectureGraph, SimulationResult
from backend.graph_generator.generator import to_networkx


PRICING_FILE = Path(__file__).parents[2] / "configs" / "pricing" / "aws_pricing.json"

# Base latency (ms) and QPS capacity per component type
COMP_LATENCY_MS: dict[str, float] = {
    "cdn":             2.0,
    "api_gateway":     3.0,
    "load_balancer":   1.5,
    "backend_service": 15.0,
    "service_replica": 15.0,
    "postgresql":      8.0,
    "redis_cache":     1.0,
    "message_queue":   5.0,
    "worker_service":  20.0,
}

COMP_QPS_CAPACITY: dict[str, float] = {
    "cdn":             100_000.0,
    "api_gateway":     20_000.0,
    "load_balancer":   50_000.0,
    "backend_service": 2_000.0,
    "service_replica": 2_000.0,
    "postgresql":      1_000.0,
    "redis_cache":     50_000.0,
    "message_queue":   10_000.0,
    "worker_service":  500.0,
}

COMP_FAILURE_RATE: dict[str, float] = {
    "cdn":             0.0001,
    "api_gateway":     0.0005,
    "load_balancer":   0.0005,
    "backend_service": 0.001,
    "service_replica": 0.001,
    "postgresql":      0.002,
    "redis_cache":     0.0005,
    "message_queue":   0.001,
    "worker_service":  0.002,
}

EDGE_LATENCY_MS: dict[str, float] = {
    "http":        1.0,
    "grpc":        0.5,
    "tcp":         0.8,
    "async_queue": 5.0,
    "replication": 2.0,
    "cache_read":  0.5,
    "cache_write": 0.8,
}


@dataclass
class ScoredArchitecture:
    latency_ms:        float
    cost_monthly_usd:  float
    fault_tolerance:   float
    scalability_score: float
    throughput_rps:    float

    def to_simulation_result(self, arch_id: str) -> SimulationResult:
        p99 = self.latency_ms * 2.5
        return SimulationResult(
            architecture_id=arch_id,
            avg_latency_ms=round(self.latency_ms, 2),
            p99_latency_ms=round(p99, 2),
            throughput_rps=round(self.throughput_rps, 2),
            reliability=round(1.0 - _avg_failure_rate(self), 6),
            fault_tolerance_score=round(self.fault_tolerance, 4),
            scalability_score=round(self.scalability_score, 4),
            total_cost_monthly=round(self.cost_monthly_usd, 2),
            bottlenecks=[],
            details={"scorer": "closed_form"},
        )


def _avg_failure_rate(sa: ScoredArchitecture) -> float:
    # Derived from throughput — lower throughput implies higher failure involvement
    return max(0.0, min(0.05, (10_000 - sa.throughput_rps) / 500_000))


def score(arch: ArchitectureGraph, seed: int = 42, target_rps: float = 5_000.0) -> ScoredArchitecture:
    """
    Pure closed-form scorer. No randomness in latency — uses M/M/c queueing theory.
    """
    rng = random.Random(seed)
    G = to_networkx(arch)

    # ── Latency: sum of weighted shortest paths ──────────────────────────────
    # Edge weight = base edge latency + source node processing latency
    for u, v, data in G.edges(data=True):
        etype = data.get("edge_type", "http")
        node_data = G.nodes[u]
        ctype = node_data.get("component_type", "backend_service")
        replicas = node_data.get("replicas", 1)

        # M/M/c: effective service rate scales with replicas
        base_proc = COMP_LATENCY_MS.get(ctype, 15.0) / max(replicas, 1)
        edge_lat  = EDGE_LATENCY_MS.get(etype, 1.0)
        data["weight"] = base_proc + edge_lat

    entry_nodes    = [n for n, d in G.nodes(data=True) if d.get("component_type") in ("cdn", "api_gateway")]
    terminal_nodes = [n for n, d in G.nodes(data=True) if d.get("component_type") in ("postgresql", "redis_cache")]

    if not entry_nodes:
        entry_nodes = [n for n in G.nodes() if G.in_degree(n) == 0]
    if not terminal_nodes:
        terminal_nodes = list(G.nodes())

    path_latencies: list[float] = []
    for entry in entry_nodes[:3]:
        for terminal in terminal_nodes[:3]:
            if entry == terminal:
                continue
            try:
                path_lat = nx.dijkstra_path_length(G, entry, terminal, weight="weight")
                path_latencies.append(path_lat)
            except (nx.NetworkXNoPath, nx.NodeNotFound):
                continue

    avg_latency = float(np.mean(path_latencies)) if path_latencies else 50.0

    # Queueing load amplification: λ/μ per node
    load_factors: list[float] = []
    for node_id, data in G.nodes(data=True):
        ctype = data.get("component_type", "backend_service")
        replicas = data.get("replicas", 1)
        capacity = COMP_QPS_CAPACITY.get(ctype, 2000.0) * replicas
        rho = min(target_rps / capacity, 0.95)  # utilisation
        # M/M/c mean wait: rho / (mu * (1 - rho)) — simplified
        wait_factor = 1.0 / max(1.0 - rho, 0.05)
        load_factors.append(wait_factor)

    if load_factors:
        avg_latency *= float(np.mean(load_factors))

    # ── Cost ──────────────────────────────────────────────────────────────────
    cost = _compute_cost(arch)

    # ── Fault Tolerance: k-edge connectivity + Monte Carlo ───────────────────
    ft = _compute_fault_tolerance(G, arch, rng, n_simulations=500)

    # ── Scalability: bottleneck capacity ─────────────────────────────────────
    bottleneck_cap = _bottleneck_capacity(G, arch)
    scalability = min(1.0, bottleneck_cap / max(target_rps, 1.0) / 2.0)

    # ── Throughput ────────────────────────────────────────────────────────────
    throughput = bottleneck_cap * (1.0 - min(0.9, target_rps / max(bottleneck_cap, 1.0)))

    return ScoredArchitecture(
        latency_ms=avg_latency,
        cost_monthly_usd=cost,
        fault_tolerance=ft,
        scalability_score=scalability,
        throughput_rps=max(0.0, throughput),
    )


def _compute_cost(arch: ArchitectureGraph) -> float:
    """AWS pricing-backed cost estimation."""
    if not PRICING_FILE.exists():
        # Fallback: $0.05/h per node * 730 h/month
        return sum(n.metadata.replicas * 0.05 * 730 for n in arch.nodes)

    with open(PRICING_FILE) as f:
        pricing = json.load(f)

    region = (arch.constraints.region if arch.constraints else "us-east-1")
    mapping = pricing.get("component_type_mapping", {})
    ec2    = pricing["regions"].get(region, pricing["regions"]["us-east-1"]).get("ec2", {})
    rds    = pricing["regions"].get(region, pricing["regions"]["us-east-1"]).get("rds_postgres", {})
    cache  = pricing["regions"].get(region, pricing["regions"]["us-east-1"]).get("elasticache_redis", {})

    HOURS = 730.0
    total = 0.0
    for node in arch.nodes:
        ctype    = node.component_type.value
        replicas = node.metadata.replicas
        entry    = mapping.get(ctype, {})
        svc      = entry.get("service", "ec2")
        instance = entry.get("default_instance", "t3.medium")

        if svc == "ec2":
            hourly = ec2.get(instance, {}).get("hourly_usd", 0.04)
            total += hourly * HOURS * replicas
        elif svc == "rds_postgres":
            hourly  = rds.get(instance, {}).get("hourly_usd", 0.068)
            storage = entry.get("default_storage_gb", 100)
            storage_rate = rds.get(instance, {}).get("storage_per_gb_month", 0.115)
            total += (hourly * HOURS + storage * storage_rate) * replicas
        elif svc == "elasticache_redis":
            hourly = cache.get(instance, {}).get("hourly_usd", 0.068)
            total += hourly * HOURS * replicas
        elif svc == "alb":
            alb_data = pricing["regions"].get(region, {}).get("alb", {})
            total += alb_data.get("hourly_usd", 0.008) * HOURS

    return round(total, 2)


def _compute_fault_tolerance(
    G: nx.DiGraph,
    arch: ArchitectureGraph,
    rng: random.Random,
    n_simulations: int = 500,
) -> float:
    """
    Monte Carlo failure rollout:
    For each simulation: kill nodes with their failure probability,
    then check if entry nodes can still reach terminal nodes.
    """
    entry_nodes    = [n for n, d in G.nodes(data=True) if d.get("component_type") in ("cdn", "api_gateway")]
    terminal_nodes = [n for n, d in G.nodes(data=True) if d.get("component_type") in ("postgresql", "redis_cache")]

    if not entry_nodes or not terminal_nodes:
        # Fall back to structural score
        replicated = sum(1 for n in arch.nodes if n.metadata.replicas > 1)
        return min(1.0, replicated / max(len(arch.nodes), 1) + 0.2)

    failures = 0
    for _ in range(n_simulations):
        surviving = set()
        for node_id, data in G.nodes(data=True):
            ctype = data.get("component_type", "backend_service")
            fail_rate = COMP_FAILURE_RATE.get(ctype, 0.001)
            if rng.random() > fail_rate:
                surviving.add(node_id)

        subgraph = G.subgraph(surviving)
        reachable = False
        for entry in entry_nodes:
            if entry not in surviving:
                continue
            for terminal in terminal_nodes:
                if terminal not in surviving:
                    continue
                try:
                    if nx.has_path(subgraph, entry, terminal):
                        reachable = True
                        break
                except nx.NetworkXError:
                    continue
            if reachable:
                break
        if not reachable:
            failures += 1

    # Also add structural k-connectivity bonus
    try:
        k_edge = nx.edge_connectivity(G.to_undirected())
        connectivity_bonus = min(0.3, k_edge * 0.1)
    except Exception:
        connectivity_bonus = 0.0

    mc_score = 1.0 - (failures / n_simulations)
    return min(1.0, mc_score * 0.7 + connectivity_bonus)


def _bottleneck_capacity(G: nx.DiGraph, arch: ArchitectureGraph) -> float:
    """Minimum effective throughput on any path through the graph."""
    min_cap = float("inf")
    for node in arch.nodes:
        ctype    = node.component_type.value
        replicas = node.metadata.replicas
        cap      = COMP_QPS_CAPACITY.get(ctype, 2000.0) * replicas
        min_cap  = min(min_cap, cap)
    return min_cap if min_cap != float("inf") else 1000.0
