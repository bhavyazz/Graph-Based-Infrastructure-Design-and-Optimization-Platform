"""
Shared FastAPI setup: DB, Redis, OTel, Prometheus — imported by every microservice.
"""
from __future__ import annotations

import os
import logging
from contextlib import asynccontextmanager
from typing import AsyncGenerator

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
import redis.asyncio as aioredis
from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine
from sqlalchemy.orm import DeclarativeBase
from prometheus_fastapi_instrumentator import Instrumentator

# ── OTel ──────────────────────────────────────────────────────────────────────
from opentelemetry import trace
from opentelemetry.sdk.trace import TracerProvider
from opentelemetry.sdk.trace.export import BatchSpanProcessor
from opentelemetry.exporter.otlp.proto.http.trace_exporter import OTLPSpanExporter
from opentelemetry.instrumentation.fastapi import FastAPIInstrumentor
from opentelemetry.sdk.resources import Resource

logger = logging.getLogger(__name__)

DATABASE_URL = os.getenv("DATABASE_URL", "postgresql+asyncpg://platform:platform@localhost:5432/infra_platform")
REDIS_URL    = os.getenv("REDIS_URL", "redis://localhost:6379/0")
OTEL_ENDPOINT = os.getenv("OTEL_EXPORTER_OTLP_ENDPOINT", "http://localhost:4318")
SERVICE_NAME  = os.getenv("OTEL_SERVICE_NAME", "unknown-service")

# Convert sync URL to async URL if needed
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+asyncpg://", 1)

# ── SQLAlchemy async engine ───────────────────────────────────────────────────
engine = create_async_engine(DATABASE_URL, pool_size=10, max_overflow=20, echo=False)
AsyncSessionLocal = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


class Base(DeclarativeBase):
    pass


async def get_db() -> AsyncGenerator[AsyncSession, None]:
    async with AsyncSessionLocal() as session:
        try:
            yield session
        except Exception:
            await session.rollback()
            raise
        finally:
            await session.close()


# ── Redis ─────────────────────────────────────────────────────────────────────
redis_client: aioredis.Redis | None = None


async def get_redis() -> aioredis.Redis:
    return redis_client  # type: ignore[return-value]


# ── OTel setup ────────────────────────────────────────────────────────────────
def setup_otel(service_name: str) -> None:
    resource = Resource.create({"service.name": service_name})
    provider = TracerProvider(resource=resource)
    exporter = OTLPSpanExporter(endpoint=f"{OTEL_ENDPOINT}/v1/traces")
    provider.add_span_processor(BatchSpanProcessor(exporter))
    trace.set_tracer_provider(provider)


# ── App factory ───────────────────────────────────────────────────────────────
def create_app(service_name: str, title: str) -> FastAPI:
    setup_otel(service_name)

    @asynccontextmanager
    async def lifespan(app: FastAPI):
        global redis_client
        redis_client = aioredis.from_url(REDIS_URL, decode_responses=True)
        logger.info(f"{service_name} started. DB={DATABASE_URL[:40]}...")
        yield
        if redis_client:
            await redis_client.close()
        await engine.dispose()

    app = FastAPI(title=title, version="1.0.0", lifespan=lifespan)

    app.add_middleware(
        CORSMiddleware,
        allow_origins=["*"],
        allow_methods=["*"],
        allow_headers=["*"],
    )

    # Instrument with Prometheus
    Instrumentator().instrument(app).expose(app)

    # Instrument with OTel
    FastAPIInstrumentor.instrument_app(app)

    @app.get("/health")
    async def health():
        return {"status": "healthy", "service": service_name}

    return app
