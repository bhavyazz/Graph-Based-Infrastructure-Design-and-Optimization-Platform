"""
Conditional GNN Generator.

Takes a requirements vector (encoded InfraConstraints) and emits a graph
via an autoregressive node-then-edge decoder.

Architecture:
  RequirementsEncoder (MLP) → conditioning vector z
  NodeDecoder: z + prev_nodes → next node type (LSTM-style autoregressive)
  EdgeDecoder: GraphSAGE over emitted nodes → edge probability matrix

Training:
  Supervised on ~5k (requirements, valid_architecture) pairs generated
  procedurally by ArchitectureGenerator.
"""
from __future__ import annotations

import logging
import random
from dataclasses import dataclass
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

try:
    import torch
    import torch.nn as nn
    import torch.nn.functional as F
    from torch_geometric.nn import SAGEConv, GATConv, global_mean_pool
    from torch_geometric.data import Data
    HAS_TORCH = True
except ImportError:
    HAS_TORCH = False
    logger.warning("PyTorch/PyG not available — GNN generator will use rule-based fallback")

from backend.models.schemas import (
    InfraConstraints, ArchitectureGraph, ComponentType, EdgeType,
)
from backend.graph_generator.generator import ArchitectureGenerator
from backend.gnn.utils import NODE_FEATURE_DIM, architecture_to_pyg


REQUIREMENTS_DIM = 8      # encoded InfraConstraints
HIDDEN_DIM       = 128
EMBEDDING_DIM    = 64
NUM_NODE_TYPES   = len(ComponentType)
NUM_EDGE_TYPES   = len(EdgeType)
MAX_NODES        = 20


def encode_requirements(constraints: InfraConstraints) -> list[float]:
    """Encode InfraConstraints into a fixed-length normalised vector."""
    return [
        min(constraints.expected_users / 100_000, 1.0),
        min(constraints.expected_rps / 50_000, 1.0),
        min(constraints.max_latency_ms / 1000, 1.0),
        min(constraints.budget_monthly_usd / 50_000, 1.0),
        constraints.min_reliability,
        min(constraints.scalability_factor / 10, 1.0),
        len(constraints.compliance) / 5.0,
        # workload intensity heuristic
        min(constraints.expected_rps / max(constraints.expected_users, 1), 1.0),
    ]


if HAS_TORCH:
    class RequirementsEncoder(nn.Module):
        def __init__(self, in_dim: int = REQUIREMENTS_DIM, out_dim: int = HIDDEN_DIM):
            super().__init__()
            self.net = nn.Sequential(
                nn.Linear(in_dim, 64), nn.ReLU(),
                nn.Linear(64, out_dim), nn.ReLU(),
            )

        def forward(self, x: torch.Tensor) -> torch.Tensor:
            return self.net(x)


    class NodeDecoder(nn.Module):
        """Autoregressive node type predictor."""
        def __init__(self, cond_dim: int = HIDDEN_DIM, out_dim: int = NUM_NODE_TYPES):
            super().__init__()
            self.rnn = nn.GRU(cond_dim + NUM_NODE_TYPES, HIDDEN_DIM, batch_first=True)
            self.head = nn.Linear(HIDDEN_DIM, out_dim + 1)  # +1 for STOP token

        def forward(
            self,
            cond: torch.Tensor,        # (B, cond_dim)
            prev_types: torch.Tensor,  # (B, seq_len, NUM_NODE_TYPES) one-hot
        ) -> torch.Tensor:
            B, T, _ = prev_types.shape
            cond_expanded = cond.unsqueeze(1).expand(-1, T, -1)
            x = torch.cat([cond_expanded, prev_types], dim=-1)
            out, _ = self.rnn(x)
            return self.head(out)  # (B, T, NUM_NODE_TYPES+1)


    class EdgeDecoder(nn.Module):
        """GraphSAGE + GAT hybrid edge probability decoder."""
        def __init__(self, node_feat_dim: int = EMBEDDING_DIM):
            super().__init__()
            self.sage1 = SAGEConv(node_feat_dim, HIDDEN_DIM)
            self.gat1  = GATConv(HIDDEN_DIM, EMBEDDING_DIM, heads=4, concat=False)
            self.edge_mlp = nn.Sequential(
                nn.Linear(EMBEDDING_DIM * 2, 64),
                nn.ReLU(),
                nn.Linear(64, NUM_EDGE_TYPES + 1),  # +1 for NO-EDGE
            )

        def forward(self, x: torch.Tensor, edge_index: torch.Tensor) -> torch.Tensor:
            x = F.relu(self.sage1(x, edge_index))
            x = F.relu(self.gat1(x, edge_index))
            # Pairwise edge logits for all node pairs
            n = x.size(0)
            src = x.unsqueeze(1).expand(-1, n, -1)
            dst = x.unsqueeze(0).expand(n, -1, -1)
            pairs = torch.cat([src, dst], dim=-1)
            return self.edge_mlp(pairs)  # (n, n, NUM_EDGE_TYPES+1)


    class ConditionalGraphGenerator(nn.Module):
        def __init__(self) -> None:
            super().__init__()
            self.req_encoder  = RequirementsEncoder()
            self.node_decoder = NodeDecoder()
            self.node_embed   = nn.Embedding(NUM_NODE_TYPES, EMBEDDING_DIM)
            self.edge_decoder = EdgeDecoder(node_feat_dim=EMBEDDING_DIM + HIDDEN_DIM)

        def generate(
            self,
            constraints: InfraConstraints,
            temperature: float = 1.0,
            seed: int | None = None,
        ) -> ArchitectureGraph:
            """Greedy autoregressive generation conditioned on requirements."""
            if seed is not None:
                torch.manual_seed(seed)

            req_vec = torch.tensor([encode_requirements(constraints)], dtype=torch.float32)
            cond = self.req_encoder(req_vec)  # (1, HIDDEN_DIM)

            # Autoregressive node generation
            node_types: list[int] = []
            prev = torch.zeros(1, 1, NUM_NODE_TYPES)  # (1, 1, num_types)

            with torch.no_grad():
                for step in range(MAX_NODES):
                    logits = self.node_decoder(cond, prev)  # (1, 1, num_types+1)
                    logits_last = logits[0, -1] / max(temperature, 0.01)
                    probs = F.softmax(logits_last, dim=-1)
                    chosen = torch.multinomial(probs, 1).item()

                    if chosen == NUM_NODE_TYPES:  # STOP token
                        break

                    node_types.append(int(chosen))
                    one_hot = torch.zeros(1, 1, NUM_NODE_TYPES)
                    one_hot[0, 0, int(chosen)] = 1.0
                    prev = torch.cat([prev, one_hot], dim=1)

            if not node_types:
                node_types = [0, 2, 5]  # api_gateway, backend_service, postgresql

            return self._to_arch(node_types, cond, constraints)

        def _to_arch(
            self,
            node_types: list[int],
            cond: torch.Tensor,
            constraints: InfraConstraints,
        ) -> ArchitectureGraph:
            from backend.models.schemas import ArchNode, ArchEdge, NodeMetadata
            import uuid

            comp_types = list(ComponentType)
            edge_types = list(EdgeType)

            nodes = []
            for i, t in enumerate(node_types):
                ctype = comp_types[t % len(comp_types)]
                nodes.append(ArchNode(
                    id=f"{ctype.value}_{i:03d}",
                    label=f"{ctype.value.replace('_', ' ').title()} {i}",
                    component_type=ctype,
                    metadata=NodeMetadata(),
                ))

            # Edge decoding
            n = len(nodes)
            node_emb = self.node_embed(torch.tensor(node_types, dtype=torch.long))
            cond_exp = cond.expand(n, -1)
            node_feats = torch.cat([node_emb, cond_exp], dim=-1)

            # Fully connected initial edge_index for edge decoder
            src_idx = torch.arange(n).unsqueeze(1).expand(-1, n).reshape(-1)
            dst_idx = torch.arange(n).unsqueeze(0).expand(n, -1).reshape(-1)
            edge_index = torch.stack([src_idx, dst_idx], dim=0)

            with torch.no_grad():
                edge_logits = self.edge_decoder(node_feats, edge_index)  # (n, n, num_edge+1)

            edges = []
            for i in range(n):
                for j in range(n):
                    if i == j:
                        continue
                    probs = F.softmax(edge_logits[i, j], dim=-1)
                    chosen = torch.argmax(probs).item()
                    if chosen < len(edge_types):  # not NO-EDGE
                        edges.append(ArchEdge(
                            source=nodes[i].id,
                            target=nodes[j].id,
                            edge_type=edge_types[int(chosen)],
                        ))

            return ArchitectureGraph(
                id=str(uuid.uuid4()),
                name="GNN Generated Architecture",
                nodes=nodes,
                edges=edges,
                constraints=constraints,
            )


def make_generator() -> "ConditionalGraphGenerator | None":
    if not HAS_TORCH:
        return None
    return ConditionalGraphGenerator()


def generate_training_dataset(
    n_samples: int = 5_000,
    seed: int = 42,
    output_path: str | None = None,
) -> list[dict]:
    """
    Procedurally generate (requirements, valid_architecture) pairs
    for supervised pre-training of the conditional GNN generator.
    """
    rng = random.Random(seed)
    dataset: list[dict] = []

    workload_presets = [
        {"expected_users": 1_000,  "expected_rps": 500,   "max_latency_ms": 500, "budget_monthly_usd": 500},
        {"expected_users": 10_000, "expected_rps": 5_000, "max_latency_ms": 200, "budget_monthly_usd": 3_000},
        {"expected_users": 50_000, "expected_rps": 20_000,"max_latency_ms": 100, "budget_monthly_usd": 10_000},
        {"expected_users":100_000, "expected_rps": 50_000,"max_latency_ms": 50,  "budget_monthly_usd": 30_000},
    ]

    for i in range(n_samples):
        preset = rng.choice(workload_presets)
        constraints = InfraConstraints(
            expected_users=int(preset["expected_users"] * rng.uniform(0.5, 2.0)),
            expected_rps=float(preset["expected_rps"] * rng.uniform(0.5, 2.0)),
            max_latency_ms=float(preset["max_latency_ms"] * rng.uniform(0.8, 1.5)),
            budget_monthly_usd=float(preset["budget_monthly_usd"] * rng.uniform(0.7, 1.5)),
            min_reliability=rng.choice([0.99, 0.999, 0.9999]),
            scalability_factor=rng.uniform(1.5, 5.0),
            region=rng.choice(["us-east-1", "us-west-2", "eu-west-1"]),
            compliance=rng.choice([[], ["pci-dss"], ["hipaa"]]),
        )

        gen = ArchitectureGenerator(constraints)
        arch = gen.generate(num_candidates=1)[0]

        req_vec = encode_requirements(constraints)

        node_type_ids = [
            list(ComponentType).index(n.component_type)
            for n in arch.nodes
        ]
        edge_list = [
            [arch.nodes.index(next(x for x in arch.nodes if x.id == e.source)),
             arch.nodes.index(next(x for x in arch.nodes if x.id == e.target)),
             list(EdgeType).index(e.edge_type)]
            for e in arch.edges
        ]

        dataset.append({
            "idx": i,
            "requirements": req_vec,
            "node_types": node_type_ids,
            "edges": edge_list,
            "arch_id": arch.id,
        })

    if output_path:
        import json
        with open(output_path, "w") as f:
            json.dump(dataset, f)
        logger.info(f"Saved {n_samples} training samples to {output_path}")

    return dataset
