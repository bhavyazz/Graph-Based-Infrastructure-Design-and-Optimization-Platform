"""
Architecture generation and management API routes.
"""
from fastapi import APIRouter, HTTPException
from typing import Dict, List, Optional
import time
import json

from backend.models.schemas import (
    InfraConstraints, ArchitectureGraph, GenerateRequest, GenerateResponse,
    SimulationResult
)
from backend.graph_generator.generator import ArchitectureGenerator, to_networkx, from_networkx
from backend.simulator.engine import SimulationEngine
from backend.gnn.encoder import GraphEncoder

import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/architectures", tags=["Architectures"])

# In-memory storage (would use DB in production)
architecture_store: Dict[str, ArchitectureGraph] = {}
encoder = GraphEncoder()
simulator = SimulationEngine()


@router.post("/generate", response_model=GenerateResponse)
async def generate_architectures(request: GenerateRequest):
    """Generate architecture candidates from constraints."""
    start = time.time()

    generator = ArchitectureGenerator(request.constraints)
    architectures = generator.generate(num_candidates=request.num_candidates)

    # Store architectures
    for arch in architectures:
        architecture_store[arch.id] = arch

    elapsed = (time.time() - start) * 1000

    return GenerateResponse(
        architectures=architectures,
        generation_time_ms=round(elapsed, 2),
    )


@router.get("/", response_model=List[ArchitectureGraph])
async def list_architectures():
    """List all stored architectures."""
    return list(architecture_store.values())


@router.get("/{arch_id}", response_model=ArchitectureGraph)
async def get_architecture(arch_id: str):
    """Get a specific architecture by ID."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")
    return arch


@router.delete("/{arch_id}")
async def delete_architecture(arch_id: str):
    """Delete an architecture."""
    if arch_id not in architecture_store:
        raise HTTPException(status_code=404, detail="Architecture not found")
    del architecture_store[arch_id]
    return {"status": "deleted", "id": arch_id}


@router.post("/{arch_id}/simulate", response_model=SimulationResult)
async def simulate_architecture(arch_id: str, scenario: str = "normal"):
    """Run simulation on an architecture."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    result = simulator.simulate(arch, scenario_name=scenario)
    return result


@router.post("/{arch_id}/simulate-all")
async def simulate_all_scenarios(arch_id: str):
    """Run all simulation scenarios on an architecture."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    results = simulator.run_all_scenarios(arch)
    return {name: result.model_dump() for name, result in results.items()}


@router.get("/{arch_id}/embedding")
async def get_embedding(arch_id: str):
    """Get GNN embedding for an architecture."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    embedding = encoder.encode(arch)
    return {
        "architecture_id": arch_id,
        "embedding": embedding,
        "dimension": len(embedding),
    }


@router.post("/compare")
async def compare_architectures(arch_ids: List[str]):
    """Compare multiple architectures."""
    results = {}
    for arch_id in arch_ids:
        arch = architecture_store.get(arch_id)
        if not arch:
            continue
        sim = simulator.simulate(arch)
        embedding = encoder.encode(arch)
        results[arch_id] = {
            "name": arch.name,
            "num_nodes": len(arch.nodes),
            "num_edges": len(arch.edges),
            "simulation": sim.model_dump(),
            "embedding_dim": len(embedding),
        }
    return results
