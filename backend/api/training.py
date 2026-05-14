"""
RL Training API routes.
"""
from fastapi import APIRouter, HTTPException, BackgroundTasks
from typing import Dict, Optional
import asyncio

from backend.models.schemas import (
    InfraConstraints, OptimizeRequest, OptimizeResponse,
    ArchitectureGraph, ExplanationEntry
)
from backend.rl.agent import OptimizationAgent
from backend.api.architectures import architecture_store

import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/training", tags=["RL Training"])

# Training session storage
training_sessions: Dict[str, Dict] = {}
active_training: Dict[str, bool] = {}


@router.post("/optimize")
async def optimize_architecture(request: OptimizeRequest):
    """Start architecture optimization using RL."""
    arch = architecture_store.get(request.architecture_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    agent = OptimizationAgent(request.constraints)

    # Run optimization (synchronously for now, could be async with Celery)
    result = agent.optimize(
        architecture=arch,
        max_iterations=request.max_iterations,
        use_sb3=False,  # Use built-in agent by default
    )

    # Store optimized architecture
    optimized = result["optimized_architecture"]
    architecture_store[optimized.id] = optimized

    # Store session
    session_id = result["session"].id
    training_sessions[session_id] = {
        "session": result["session"].model_dump(),
        "original_id": request.architecture_id,
        "optimized_id": optimized.id,
        "improvements": result["improvements"],
        "training_history": result["training_history"],
        "episode_rewards": result["episode_rewards"],
        "explanations": result["explanations"],
        "training_time_s": result["training_time_s"],
        "original_metrics": result["original_metrics"].model_dump(),
        "optimized_metrics": result["optimized_metrics"].model_dump(),
    }

    return {
        "session_id": session_id,
        "original_architecture_id": request.architecture_id,
        "optimized_architecture_id": optimized.id,
        "improvements": result["improvements"],
        "training_time_s": result["training_time_s"],
        "num_explanations": len(result["explanations"]),
        "episode_rewards": result["episode_rewards"],
    }


@router.get("/sessions")
async def list_sessions():
    """List all training sessions."""
    return {
        sid: {
            "original_id": data["original_id"],
            "optimized_id": data["optimized_id"],
            "improvements": data["improvements"],
            "training_time_s": data["training_time_s"],
        }
        for sid, data in training_sessions.items()
    }


@router.get("/sessions/{session_id}")
async def get_session(session_id: str):
    """Get detailed training session data."""
    if session_id not in training_sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    return training_sessions[session_id]


@router.get("/sessions/{session_id}/history")
async def get_training_history(session_id: str):
    """Get training history for visualization."""
    if session_id not in training_sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    return {
        "history": training_sessions[session_id]["training_history"],
        "episode_rewards": training_sessions[session_id]["episode_rewards"],
    }


@router.get("/sessions/{session_id}/explanations")
async def get_explanations(session_id: str):
    """Get explanations for training decisions."""
    if session_id not in training_sessions:
        raise HTTPException(status_code=404, detail="Session not found")
    return training_sessions[session_id]["explanations"]
