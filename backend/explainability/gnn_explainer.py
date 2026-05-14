"""
GNNExplainer wrapper.

Given a trained GNN encoder and a graph, identifies which subgraph
(nodes + edges) contributes most to the predicted embedding / score.
Falls back to feature-importance heuristics if PyG GNNExplainer is unavailable.
"""
from __future__ import annotations

import logging
from typing import Any

import numpy as np
import networkx as nx

logger = logging.getLogger(__name__)

try:
    import torch
    from torch_geometric.explain import Explainer, GNNExplainer as PyGExplainer
    from torch_geometric.explain.config import ExplainerConfig, ModelConfig
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False
    logger.warning("PyG GNNExplainer not available — using heuristic explainer")

from backend.models.schemas import ArchitectureGraph
from backend.gnn.utils import architecture_to_pyg


dataclass_ish = dict


class SubgraphExplanation:
    """Important nodes and edges driving the architecture score."""

    def __init__(
        self,
        important_nodes: list[dict],
        important_edges: list[dict],
        node_importance: dict[str, float],
        edge_importance: dict[str, float],
        method: str,
    ) -> None:
        self.important_nodes = important_nodes
        self.important_edges = important_edges
        self.node_importance  = node_importance
        self.edge_importance  = edge_importance
        self.method = method

    def to_dict(self) -> dict:
        return {
            "important_nodes": self.important_nodes,
            "important_edges": self.important_edges,
            "node_importance": self.node_importance,
            "edge_importance": self.edge_importance,
            "method": self.method,
        }


def explain_architecture(
    arch: ArchitectureGraph,
    model=None,
    top_k_nodes: int = 5,
    top_k_edges: int = 8,
    seed: int = 42,
) -> SubgraphExplanation:
    """
    Explain which subgraph of `arch` drove its score.

    If a trained GNN model is provided and PyG is available, runs GNNExplainer.
    Otherwise falls back to graph-structural heuristics (degree centrality,
    betweenness, component type criticality).
    """
    if HAS_TORCH and model is not None:
        return _torch_explain(arch, model, top_k_nodes, top_k_edges, seed)
    return _heuristic_explain(arch, top_k_nodes, top_k_edges)


def _torch_explain(
    arch: ArchitectureGraph,
    model,
    top_k_nodes: int,
    top_k_edges: int,
    seed: int,
) -> SubgraphExplanation:
    torch.manual_seed(seed)
    data = architecture_to_pyg(arch)
    if data is None:
        return _heuristic_explain(arch, top_k_nodes, top_k_edges)

    try:
        explainer = Explainer(
            model=model,
            algorithm=PyGExplainer(epochs=200),
            explanation_type="model",
            node_mask_type="attributes",
            edge_mask_type="object",
            model_config=ModelConfig(mode="regression", task_level="graph", return_type="raw"),
        )
        explanation = explainer(data.x, data.edge_index)
        node_mask = explanation.node_mask.detach().numpy().mean(axis=-1)
        edge_mask = explanation.edge_mask.detach().numpy() if explanation.edge_mask is not None else np.ones(data.edge_index.shape[1])
    except Exception as exc:
        logger.warning(f"PyG GNNExplainer failed: {exc} — falling back to heuristic")
        return _heuristic_explain(arch, top_k_nodes, top_k_edges)

    # Map back to arch nodes
    node_importance = {
        arch.nodes[i].id: float(node_mask[i])
        for i in range(min(len(arch.nodes), len(node_mask)))
    }
    # Sort top-k
    top_nodes = sorted(node_importance.items(), key=lambda x: -x[1])[:top_k_nodes]

    edge_importance: dict[str, float] = {}
    for idx, (src, dst) in enumerate(zip(data.edge_index[0].tolist(), data.edge_index[1].tolist())):
        key = f"{arch.nodes[src].id}->{arch.nodes[dst].id}"
        edge_importance[key] = float(edge_mask[idx]) if idx < len(edge_mask) else 0.0
    top_edges_list = sorted(edge_importance.items(), key=lambda x: -x[1])[:top_k_edges]

    return SubgraphExplanation(
        important_nodes=[{"id": nid, "importance": imp} for nid, imp in top_nodes],
        important_edges=[{"edge": eid, "importance": imp} for eid, imp in top_edges_list],
        node_importance=node_importance,
        edge_importance=edge_importance,
        method="GNNExplainer",
    )


def _heuristic_explain(
    arch: ArchitectureGraph,
    top_k_nodes: int,
    top_k_edges: int,
) -> SubgraphExplanation:
    """
    Structural heuristics when PyG GNNExplainer is unavailable:
    - Betweenness centrality → high = critical bottleneck
    - Component type criticality (DB > cache > LB > service > CDN)
    - Node degree
    """
    from backend.graph_generator.generator import to_networkx

    G = to_networkx(arch)

    TYPE_CRITICALITY = {
        "postgresql": 1.0,
        "redis_cache": 0.8,
        "load_balancer": 0.7,
        "api_gateway": 0.65,
        "backend_service": 0.5,
        "service_replica": 0.4,
        "message_queue": 0.45,
        "worker_service": 0.3,
        "cdn": 0.2,
    }

    try:
        betweenness = nx.betweenness_centrality(G.to_undirected())
    except Exception:
        betweenness = {n: 0.0 for n in G.nodes()}

    degree_centrality = nx.degree_centrality(G)

    node_importance: dict[str, float] = {}
    for node in arch.nodes:
        bc  = betweenness.get(node.id, 0.0)
        dc  = degree_centrality.get(node.id, 0.0)
        tc  = TYPE_CRITICALITY.get(node.component_type.value, 0.5)
        rep = min(1.0, node.metadata.replicas / 3.0)
        node_importance[node.id] = 0.35 * bc + 0.25 * dc + 0.3 * tc + 0.1 * rep

    top_nodes = sorted(node_importance.items(), key=lambda x: -x[1])[:top_k_nodes]

    edge_importance: dict[str, float] = {}
    for edge in arch.edges:
        src_imp = node_importance.get(edge.source, 0.5)
        dst_imp = node_importance.get(edge.target, 0.5)
        edge_importance[f"{edge.source}->{edge.target}"] = (src_imp + dst_imp) / 2

    top_edges = sorted(edge_importance.items(), key=lambda x: -x[1])[:top_k_edges]

    return SubgraphExplanation(
        important_nodes=[{"id": nid, "importance": round(imp, 4)} for nid, imp in top_nodes],
        important_edges=[{"edge": eid, "importance": round(imp, 4)} for eid, imp in top_edges],
        node_importance={k: round(v, 4) for k, v in node_importance.items()},
        edge_importance={k: round(v, 4) for k, v in edge_importance.items()},
        method="heuristic_betweenness",
    )
