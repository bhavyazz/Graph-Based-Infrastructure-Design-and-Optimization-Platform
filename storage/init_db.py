"""
One-shot DB init: creates the ledger SQLite file and verifies Postgres/pgvector.
Called from `make setup` and `scripts/demo.py`.
"""
from __future__ import annotations

import logging
import os

logger = logging.getLogger(__name__)


def init_sqlite() -> None:
    from storage.ledger import EvolutionLedger
    ledger = EvolutionLedger()
    logger.info(f"SQLite ledger ready at {ledger.db_path}")


def init_postgres() -> None:
    db_url = os.getenv("DATABASE_URL", "postgresql://platform:platform@localhost:5432/infra_platform")
    try:
        import psycopg2
        conn = psycopg2.connect(db_url)
        with conn.cursor() as cur:
            cur.execute("CREATE EXTENSION IF NOT EXISTS vector")
            cur.execute("SELECT version()")
            version = cur.fetchone()[0]
        conn.commit()
        conn.close()
        logger.info(f"PostgreSQL ready: {version[:40]}")
    except Exception as exc:
        logger.warning(f"PostgreSQL init skipped: {exc}")


def init_all() -> None:
    logging.basicConfig(level=logging.INFO)
    init_sqlite()
    init_postgres()
    logger.info("Storage init complete")


if __name__ == "__main__":
    init_all()
