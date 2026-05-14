"""
Deployment and Canary Deployment Logic.
Manages staged rollouts with automatic rollback.
"""
import time
import uuid
from typing import Dict, List, Optional, Any
from enum import Enum
from copy import deepcopy

from backend.models.schemas import (
    ArchitectureGraph, DeploymentState, DeploymentStatus, DeploymentRequest
)
from backend.config import DEPLOYMENT_CONFIG

import logging

logger = logging.getLogger(__name__)


class DeploymentManager:
    """
    Manages deployment of optimized architectures.
    Supports canary, rolling, and blue-green deployment strategies.
    """

    def __init__(self):
        self.deployments: Dict[str, DeploymentState] = {}
        self.active_architecture: Optional[ArchitectureGraph] = None

    def create_deployment(
        self, request: DeploymentRequest, architecture: ArchitectureGraph
    ) -> DeploymentState:
        """Create a new deployment."""
        deployment = DeploymentState(
            architecture_id=request.architecture_id,
            status=DeploymentStatus.PENDING,
            current_percentage=0,
        )
        self.deployments[deployment.id] = deployment
        logger.info(f"Deployment {deployment.id} created for architecture {request.architecture_id}")
        return deployment

    def start_canary(
        self, deployment_id: str, initial_percentage: int = None
    ) -> DeploymentState:
        """Start canary deployment with initial traffic percentage."""
        deployment = self.deployments.get(deployment_id)
        if not deployment:
            raise ValueError(f"Deployment {deployment_id} not found")

        pct = initial_percentage or DEPLOYMENT_CONFIG["canary_percentage"]
        deployment.status = DeploymentStatus.CANARY
        deployment.current_percentage = pct
        deployment.started_at = None  # Would be set in real deployment

        logger.info(f"Canary deployment started: {pct}% traffic")
        return deployment

    def advance_canary(self, deployment_id: str) -> DeploymentState:
        """Advance canary to next stage."""
        deployment = self.deployments.get(deployment_id)
        if not deployment:
            raise ValueError(f"Deployment {deployment_id} not found")

        stages = DEPLOYMENT_CONFIG["staged_percentages"]
        current_idx = -1
        for i, pct in enumerate(stages):
            if deployment.current_percentage <= pct:
                current_idx = i
                break

        if current_idx < len(stages) - 1:
            next_pct = stages[current_idx + 1]
            deployment.current_percentage = next_pct
            logger.info(f"Canary advanced to {next_pct}%")

            if next_pct >= 100:
                deployment.status = DeploymentStatus.COMPLETED
        else:
            deployment.status = DeploymentStatus.COMPLETED
            deployment.current_percentage = 100

        return deployment

    def check_health(
        self, deployment_id: str, metrics: Dict[str, float]
    ) -> Dict[str, Any]:
        """
        Check deployment health against rollback thresholds.
        Returns health status and recommendation.
        """
        deployment = self.deployments.get(deployment_id)
        if not deployment:
            raise ValueError(f"Deployment {deployment_id} not found")

        thresholds = DEPLOYMENT_CONFIG["rollback_threshold"]
        issues = []
        healthy = True

        if metrics.get("error_rate", 0) > thresholds["error_rate"]:
            issues.append(
                f"Error rate {metrics['error_rate']:.2%} exceeds threshold {thresholds['error_rate']:.2%}"
            )
            healthy = False

        if metrics.get("latency_p99", 0) > thresholds["latency_p99"]:
            issues.append(
                f"P99 latency {metrics['latency_p99']:.0f}ms exceeds threshold {thresholds['latency_p99']}ms"
            )
            healthy = False

        result = {
            "deployment_id": deployment_id,
            "healthy": healthy,
            "issues": issues,
            "recommendation": "continue" if healthy else "rollback",
            "current_percentage": deployment.current_percentage,
        }

        if not healthy:
            logger.warning(f"Deployment {deployment_id} unhealthy: {issues}")

        return result

    def rollback(self, deployment_id: str) -> DeploymentState:
        """Rollback a deployment."""
        deployment = self.deployments.get(deployment_id)
        if not deployment:
            raise ValueError(f"Deployment {deployment_id} not found")

        deployment.status = DeploymentStatus.ROLLING_BACK
        deployment.current_percentage = 0
        logger.info(f"Rolling back deployment {deployment_id}")

        # Simulate rollback
        deployment.status = DeploymentStatus.ROLLED_BACK
        return deployment

    def get_deployment(self, deployment_id: str) -> Optional[DeploymentState]:
        """Get deployment state."""
        return self.deployments.get(deployment_id)

    def list_deployments(self) -> List[DeploymentState]:
        """List all deployments."""
        return list(self.deployments.values())

    def simulate_canary_flow(
        self, architecture: ArchitectureGraph
    ) -> Dict[str, Any]:
        """
        Simulate a full canary deployment flow with health checks.
        Returns the complete flow record.
        """
        request = DeploymentRequest(
            architecture_id=architecture.id,
            strategy="canary",
            canary_percentage=DEPLOYMENT_CONFIG["canary_percentage"],
        )

        deployment = self.create_deployment(request, architecture)
        flow_record = {"stages": [], "final_status": ""}

        # Start canary
        self.start_canary(deployment.id)
        stages = DEPLOYMENT_CONFIG["staged_percentages"]

        for i, target_pct in enumerate(stages):
            # Simulate metrics for this stage
            # In real system, these would come from monitoring
            simulated_metrics = {
                "error_rate": 0.001 + (0.001 * i),  # Slightly increasing
                "latency_p99": 150 + (10 * i),
                "throughput_rps": 1000 * (target_pct / 100),
            }

            health = self.check_health(deployment.id, simulated_metrics)

            stage_record = {
                "stage": i + 1,
                "percentage": target_pct,
                "metrics": simulated_metrics,
                "health": health,
            }
            flow_record["stages"].append(stage_record)

            if not health["healthy"]:
                self.rollback(deployment.id)
                flow_record["final_status"] = "rolled_back"
                return flow_record

            if i < len(stages) - 1:
                self.advance_canary(deployment.id)

        flow_record["final_status"] = "completed"
        deployment.status = DeploymentStatus.COMPLETED
        return flow_record
