"""
Infrastructure Design and Optimization Platform — FastAPI Application.
Main entry point for the backend API server.
"""
import sys
import os
import logging
from pathlib import Path

# Add project root to Python path
sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

from fastapi import FastAPI, Request
from fastapi.middleware.cors import CORSMiddleware
from fastapi.responses import JSONResponse
import time
import uvicorn

from backend.config import API_HOST, API_PORT, CORS_ORIGINS, LOG_LEVEL
from backend.api.architectures import router as arch_router
from backend.api.training import router as training_router
from backend.api.simulator import router as simulator_router
from backend.api.deployment import router as deployment_router
from backend.api.design import router as design_router

from prometheus_fastapi_instrumentator import Instrumentator

# Configure logging
logging.basicConfig(
    level=getattr(logging, LOG_LEVEL, logging.INFO),
    format="%(asctime)s [%(levelname)s] %(name)s: %(message)s",
    handlers=[logging.StreamHandler()],
)
logger = logging.getLogger(__name__)

# ─── Application ─────────────────────────────────────────────────────────────

app = FastAPI(
    title="Infrastructure Design & Optimization Platform",
    description=(
        "An Intelligent Graph-Based Infrastructure Design and Optimization Platform "
        "using Generative GNNs and Multi-Objective Reinforcement Learning"
    ),
    version="1.0.0",
    docs_url="/docs",
    redoc_url="/redoc",
)

# CORS
app.add_middleware(
    CORSMiddleware,
    allow_origins=["*"],
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)


# ─── Middleware ───────────────────────────────────────────────────────────────

@app.middleware("http")
async def add_process_time_header(request: Request, call_next):
    """Add processing time header to all responses."""
    start_time = time.time()
    response = await call_next(request)
    process_time = time.time() - start_time
    response.headers["X-Process-Time"] = str(round(process_time * 1000, 2))
    return response


# ─── Include Routers ─────────────────────────────────────────────────────────

app.include_router(arch_router)
app.include_router(training_router)
app.include_router(simulator_router)
app.include_router(deployment_router)
app.include_router(design_router)

Instrumentator().instrument(app).expose(app)


# ─── Root Endpoints ──────────────────────────────────────────────────────────

@app.get("/")
async def root():
    """API root — health check and system info."""
    return {
        "name": "Infrastructure Design & Optimization Platform",
        "version": "1.0.0",
        "status": "running",
        "docs": "/docs",
        "endpoints": {
            "architectures": "/api/architectures",
            "training": "/api/training",
            "simulator": "/api/simulator",
            "deployment": "/api/deployment",
            "monitoring": "/api/monitoring",
        },
    }


@app.get("/health")
async def health_check():
    """Health check endpoint."""
    return {"status": "healthy"}


# ─── Error Handlers ──────────────────────────────────────────────────────────

@app.exception_handler(Exception)
async def global_exception_handler(request: Request, exc: Exception):
    """Global exception handler."""
    logger.error(f"Unhandled exception: {exc}", exc_info=True)
    return JSONResponse(
        status_code=500,
        content={"detail": str(exc), "type": type(exc).__name__},
    )


# ─── Main ────────────────────────────────────────────────────────────────────

if __name__ == "__main__":
    logger.info(f"Starting server on {API_HOST}:{API_PORT}")
    uvicorn.run(
        "backend.main:app",
        host=API_HOST,
        port=API_PORT,
        reload=True,
        log_level=LOG_LEVEL.lower(),
    )
