"""
Deployment and Monitoring API routes.
"""
from fastapi import APIRouter, HTTPException
from typing import Dict, List, Optional

from backend.models.schemas import DeploymentRequest, ArchitectureGraph
from backend.deployment.deployer import DeploymentManager
from backend.monitoring.collector import MetricsCollector, SimulatorCalibrator
from backend.simulator.params import SimulatorParams
from backend.api.architectures import architecture_store

import logging

logger = logging.getLogger(__name__)

router = APIRouter(prefix="/api", tags=["Deployment & Monitoring"])

deployment_manager = DeploymentManager()
metrics_collector = MetricsCollector()
calibrator = SimulatorCalibrator(metrics_collector)


# ─── Deployment Endpoints ────────────────────────────────────────────────────

@router.post("/deployment/create")
async def create_deployment(request: DeploymentRequest):
    """Create a new deployment."""
    arch = architecture_store.get(request.architecture_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    deployment = deployment_manager.create_deployment(request, arch)
    return deployment.model_dump()


@router.post("/deployment/{deployment_id}/start-canary")
async def start_canary(deployment_id: str, percentage: int = 5):
    """Start canary deployment."""
    try:
        deployment = deployment_manager.start_canary(deployment_id, percentage)
        return deployment.model_dump()
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/deployment/{deployment_id}/advance")
async def advance_canary(deployment_id: str):
    """Advance canary to next stage."""
    try:
        deployment = deployment_manager.advance_canary(deployment_id)
        return deployment.model_dump()
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.post("/deployment/{deployment_id}/rollback")
async def rollback_deployment(deployment_id: str):
    """Rollback a deployment."""
    try:
        deployment = deployment_manager.rollback(deployment_id)
        return deployment.model_dump()
    except ValueError as e:
        raise HTTPException(status_code=404, detail=str(e))


@router.get("/deployment/{deployment_id}")
async def get_deployment(deployment_id: str):
    """Get deployment status."""
    deployment = deployment_manager.get_deployment(deployment_id)
    if not deployment:
        raise HTTPException(status_code=404, detail="Deployment not found")
    return deployment.model_dump()


@router.get("/deployments")
async def list_deployments():
    """List all deployments."""
    return [d.model_dump() for d in deployment_manager.list_deployments()]


@router.post("/deployment/{arch_id}/simulate-canary")
async def simulate_canary_flow(arch_id: str):
    """Simulate a full canary deployment flow."""
    arch = architecture_store.get(arch_id)
    if not arch:
        raise HTTPException(status_code=404, detail="Architecture not found")

    flow = deployment_manager.simulate_canary_flow(arch)
    return flow


# ─── Monitoring Endpoints ────────────────────────────────────────────────────

@router.get("/monitoring/metrics")
async def get_current_metrics(use_real: bool = False):
    """Get current infrastructure metrics."""
    metrics = metrics_collector.get_metrics(use_real=use_real)
    return metrics


@router.get("/monitoring/history")
async def get_metrics_history(limit: int = 100):
    """Get metrics history."""
    return metrics_collector.get_history(limit=limit)


@router.post("/monitoring/calibrate")
async def calibrate_simulator():
    """Run simulator calibration using real/simulated metrics."""
    from backend.api.simulator import sim_engine

    metrics = metrics_collector.get_metrics(use_real=True)
    results = calibrator.calibrate(sim_engine.params, metrics)
    return {
        "calibration_results": results,
        "metrics_used": metrics,
    }


@router.get("/monitoring/mismatch-report")
async def get_mismatch_report():
    """Get simulator vs reality mismatch report."""
    from backend.api.simulator import sim_engine

    metrics = metrics_collector.get_metrics(use_real=True)
    report = calibrator.get_mismatch_report(sim_engine.params, metrics)
    return report


@router.get("/monitoring/calibration-history")
async def get_calibration_history():
    """Get calibration history."""
    return calibrator.get_calibration_history()
