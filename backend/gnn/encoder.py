"""
GNN Graph Encoder.
High-level API for encoding architecture graphs into embeddings.
"""
from typing import List, Optional
import numpy as np

from backend.models.schemas import ArchitectureGraph
from backend.gnn.utils import (
    architecture_to_numpy, get_simple_embedding,
    HAS_TORCH, NODE_FEATURE_DIM
)
from backend.config import GNN_CONFIG

import logging

logger = logging.getLogger(__name__)

if HAS_TORCH:
    import torch
    from torch_geometric.data import Data
    from backend.gnn.models import MODEL_REGISTRY
    from backend.gnn.utils import architecture_to_pyg_data


class GraphEncoder:
    """
    High-level graph encoder that wraps GNN models.
    Falls back to hand-crafted features if PyTorch is not available.
    """

    def __init__(self, model_type: str = None, embedding_dim: int = None):
        self.model_type = model_type or GNN_CONFIG["model_type"]
        self.embedding_dim = embedding_dim or GNN_CONFIG["embedding_dim"]
        self.model = None
        self._initialized = False

        if HAS_TORCH and self.model_type in MODEL_REGISTRY:
            self._init_model()
        else:
            logger.info(
                f"Using simple embedding (PyTorch available: {HAS_TORCH}, "
                f"model: {self.model_type})"
            )

    def _init_model(self):
        """Initialize the GNN model."""
        if not HAS_TORCH:
            return

        model_cls = MODEL_REGISTRY.get(self.model_type)
        if model_cls is None:
            logger.warning(f"Unknown model type: {self.model_type}. Using GCN.")
            model_cls = MODEL_REGISTRY.get("GCN")

        if model_cls:
            self.model = model_cls(
                in_channels=NODE_FEATURE_DIM,
                hidden_channels=GNN_CONFIG["hidden_channels"],
                out_channels=self.embedding_dim,
                num_layers=GNN_CONFIG["num_layers"],
                dropout=GNN_CONFIG["dropout"],
            )
            self.model.eval()
            self._initialized = True
            logger.info(f"Initialized {self.model_type} encoder with dim={self.embedding_dim}")

    def encode(self, architecture: ArchitectureGraph) -> List[float]:
        """
        Encode an architecture graph into a fixed-dimensional embedding vector.
        Uses GNN if available, otherwise falls back to hand-crafted features.
        """
        if self._initialized and self.model is not None:
            return self._encode_with_gnn(architecture)
        else:
            return get_simple_embedding(architecture, dim=self.embedding_dim)

    def _encode_with_gnn(self, architecture: ArchitectureGraph) -> List[float]:
        """Encode using the GNN model."""
        data = architecture_to_pyg_data(architecture)

        with torch.no_grad():
            embedding = self.model(data)

        # embedding shape: [1, 2*embedding_dim] due to mean+max pooling
        return embedding.squeeze(0).cpu().numpy().tolist()

    def encode_batch(self, architectures: List[ArchitectureGraph]) -> List[List[float]]:
        """Encode multiple architectures."""
        return [self.encode(arch) for arch in architectures]

    def get_embedding_dim(self) -> int:
        """Return the actual embedding dimension (may be 2x due to pooling)."""
        if self._initialized:
            return self.embedding_dim * 2  # mean + max pooling
        return self.embedding_dim

    def save(self, path: str):
        """Save model weights."""
        if self._initialized and self.model is not None:
            torch.save(self.model.state_dict(), path)
            logger.info(f"Model saved to {path}")

    def load(self, path: str):
        """Load model weights."""
        if self._initialized and self.model is not None:
            self.model.load_state_dict(torch.load(path))
            self.model.eval()
            logger.info(f"Model loaded from {path}")
