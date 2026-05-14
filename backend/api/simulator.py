"""
Simulator API routes.
"""
from fastapi import APIRouter, HTTPException
from typing import Dict, List

from backend.simulator.engine import SimulationEngine
from backend.simulator.params import SimulatorParams
from backend.simulator.scenarios import SCENARIOS
from backend.api.architectures import architecture_store

import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api/simulator", tags=["Simulator"])

sim_engine = SimulationEngine()


@router.get("/scenarios")
async def list_scenarios():
    """List available simulation scenarios."""
    return {
        name: {
            "name": s.name,
            "type": s.scenario_type.value,
            "description": s.description,
            "duration_s": s.duration_s,
            "rps_multiplier": s.rps_multiplier,
        }
        for name, s in SCENARIOS.items()
    }


@router.get("/parameters")
async def get_parameters():
    """Get current simulator parameters."""
    return sim_engine.params.params


@router.post("/parameters/update")
async def update_parameter(category: str, key: str, value: float):
    """Update a simulator parameter."""
    sim_engine.params.update_parameter(category, key, value, source="api")
    return {"status": "updated", "category": category, "key": key, "value": value}


@router.post("/run/{arch_id}")
async def run_simulation(arch_id: str, scenario: str = "normal", num_requests: int = 5000):
    """Run simulation on an architecture."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    result = sim_engine.simulate(arch, scenario_name=scenario, num_requests=num_requests)
    return result.model_dump()


@router.post("/run-all/{arch_id}")
async def run_all_simulations(arch_id: str):
    """Run all scenarios on an architecture."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    results = sim_engine.run_all_scenarios(arch, num_requests=3000)
    return {name: result.model_dump() for name, result in results.items()}


@router.get("/calibration-history")
async def get_calibration_history():
    """Get simulator calibration history."""
    return sim_engine.params.get_calibration_history()
