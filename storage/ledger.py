"""
SQLite Evolution Ledger.

Every RL step writes:
  (design_id, episode, step, action_taken, graph_hash,
   metrics_json, reward, seed, reasoning_token, created_at)

The UI reads this to replay the optimization as an animation.
Deterministic from seed + graph hash → all blueprints are idempotent and replayable.
"""
from __future__ import annotations

import json
import logging
import sqlite3
from contextlib import contextmanager
from datetime import datetime, timezone
from pathlib import Path
from typing import Any, Iterator

logger = logging.getLogger(__name__)

LEDGER_PATH = Path(__file__).parent / "evolution_ledger.db"


class EvolutionLedger:
    def __init__(self, db_path: str | Path = LEDGER_PATH) -> None:
        self.db_path = Path(db_path)
        self._init_db()

    def _init_db(self) -> None:
        with self._conn() as conn:
            conn.execute("""
                CREATE TABLE IF NOT EXISTS evolution_steps (
                    id            INTEGER PRIMARY KEY AUTOINCREMENT,
                    design_id     TEXT NOT NULL,
                    episode       INTEGER NOT NULL,
                    step          INTEGER NOT NULL,
                    action_taken  TEXT NOT NULL,
                    graph_hash    TEXT NOT NULL,
                    graph_json    TEXT,
                    metrics       TEXT,
                    reward        REAL,
                    seed          INTEGER,
                    reasoning     TEXT,
                    created_at    TEXT NOT NULL
                )
            """)
            conn.execute("CREATE INDEX IF NOT EXISTS idx_design ON evolution_steps(design_id)")
            conn.execute("CREATE INDEX IF NOT EXISTS idx_design_ep ON evolution_steps(design_id, episode)")

    @contextmanager
    def _conn(self) -> Iterator[sqlite3.Connection]:
        conn = sqlite3.connect(self.db_path, check_same_thread=False)
        conn.row_factory = sqlite3.Row
        try:
            yield conn
            conn.commit()
        finally:
            conn.close()

    def record(
        self,
        design_id: str,
        episode: int,
        step: int,
        action_taken: str,
        graph_hash: str,
        metrics: dict | None = None,
        reward: float = 0.0,
        seed: int = 42,
        graph_json: dict | None = None,
        reasoning: str = "",
    ) -> None:
        with self._conn() as conn:
            conn.execute(
                """INSERT INTO evolution_steps
                   (design_id, episode, step, action_taken, graph_hash,
                    graph_json, metrics, reward, seed, reasoning, created_at)
                   VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)""",
                (
                    design_id, episode, step, action_taken, graph_hash,
                    json.dumps(graph_json) if graph_json else None,
                    json.dumps(metrics) if metrics else None,
                    reward, seed, reasoning,
                    datetime.now(timezone.utc).isoformat(),
                ),
            )

    def get_trace(self, design_id: str) -> list[dict]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT * FROM evolution_steps WHERE design_id = ? ORDER BY episode, step",
                (design_id,),
            ).fetchall()
        return [dict(row) for row in rows]

    def get_best(self, design_id: str) -> dict | None:
        with self._conn() as conn:
            row = conn.execute(
                "SELECT * FROM evolution_steps WHERE design_id = ? ORDER BY reward DESC LIMIT 1",
                (design_id,),
            ).fetchone()
        return dict(row) if row else None

    def list_designs(self) -> list[str]:
        with self._conn() as conn:
            rows = conn.execute(
                "SELECT DISTINCT design_id FROM evolution_steps ORDER BY MIN(created_at) DESC"
            ).fetchall()
        return [row["design_id"] for row in rows]

    def get_pareto_front(self, design_id: str) -> list[dict]:
        """Return non-dominated steps for this design (latency vs cost trade-off)."""
        trace = self.get_trace(design_id)
        candidates = []
        for row in trace:
            metrics = json.loads(row["metrics"]) if row["metrics"] else {}
            lat  = metrics.get("avg_latency_ms", 9999)
            cost = metrics.get("total_cost_monthly", 9999)
            rel  = metrics.get("reliability", 0)
            candidates.append({**row, "_lat": lat, "_cost": cost, "_rel": rel})

        # NSGA-II dominance check (latency + cost, maximize reliability)
        pareto: list[dict] = []
        for c in candidates:
            dominated = False
            for other in candidates:
                if (other["_lat"] <= c["_lat"] and
                        other["_cost"] <= c["_cost"] and
                        other["_rel"] >= c["_rel"] and
                        (other["_lat"] < c["_lat"] or other["_cost"] < c["_cost"] or other["_rel"] > c["_rel"])):
                    dominated = True
                    break
            if not dominated:
                pareto.append(c)
        return pareto
