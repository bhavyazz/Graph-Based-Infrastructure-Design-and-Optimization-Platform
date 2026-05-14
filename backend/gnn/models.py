"""
GNN Model Definitions.
Implements GCN, GraphSAGE, and GAT architectures for graph embedding.
"""
try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch_geometric.nn import GCNConv, SAGEConv, GATConv, global_mean_pool, global_max_pool
    from torch_geometric.data import Data, Batch
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False

from backend.gnn.utils import NODE_FEATURE_DIM
from backend.config import GNN_CONFIG

import logging

logger = logging.getLogger(__name__)


if HAS_TORCH:

    class GCNEncoder(nn.Module):
        """Graph Convolutional Network encoder."""

        def __init__(
            self,
            in_channels: int = NODE_FEATURE_DIM,
            hidden_channels: int = GNN_CONFIG["hidden_channels"],
            out_channels: int = GNN_CONFIG["embedding_dim"],
            num_layers: int = GNN_CONFIG["num_layers"],
            dropout: float = GNN_CONFIG["dropout"],
        ):
            super().__init__()
            self.convs = nn.ModuleList()
            self.bns = nn.ModuleList()

            # First layer
            self.convs.append(GCNConv(in_channels, hidden_channels))
            self.bns.append(nn.BatchNorm1d(hidden_channels))

            # Hidden layers
            for _ in range(num_layers - 2):
                self.convs.append(GCNConv(hidden_channels, hidden_channels))
                self.bns.append(nn.BatchNorm1d(hidden_channels))

            # Last layer
            self.convs.append(GCNConv(hidden_channels, out_channels))
            self.dropout = dropout

        def forward(self, data: Data):
            x, edge_index = data.x, data.edge_index
            batch = data.batch if hasattr(data, "batch") and data.batch is not None else torch.zeros(x.size(0), dtype=torch.long)

            for i, (conv, bn) in enumerate(zip(self.convs[:-1], self.bns)):
                x = conv(x, edge_index)
                x = bn(x)
                x = F.relu(x)
                x = F.dropout(x, p=self.dropout, training=self.training)

            x = self.convs[-1](x, edge_index)

            # Global pooling: combine mean and max
            x_mean = global_mean_pool(x, batch)
            x_max = global_max_pool(x, batch)
            graph_embedding = torch.cat([x_mean, x_max], dim=-1)

            return graph_embedding

    class GraphSAGEEncoder(nn.Module):
        """GraphSAGE encoder with neighborhood sampling."""

        def __init__(
            self,
            in_channels: int = NODE_FEATURE_DIM,
            hidden_channels: int = GNN_CONFIG["hidden_channels"],
            out_channels: int = GNN_CONFIG["embedding_dim"],
            num_layers: int = GNN_CONFIG["num_layers"],
            dropout: float = GNN_CONFIG["dropout"],
        ):
            super().__init__()
            self.convs = nn.ModuleList()
            self.bns = nn.ModuleList()

            self.convs.append(SAGEConv(in_channels, hidden_channels))
            self.bns.append(nn.BatchNorm1d(hidden_channels))

            for _ in range(num_layers - 2):
                self.convs.append(SAGEConv(hidden_channels, hidden_channels))
                self.bns.append(nn.BatchNorm1d(hidden_channels))

            self.convs.append(SAGEConv(hidden_channels, out_channels))
            self.dropout = dropout

        def forward(self, data: Data):
            x, edge_index = data.x, data.edge_index
            batch = data.batch if hasattr(data, "batch") and data.batch is not None else torch.zeros(x.size(0), dtype=torch.long)

            for conv, bn in zip(self.convs[:-1], self.bns):
                x = conv(x, edge_index)
                x = bn(x)
                x = F.relu(x)
                x = F.dropout(x, p=self.dropout, training=self.training)

            x = self.convs[-1](x, edge_index)

            x_mean = global_mean_pool(x, batch)
            x_max = global_max_pool(x, batch)
            return torch.cat([x_mean, x_max], dim=-1)

    class GATEncoder(nn.Module):
        """Graph Attention Network encoder."""

        def __init__(
            self,
            in_channels: int = NODE_FEATURE_DIM,
            hidden_channels: int = GNN_CONFIG["hidden_channels"],
            out_channels: int = GNN_CONFIG["embedding_dim"],
            num_layers: int = GNN_CONFIG["num_layers"],
            dropout: float = GNN_CONFIG["dropout"],
            heads: int = 4,
        ):
            super().__init__()
            self.convs = nn.ModuleList()
            self.bns = nn.ModuleList()

            self.convs.append(GATConv(in_channels, hidden_channels, heads=heads, concat=True))
            self.bns.append(nn.BatchNorm1d(hidden_channels * heads))

            for _ in range(num_layers - 2):
                self.convs.append(GATConv(hidden_channels * heads, hidden_channels, heads=heads, concat=True))
                self.bns.append(nn.BatchNorm1d(hidden_channels * heads))

            self.convs.append(GATConv(hidden_channels * heads, out_channels, heads=1, concat=False))
            self.dropout = dropout

        def forward(self, data: Data):
            x, edge_index = data.x, data.edge_index
            batch = data.batch if hasattr(data, "batch") and data.batch is not None else torch.zeros(x.size(0), dtype=torch.long)

            for conv, bn in zip(self.convs[:-1], self.bns):
                x = conv(x, edge_index)
                x = bn(x)
                x = F.elu(x)
                x = F.dropout(x, p=self.dropout, training=self.training)

            x = self.convs[-1](x, edge_index)

            x_mean = global_mean_pool(x, batch)
            x_max = global_max_pool(x, batch)
            return torch.cat([x_mean, x_max], dim=-1)

    MODEL_REGISTRY = {
        "GCN": GCNEncoder,
        "GraphSAGE": GraphSAGEEncoder,
        "GAT": GATEncoder,
    }

else:
    MODEL_REGISTRY = {}
    logger.warning("PyTorch/PyG not available. GNN models will not be available.")
