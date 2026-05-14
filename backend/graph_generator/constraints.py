"""
Constraint-based heuristics for architecture generation.
Maps user constraints to architectural decisions.
"""
from backend.models.schemas import InfraConstraints, ComponentType
from typing import List, Dict, Any
import math


class ConstraintAnalyzer:
    """Analyzes user constraints and produces architectural recommendations."""

    def __init__(self, constraints: InfraConstraints):
        self.constraints = constraints

    def analyze(self) -> Dict[str, Any]:
        """Produce a full analysis of what the architecture needs."""
        return {
            "needs_cdn": self._needs_cdn(),
            "needs_load_balancer": self._needs_load_balancer(),
            "num_backend_services": self._estimate_services(),
            "needs_cache": self._needs_cache(),
            "needs_queue": self._needs_queue(),
            "needs_workers": self._needs_workers(),
            "db_replicas": self._estimate_db_replicas(),
            "backend_replicas": self._estimate_backend_replicas(),
            "complexity_tier": self._complexity_tier(),
        }

    def _needs_cdn(self) -> bool:
        return self.constraints.expected_users > 5000

    def _needs_load_balancer(self) -> bool:
        return self.constraints.expected_rps > 1000 or self.constraints.expected_users > 2000

    def _estimate_services(self) -> int:
        """Estimate number of microservices based on traffic and complexity."""
        rps = self.constraints.expected_rps
        if rps < 500:
            return 1
        elif rps < 2000:
            return 2
        elif rps < 10000:
            return 3
        else:
            return max(3, min(6, int(math.log2(rps / 1000)) + 2))

    def _needs_cache(self) -> bool:
        return (
            self.constraints.max_latency_ms < 100
            or self.constraints.expected_rps > 2000
        )

    def _needs_queue(self) -> bool:
        return (
            self.constraints.expected_rps > 5000
            or self.constraints.scalability_factor > 3.0
        )

    def _needs_workers(self) -> bool:
        return self._needs_queue()

    def _estimate_db_replicas(self) -> int:
        if self.constraints.min_reliability > 0.9999:
            return 3
        elif self.constraints.min_reliability > 0.999:
            return 2
        return 1

    def _estimate_backend_replicas(self) -> int:
        rps = self.constraints.expected_rps
        if rps < 1000:
            return 1
        elif rps < 5000:
            return 2
        elif rps < 20000:
            return 3
        else:
            return min(8, int(rps / 5000) + 1)

    def _complexity_tier(self) -> str:
        score = 0
        if self.constraints.expected_users > 10000:
            score += 2
        if self.constraints.expected_rps > 5000:
            score += 2
        if self.constraints.max_latency_ms < 50:
            score += 2
        if self.constraints.min_reliability > 0.9999:
            score += 1
        if self.constraints.scalability_factor > 3:
            score += 1

        if score >= 6:
            return "enterprise"
        elif score >= 3:
            return "production"
        else:
            return "standard"

    def get_required_components(self) -> List[ComponentType]:
        """Return the list of component types needed."""
        components = [ComponentType.API_GATEWAY, ComponentType.BACKEND_SERVICE, ComponentType.POSTGRESQL]

        analysis = self.analyze()
        if analysis["needs_cdn"]:
            components.insert(0, ComponentType.CDN)
        if analysis["needs_load_balancer"]:
            idx = 1 if ComponentType.CDN in components else 0
            components.insert(idx + 1, ComponentType.LOAD_BALANCER)
        if analysis["needs_cache"]:
            components.append(ComponentType.REDIS_CACHE)
        if analysis["needs_queue"]:
            components.append(ComponentType.MESSAGE_QUEUE)
        if analysis["needs_workers"]:
            components.append(ComponentType.WORKER_SERVICE)

        return components
