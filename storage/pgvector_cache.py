"""
pgvector Architecture Cache.

Stores GNN graph embeddings alongside full graph JSON.
On a new requirement, retrieve top-k similar past designs as warm starts for RL.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
from typing import Any

import numpy as np

logger = logging.getLogger(__name__)

DATABASE_URL = os.getenv(
    "DATABASE_URL",
    "postgresql://platform:platform@localhost:5432/infra_platform",
)

try:
    import psycopg2
    import psycopg2.extras
    HAS_PSYCOPG2 = True
except ImportError:
    HAS_PSYCOPG2 = False
    logger.warning("psycopg2 not available — pgvector cache disabled")


def _req_hash(req_vec: list[float]) -> str:
    return hashlib.sha256(json.dumps(req_vec, sort_keys=True).encode()).hexdigest()[:16]


class ArchitectureCache:
    """
    Wraps the architecture_embeddings table (pgvector).

    Schema (created in init_db.sql):
        id, design_id, requirement_hash, embedding VECTOR(256),
        graph_json JSONB, metrics_json JSONB, created_at
    """

    def __init__(self, db_url: str = DATABASE_URL) -> None:
        self.db_url = db_url
        self._conn = None

    def _get_conn(self):
        if self._conn is None or self._conn.closed:
            self._conn = psycopg2.connect(self.db_url)
        return self._conn

    def store(
        self,
        design_id: str,
        requirement_vec: list[float],
        embedding: list[float],
        graph_json: dict,
        metrics_json: dict | None = None,
    ) -> None:
        if not HAS_PSYCOPG2:
            return
        req_hash = _req_hash(requirement_vec)
        emb_str  = "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"
        try:
            conn = self._get_conn()
            with conn.cursor() as cur:
                cur.execute(
                    """INSERT INTO architecture_embeddings
                       (design_id, requirement_hash, embedding, graph_json, metrics_json)
                       VALUES (%s, %s, %s::vector, %s, %s)
                       ON CONFLICT DO NOTHING""",
                    (
                        design_id,
                        req_hash,
                        emb_str,
                        json.dumps(graph_json),
                        json.dumps(metrics_json) if metrics_json else None,
                    ),
                )
            conn.commit()
        except Exception as exc:
            logger.error(f"pgvector store failed: {exc}")
            if self._conn:
                self._conn.rollback()

    def retrieve_similar(
        self,
        requirement_vec: list[float],
        embedding: list[float],
        top_k: int = 5,
    ) -> list[dict]:
        """
        Retrieve top-k architectures by cosine similarity of their embeddings
        to the query embedding.
        """
        if not HAS_PSYCOPG2:
            return []
        emb_str = "[" + ",".join(f"{x:.6f}" for x in embedding) + "]"
        try:
            conn = self._get_conn()
            with conn.cursor(cursor_factory=psycopg2.extras.RealDictCursor) as cur:
                cur.execute(
                    """SELECT design_id, graph_json, metrics_json,
                              1 - (embedding <=> %s::vector) AS similarity
                       FROM architecture_embeddings
                       ORDER BY embedding <=> %s::vector
                       LIMIT %s""",
                    (emb_str, emb_str, top_k),
                )
                rows = cur.fetchall()
            return [
                {
                    "design_id":   row["design_id"],
                    "graph_json":  json.loads(row["graph_json"]) if row["graph_json"] else {},
                    "metrics":     json.loads(row["metrics_json"]) if row["metrics_json"] else {},
                    "similarity":  float(row["similarity"]),
                }
                for row in rows
            ]
        except Exception as exc:
            logger.error(f"pgvector retrieve failed: {exc}")
            return []

    def __del__(self) -> None:
        if self._conn and not self._conn.closed:
            self._conn.close()
