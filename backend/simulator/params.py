"""
Configurable simulation parameters.
NOT hardcoded — supports calibration from real-world feedback.
"""
import json
from pathlib import Path
from typing import Dict, Any, Optional
from copy import deepcopy

DEFAULT_PARAMS = {
    # Latency ranges (min_ms, max_ms)
    "latency": {
        "api_gateway": (1, 5),
        "load_balancer": (0.5, 2),
        "backend_service": (5, 20),
        "service_replica": (5, 20),
        "postgresql": (50, 150),
        "redis_cache": (1, 10),
        "message_queue": (5, 50),
        "worker_service": (20, 100),
        "cdn": (2, 10),
        "network_hop": (1, 10),
    },
    # Reliability scores (probability of success per request)
    "reliability": {
        "api_gateway": 0.9999,
        "load_balancer": 0.99999,
        "backend_service": 0.999,
        "service_replica": 0.999,
        "postgresql": 0.9999,
        "redis_cache": 0.9999,
        "message_queue": 0.9999,
        "worker_service": 0.999,
        "cdn": 0.99999,
    },
    # Throughput limits (requests per second)
    "throughput": {
        "api_gateway": 10000,
        "load_balancer": 50000,
        "backend_service": 2000,
        "service_replica": 2000,
        "postgresql": 500,
        "redis_cache": 20000,
        "message_queue": 10000,
        "worker_service": 500,
        "cdn": 100000,
    },
    # Cache configuration
    "cache": {
        "hit_ratio": 0.85,
        "miss_penalty_ms": 50,
    },
    # Failure scenarios
    "failures": {
        "node_failure_prob": 0.001,
        "db_failure_prob": 0.0001,
        "network_partition_prob": 0.0001,
        "cascade_factor": 0.5,
    },
    # Traffic patterns
    "traffic": {
        "spike_multiplier": 3.0,
        "spike_duration_s": 30,
        "normal_rps": 1000,
    },
    # Cost per unit per month (USD)
    "cost": {
        "cpu_per_unit": 50.0,
        "memory_per_gb": 10.0,
        "storage_per_gb": 0.10,
        "network_per_gb": 0.05,
    },
    # Replication benefits
    "replication": {
        "latency_reduction_factor": 0.7,
        "reliability_improvement": 0.1,
        "throughput_multiplier": 0.8,  # per replica, diminishing
    },
}


class SimulatorParams:
    """
    Manages simulation parameters with support for:
    - Loading defaults
    - Calibration updates from real-world data
    - Serialization/deserialization
    """

    def __init__(self, params: Optional[Dict[str, Any]] = None):
        self.params = deepcopy(params or DEFAULT_PARAMS)
        self._calibration_history = []

    def get(self, category: str, key: str, default=None):
        """Get a parameter value."""
        return self.params.get(category, {}).get(key, default)

    def get_latency_range(self, component_type: str):
        """Get latency range for a component type."""
        return self.params["latency"].get(component_type, (5, 20))

    def get_reliability(self, component_type: str) -> float:
        """Get reliability score for a component type."""
        return self.params["reliability"].get(component_type, 0.999)

    def get_throughput(self, component_type: str) -> float:
        """Get throughput for a component type."""
        return self.params["throughput"].get(component_type, 1000)

    def update_parameter(self, category: str, key: str, value: Any, source: str = "manual"):
        """Update a simulation parameter (used for calibration)."""
        old_value = self.params.get(category, {}).get(key)
        if category not in self.params:
            self.params[category] = {}
        self.params[category][key] = value

        self._calibration_history.append({
            "category": category,
            "key": key,
            "old_value": old_value,
            "new_value": value,
            "source": source,
        })

    def calibrate_from_real_data(self, real_metrics: Dict[str, float]):
        """
        Calibrate simulation parameters using real-world measurement data.
        This is the core of the simulator calibration loop.
        """
        calibration_results = []

        for metric_key, real_value in real_metrics.items():
            # Parse metric key (e.g., "latency.postgresql" -> category="latency", key="postgresql")
            parts = metric_key.split(".")
            if len(parts) != 2:
                continue

            category, key = parts
            sim_value = self.get(category, key)
            if sim_value is None:
                continue

            # For range-type parameters (tuples)
            if isinstance(sim_value, (list, tuple)):
                sim_avg = (sim_value[0] + sim_value[1]) / 2
                mismatch = abs(real_value - sim_avg) / max(sim_avg, 1e-6)

                if mismatch > 0.1:  # >10% mismatch threshold
                    # Adjust range to center around real value
                    spread = (sim_value[1] - sim_value[0]) / 2
                    new_range = (
                        max(0, real_value - spread),
                        real_value + spread,
                    )
                    self.update_parameter(category, key, new_range, source="calibration")
                    calibration_results.append({
                        "parameter": f"{category}.{key}",
                        "simulated": sim_avg,
                        "real": real_value,
                        "mismatch_pct": round(mismatch * 100, 2),
                        "updated_to": new_range,
                    })
            else:
                # Scalar parameters
                mismatch = abs(real_value - sim_value) / max(abs(sim_value), 1e-6)
                if mismatch > 0.1:
                    # Exponential moving average update
                    alpha = 0.3
                    new_value = alpha * real_value + (1 - alpha) * sim_value
                    self.update_parameter(category, key, round(new_value, 6), source="calibration")
                    calibration_results.append({
                        "parameter": f"{category}.{key}",
                        "simulated": sim_value,
                        "real": real_value,
                        "mismatch_pct": round(mismatch * 100, 2),
                        "updated_to": round(new_value, 6),
                    })

        return calibration_results

    def save(self, filepath: str):
        """Save parameters to JSON file."""
        # Convert tuples to lists for JSON serialization
        serializable = self._make_serializable(self.params)
        with open(filepath, "w") as f:
            json.dump(serializable, f, indent=2)

    def load(self, filepath: str):
        """Load parameters from JSON file."""
        with open(filepath, "r") as f:
            data = json.load(f)
        self.params = self._restore_tuples(data)

    @staticmethod
    def _make_serializable(obj):
        if isinstance(obj, dict):
            return {k: SimulatorParams._make_serializable(v) for k, v in obj.items()}
        elif isinstance(obj, tuple):
            return list(obj)
        return obj

    @staticmethod
    def _restore_tuples(obj):
        if isinstance(obj, dict):
            return {k: SimulatorParams._restore_tuples(v) for k, v in obj.items()}
        elif isinstance(obj, list) and len(obj) == 2 and all(isinstance(x, (int, float)) for x in obj):
            return tuple(obj)
        return obj

    def get_calibration_history(self):
        return self._calibration_history
