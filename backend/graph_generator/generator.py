"""
Architecture Graph Generator.
Generates valid distributed system architecture graphs based on user constraints.
Uses rule-based heuristics with controlled randomness.
"""
import networkx as nx
import random
import uuid
import time
from typing import List, Optional, Dict, Tuple
from copy import deepcopy

from backend.models.schemas import (
    InfraConstraints, ArchitectureGraph, ArchNode, ArchEdge,
    ComponentType, EdgeType, NodeMetadata
)
from backend.graph_generator.components import COMPONENT_DEFAULTS, CONNECTION_RULES, get_monthly_cost
from backend.graph_generator.constraints import ConstraintAnalyzer

import logging

logger = logging.getLogger(__name__)


class ArchitectureGenerator:
    """
    Generates infrastructure architecture graphs from constraints.
    Uses constraint analysis + rule-based heuristics + controlled randomness.
    """

    def __init__(self, constraints: InfraConstraints):
        self.constraints = constraints
        self.analyzer = ConstraintAnalyzer(constraints)
        self.analysis = self.analyzer.analyze()

    def generate(self, num_candidates: int = 3) -> List[ArchitectureGraph]:
        """Generate multiple architecture candidates."""
        candidates = []
        for i in range(num_candidates):
            arch = self._generate_single(variation_seed=i)
            candidates.append(arch)
        return candidates

    def _generate_single(self, variation_seed: int = 0) -> ArchitectureGraph:
        """Generate a single architecture graph."""
        random.seed(variation_seed + hash(str(self.constraints)) % 10000)

        nodes: List[ArchNode] = []
        edges: List[ArchEdge] = []

        # Track node IDs by component type for wiring
        type_nodes: Dict[ComponentType, List[str]] = {}

        def add_node(label: str, ctype: ComponentType, **meta_overrides) -> str:
            nid = f"{ctype.value}_{len(nodes):03d}"
            meta = deepcopy(COMPONENT_DEFAULTS[ctype])
            for k, v in meta_overrides.items():
                if hasattr(meta, k):
                    setattr(meta, k, v)
            node = ArchNode(id=nid, label=label, component_type=ctype, metadata=meta)
            nodes.append(node)
            type_nodes.setdefault(ctype, []).append(nid)
            return nid

        def add_edge(src: str, tgt: str, etype: EdgeType = EdgeType.HTTP):
            edges.append(ArchEdge(source=src, target=tgt, edge_type=etype))

        # ── Build the architecture layer by layer ──

        # Layer 0: CDN (optional)
        cdn_id = None
        if self.analysis["needs_cdn"]:
            cdn_id = add_node("CDN", ComponentType.CDN)

        # Layer 1: API Gateway
        gw_id = add_node("API Gateway", ComponentType.API_GATEWAY)
        if cdn_id:
            add_edge(cdn_id, gw_id)

        # Layer 2: Load Balancer (optional)
        lb_id = None
        if self.analysis["needs_load_balancer"]:
            lb_id = add_node("Load Balancer", ComponentType.LOAD_BALANCER)
            add_edge(gw_id, lb_id)

        # Layer 3: Backend Services
        num_services = self.analysis["num_backend_services"]
        # Add variation: different service counts per candidate
        num_services = max(1, num_services + random.randint(-1, 1) * (variation_seed % 2))

        service_names = [
            "User Service", "Product Service", "Order Service",
            "Payment Service", "Notification Service", "Search Service"
        ]

        service_ids = []
        for i in range(num_services):
            name = service_names[i] if i < len(service_names) else f"Service-{i+1}"
            svc_id = add_node(name, ComponentType.BACKEND_SERVICE)
            service_ids.append(svc_id)

            # Connect from LB or Gateway
            upstream = lb_id if lb_id else gw_id
            add_edge(upstream, svc_id)

        # Layer 3.5: Service Replicas
        num_replicas = self.analysis["backend_replicas"]
        if num_replicas > 1 and variation_seed % 3 != 2:  # Some variation
            for svc_id in service_ids[:2]:  # Replicate first two services
                for r in range(num_replicas - 1):
                    rep_id = add_node(
                        f"Replica-{r+1}",
                        ComponentType.SERVICE_REPLICA,
                        replicas=1,
                    )
                    if lb_id:
                        add_edge(lb_id, rep_id)

        # Layer 4: Database
        db_id = add_node("PostgreSQL Primary", ComponentType.POSTGRESQL)
        for svc_id in service_ids:
            add_edge(svc_id, db_id, EdgeType.TCP)

        # DB Replicas
        db_replicas = self.analysis["db_replicas"]
        if db_replicas > 1:
            for r in range(db_replicas - 1):
                rep_id = add_node(f"PostgreSQL Replica-{r+1}", ComponentType.POSTGRESQL)
                add_edge(db_id, rep_id, EdgeType.REPLICATION)
                # Read replicas get some service connections
                for svc_id in service_ids[::2]:
                    add_edge(svc_id, rep_id, EdgeType.TCP)

        # Layer 5: Redis Cache (optional)
        if self.analysis["needs_cache"]:
            cache_id = add_node("Redis Cache", ComponentType.REDIS_CACHE)
            for svc_id in service_ids:
                add_edge(svc_id, cache_id, EdgeType.CACHE_READ)

        # Layer 6: Message Queue (optional)
        if self.analysis["needs_queue"]:
            queue_id = add_node("Message Queue", ComponentType.MESSAGE_QUEUE)
            # Connect some services to queue
            for svc_id in service_ids[:max(1, len(service_ids)//2)]:
                add_edge(svc_id, queue_id, EdgeType.ASYNC_QUEUE)

            # Workers
            if self.analysis["needs_workers"]:
                num_workers = max(1, random.randint(1, 3))
                for w in range(num_workers):
                    worker_id = add_node(f"Worker-{w+1}", ComponentType.WORKER_SERVICE)
                    add_edge(queue_id, worker_id, EdgeType.ASYNC_QUEUE)
                    # Workers may access DB/Cache
                    add_edge(worker_id, db_id, EdgeType.TCP)
                    if self.analysis["needs_cache"]:
                        cache_nodes = type_nodes.get(ComponentType.REDIS_CACHE, [])
                        if cache_nodes:
                            add_edge(worker_id, cache_nodes[0], EdgeType.CACHE_READ)

        # Assign positions for visualization
        self._assign_positions(nodes, edges)

        # Calculate total cost
        total_cost = sum(get_monthly_cost(n.metadata) for n in nodes)

        tier = self.analysis["complexity_tier"]
        arch_name = f"{tier.title()} Architecture v{variation_seed+1}"

        return ArchitectureGraph(
            id=str(uuid.uuid4()),
            name=arch_name,
            nodes=nodes,
            edges=edges,
            constraints=self.constraints,
            metadata={
                "total_monthly_cost": round(total_cost, 2),
                "num_nodes": len(nodes),
                "num_edges": len(edges),
                "complexity_tier": tier,
                "analysis": self.analysis,
            },
        )

    def _assign_positions(self, nodes: List[ArchNode], edges: List[ArchEdge]):
        """Assign layout positions for graph visualization."""
        # Build layer mapping
        layer_order = [
            ComponentType.CDN,
            ComponentType.API_GATEWAY,
            ComponentType.LOAD_BALANCER,
            ComponentType.BACKEND_SERVICE,
            ComponentType.SERVICE_REPLICA,
            ComponentType.REDIS_CACHE,
            ComponentType.POSTGRESQL,
            ComponentType.MESSAGE_QUEUE,
            ComponentType.WORKER_SERVICE,
        ]

        layer_map: Dict[str, int] = {}
        for node in nodes:
            try:
                layer = layer_order.index(node.component_type)
            except ValueError:
                layer = len(layer_order)
            layer_map[node.id] = layer

        # Group by layer
        layers: Dict[int, List[ArchNode]] = {}
        for node in nodes:
            l = layer_map[node.id]
            layers.setdefault(l, []).append(node)

        # Assign positions
        y_spacing = 150
        x_spacing = 200
        for layer_idx, layer_nodes in layers.items():
            total_width = (len(layer_nodes) - 1) * x_spacing
            start_x = -total_width / 2
            for i, node in enumerate(layer_nodes):
                node.position = {
                    "x": start_x + i * x_spacing,
                    "y": layer_idx * y_spacing,
                }


def to_networkx(arch: ArchitectureGraph) -> nx.DiGraph:
    """Convert an ArchitectureGraph to a NetworkX DiGraph."""
    G = nx.DiGraph()

    for node in arch.nodes:
        G.add_node(
            node.id,
            label=node.label,
            component_type=node.component_type.value,
            latency_ms=node.metadata.latency_ms,
            cpu_cost=node.metadata.cpu_cost,
            memory_cost_mb=node.metadata.memory_cost_mb,
            reliability=node.metadata.reliability,
            throughput_rps=node.metadata.throughput_rps,
            replicas=node.metadata.replicas,
        )

    for edge in arch.edges:
        G.add_edge(
            edge.source,
            edge.target,
            edge_type=edge.edge_type.value,
            bandwidth_mbps=edge.bandwidth_mbps,
            latency_ms=edge.latency_ms,
        )

    return G


def from_networkx(G: nx.DiGraph, arch_id: str = None, name: str = "Architecture") -> ArchitectureGraph:
    """Convert a NetworkX DiGraph back to an ArchitectureGraph."""
    nodes = []
    for nid, data in G.nodes(data=True):
        node = ArchNode(
            id=nid,
            label=data.get("label", nid),
            component_type=ComponentType(data.get("component_type", "backend_service")),
            metadata=NodeMetadata(
                latency_ms=data.get("latency_ms", 10),
                cpu_cost=data.get("cpu_cost", 1),
                memory_cost_mb=data.get("memory_cost_mb", 512),
                reliability=data.get("reliability", 0.999),
                throughput_rps=data.get("throughput_rps", 1000),
                replicas=data.get("replicas", 1),
            ),
        )
        nodes.append(node)

    edges = []
    for src, tgt, data in G.edges(data=True):
        edge = ArchEdge(
            source=src,
            target=tgt,
            edge_type=EdgeType(data.get("edge_type", "http")),
            bandwidth_mbps=data.get("bandwidth_mbps", 1000),
            latency_ms=data.get("latency_ms", 1),
        )
        edges.append(edge)

    return ArchitectureGraph(
        id=arch_id or str(uuid.uuid4()),
        name=name,
        nodes=nodes,
        edges=edges,
    )
