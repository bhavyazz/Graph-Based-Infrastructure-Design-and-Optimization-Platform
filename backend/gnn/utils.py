"""
Graph Neural Network utility functions.
Converts architecture graphs into PyTorch Geometric Data objects.
"""
import numpy as np
from typing import Dict, List, Tuple
from backend.models.schemas import ArchitectureGraph, ComponentType, EdgeType

# Use try/except for optional torch dependencies
try:
    import torch
    from torch_geometric.data import Data
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False

import logging

logger = logging.getLogger(__name__)


# One-hot encoding mappings
COMPONENT_TYPE_MAP = {ct: i for i, ct in enumerate(ComponentType)}
EDGE_TYPE_MAP = {et: i for i, et in enumerate(EdgeType)}

NUM_COMPONENT_TYPES = len(ComponentType)
NUM_EDGE_TYPES = len(EdgeType)

# Node feature dimension: one-hot component type + numerical features
NODE_FEATURE_DIM = NUM_COMPONENT_TYPES + 6  # 6 numerical features


def architecture_to_numpy(arch: ArchitectureGraph) -> Dict[str, np.ndarray]:
    """
    Convert architecture graph to numpy arrays for feature extraction.
    Works without PyTorch as a fallback.
    """
    node_id_map = {node.id: i for i, node in enumerate(arch.nodes)}
    num_nodes = len(arch.nodes)

    # Build node feature matrix
    features = np.zeros((num_nodes, NODE_FEATURE_DIM), dtype=np.float32)
    for i, node in enumerate(arch.nodes):
        # One-hot component type
        ct_idx = COMPONENT_TYPE_MAP.get(node.component_type, 0)
        features[i, ct_idx] = 1.0

        # Numerical features (normalized)
        offset = NUM_COMPONENT_TYPES
        features[i, offset + 0] = node.metadata.latency_ms / 200.0      # normalize
        features[i, offset + 1] = node.metadata.cpu_cost / 10.0
        features[i, offset + 2] = node.metadata.memory_cost_mb / 8192.0
        features[i, offset + 3] = node.metadata.reliability
        features[i, offset + 4] = node.metadata.throughput_rps / 50000.0
        features[i, offset + 5] = node.metadata.replicas / 10.0

    # Build edge index
    edge_sources = []
    edge_targets = []
    edge_features = []

    for edge in arch.edges:
        src_idx = node_id_map.get(edge.source)
        tgt_idx = node_id_map.get(edge.target)
        if src_idx is not None and tgt_idx is not None:
            edge_sources.append(src_idx)
            edge_targets.append(tgt_idx)

            # Edge features: one-hot edge type + bandwidth + latency
            ef = np.zeros(NUM_EDGE_TYPES + 2, dtype=np.float32)
            et_idx = EDGE_TYPE_MAP.get(edge.edge_type, 0)
            ef[et_idx] = 1.0
            ef[NUM_EDGE_TYPES] = edge.bandwidth_mbps / 10000.0
            ef[NUM_EDGE_TYPES + 1] = edge.latency_ms / 100.0
            edge_features.append(ef)

    if edge_sources:
        edge_index = np.array([edge_sources, edge_targets], dtype=np.int64)
        edge_attr = np.array(edge_features, dtype=np.float32)
    else:
        edge_index = np.zeros((2, 0), dtype=np.int64)
        edge_attr = np.zeros((0, NUM_EDGE_TYPES + 2), dtype=np.float32)

    return {
        "node_features": features,
        "edge_index": edge_index,
        "edge_attr": edge_attr,
        "num_nodes": num_nodes,
        "node_id_map": node_id_map,
    }


def architecture_to_pyg_data(arch: ArchitectureGraph):
    """
    Convert architecture graph to a PyTorch Geometric Data object.
    Requires PyTorch and PyTorch Geometric.
    """
    if not HAS_TORCH:
        raise ImportError(
            "PyTorch and PyTorch Geometric are required for GNN features. "
            "Install with: pip install torch torch-geometric"
        )

    arrays = architecture_to_numpy(arch)

    data = Data(
        x=torch.tensor(arrays["node_features"], dtype=torch.float),
        edge_index=torch.tensor(arrays["edge_index"], dtype=torch.long),
        edge_attr=torch.tensor(arrays["edge_attr"], dtype=torch.float),
        num_nodes=arrays["num_nodes"],
    )

    return data


def get_simple_embedding(arch: ArchitectureGraph, dim: int = 128) -> List[float]:
    """
    Generate a simple graph embedding without PyTorch.
    Uses hand-crafted features as a fallback when GNN is not available.
    """
    arrays = architecture_to_numpy(arch)
    features = arrays["node_features"]

    # Aggregate node features
    if features.shape[0] == 0:
        return [0.0] * dim

    mean_features = np.mean(features, axis=0)
    max_features = np.max(features, axis=0)
    min_features = np.min(features, axis=0)
    std_features = np.std(features, axis=0)

    # Graph-level statistics
    num_nodes = len(arch.nodes)
    num_edges = len(arch.edges)
    density = num_edges / max(num_nodes * (num_nodes - 1), 1)

    # Component type counts (normalized)
    type_counts = np.zeros(NUM_COMPONENT_TYPES, dtype=np.float32)
    for node in arch.nodes:
        ct_idx = COMPONENT_TYPE_MAP.get(node.component_type, 0)
        type_counts[ct_idx] += 1
    type_counts /= max(num_nodes, 1)

    # Concatenate all features
    raw_embedding = np.concatenate([
        mean_features,
        max_features,
        min_features,
        std_features,
        type_counts,
        np.array([num_nodes / 20.0, num_edges / 50.0, density]),
    ])

    # Pad or truncate to desired dimension
    if len(raw_embedding) < dim:
        embedding = np.pad(raw_embedding, (0, dim - len(raw_embedding)))
    else:
        embedding = raw_embedding[:dim]

    return embedding.tolist()
