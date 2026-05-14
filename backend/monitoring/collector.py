"""
Monitoring Metrics Collector.
Collects and aggregates metrics from Prometheus or generates simulated metrics.
"""
import time
import random
from typing import Dict, List, Optional, Any
from datetime import datetime, timedelta

import logging

logger = logging.getLogger(__name__)

# Try to import Prometheus client
try:
    import requests as http_requests
    HAS_REQUESTS = True
except ImportError:
    HAS_REQUESTS = False


class MetricsCollector:
    """
    Collects infrastructure metrics from Prometheus or generates simulated metrics.
    """

    def __init__(self, prometheus_url: str = "http://localhost:9090"):
        self.prometheus_url = prometheus_url
        self.metrics_history: List[Dict[str, Any]] = []

    def collect_real_metrics(self) -> Optional[Dict[str, float]]:
        """Collect real metrics from Prometheus."""
        if not HAS_REQUESTS:
            logger.warning("requests library not available for Prometheus queries")
            return None

        try:
            metrics = {}

            # Query Prometheus for key metrics
            queries = {
                "nginx_requests_total": 'sum(rate(nginx_http_requests_total[1m]))',
                "nginx_latency_avg": 'avg(nginx_http_request_duration_seconds_sum / nginx_http_request_duration_seconds_count)',
                "backend_latency_avg": 'avg(rate(http_request_duration_seconds_sum[1m]) / rate(http_request_duration_seconds_count[1m]))',
                "error_rate": 'sum(rate(nginx_http_requests_total{status=~"5.."}[1m])) / sum(rate(nginx_http_requests_total[1m]))',
                "cpu_usage": 'avg(rate(container_cpu_usage_seconds_total[1m]))',
                "memory_usage": 'avg(container_memory_usage_bytes) / avg(container_spec_memory_limit_bytes)',
            }

            for name, query in queries.items():
                try:
                    response = http_requests.get(
                        f"{self.prometheus_url}/api/v1/query",
                        params={"query": query},
                        timeout=5,
                    )
                    if response.status_code == 200:
                        data = response.json()
                        if data.get("data", {}).get("result"):
                            value = float(data["data"]["result"][0]["value"][1])
                            metrics[name] = value
                except Exception as e:
                    logger.debug(f"Failed to query {name}: {e}")

            if metrics:
                self.metrics_history.append({
                    "timestamp": datetime.utcnow().isoformat(),
                    "source": "prometheus",
                    "metrics": metrics,
                })

            return metrics if metrics else None

        except Exception as e:
            logger.error(f"Failed to collect metrics from Prometheus: {e}")
            return None

    def generate_simulated_metrics(
        self, base_latency: float = 50.0, base_rps: float = 1000.0
    ) -> Dict[str, float]:
        """Generate realistic simulated metrics for testing."""
        metrics = {
            "nginx_requests_total": base_rps * (0.9 + random.random() * 0.2),
            "nginx_latency_avg": base_latency * (0.8 + random.random() * 0.4) / 1000,  # seconds
            "backend_latency_avg": (base_latency * 0.6) * (0.7 + random.random() * 0.6) / 1000,
            "db_latency_avg": (base_latency * 1.5) * (0.8 + random.random() * 0.4) / 1000,
            "redis_latency_avg": 3.0 * (0.5 + random.random()) / 1000,
            "error_rate": random.uniform(0.001, 0.01),
            "cpu_usage": random.uniform(0.2, 0.6),
            "memory_usage": random.uniform(0.3, 0.7),
            "throughput_rps": base_rps * (0.85 + random.random() * 0.3),
            "active_connections": int(base_rps * random.uniform(0.5, 1.5)),
        }

        self.metrics_history.append({
            "timestamp": datetime.utcnow().isoformat(),
            "source": "simulated",
            "metrics": metrics,
        })

        return metrics

    def get_metrics(self, use_real: bool = True) -> Dict[str, float]:
        """Get metrics, falling back to simulated if real not available."""
        if use_real:
            real = self.collect_real_metrics()
            if real:
                return real

        return self.generate_simulated_metrics()

    def get_history(self, limit: int = 100) -> List[Dict[str, Any]]:
        """Get recent metrics history."""
        return self.metrics_history[-limit:]

    def get_time_series(
        self, metric_name: str, duration_minutes: int = 60
    ) -> List[Dict[str, Any]]:
        """Get time series data for a specific metric."""
        series = []
        for entry in self.metrics_history:
            if metric_name in entry.get("metrics", {}):
                series.append({
                    "timestamp": entry["timestamp"],
                    "value": entry["metrics"][metric_name],
                })
        return series[-duration_minutes:]


class SimulatorCalibrator:
    """
    Calibrates the simulator using real-world metrics.
    Implements the feedback loop between real deployment and simulator.
    """

    def __init__(self, collector: MetricsCollector):
        self.collector = collector
        self.calibration_history = []

    def calibrate(
        self, simulator_params, real_metrics: Optional[Dict[str, float]] = None
    ) -> List[Dict[str, Any]]:
        """
        Compare simulator predictions with real metrics and calibrate.

        This is the core calibration loop:
        1. Compare simulator predictions vs real-world metrics
        2. Detect mismatch
        3. Update simulator parameters
        """
        if real_metrics is None:
            real_metrics = self.collector.get_metrics(use_real=True)

        # Map real metrics to simulator parameter format
        metric_mapping = {
            "db_latency_avg": ("latency", "postgresql"),
            "redis_latency_avg": ("latency", "redis_cache"),
            "backend_latency_avg": ("latency", "backend_service"),
            "error_rate": ("failures", "node_failure_prob"),
        }

        calibration_data = {}
        for real_key, (sim_category, sim_key) in metric_mapping.items():
            if real_key in real_metrics:
                real_value = real_metrics[real_key]
                # Convert seconds to ms for latency metrics
                if "latency" in real_key:
                    real_value *= 1000  # s -> ms
                calibration_data[f"{sim_category}.{sim_key}"] = real_value

        # Apply calibration
        results = simulator_params.calibrate_from_real_data(calibration_data)

        self.calibration_history.append({
            "timestamp": datetime.utcnow().isoformat(),
            "real_metrics": real_metrics,
            "calibration_results": results,
            "num_parameters_updated": len(results),
        })

        logger.info(f"Calibration complete: {len(results)} parameters updated")
        return results

    def get_calibration_history(self) -> List[Dict[str, Any]]:
        """Get calibration history."""
        return self.calibration_history

    def get_mismatch_report(
        self, simulator_params, real_metrics: Dict[str, float]
    ) -> Dict[str, Any]:
        """Generate a detailed mismatch report between simulator and reality."""
        report = {
            "timestamp": datetime.utcnow().isoformat(),
            "mismatches": [],
            "aligned": [],
            "overall_accuracy": 0.0,
        }

        metric_mapping = {
            "db_latency_avg": ("latency", "postgresql", 1000),
            "redis_latency_avg": ("latency", "redis_cache", 1000),
            "backend_latency_avg": ("latency", "backend_service", 1000),
        }

        total_metrics = 0
        aligned_count = 0

        for real_key, (cat, key, multiplier) in metric_mapping.items():
            if real_key in real_metrics:
                real_value = real_metrics[real_key] * multiplier
                sim_range = simulator_params.get(cat, key)

                if isinstance(sim_range, (list, tuple)):
                    sim_avg = (sim_range[0] + sim_range[1]) / 2
                else:
                    sim_avg = sim_range

                mismatch_pct = abs(real_value - sim_avg) / max(sim_avg, 1e-6) * 100

                entry = {
                    "metric": real_key,
                    "real_value": round(real_value, 2),
                    "simulated_value": round(sim_avg, 2),
                    "mismatch_pct": round(mismatch_pct, 2),
                }

                total_metrics += 1
                if mismatch_pct <= 10:
                    report["aligned"].append(entry)
                    aligned_count += 1
                else:
                    report["mismatches"].append(entry)

        report["overall_accuracy"] = round(
            (aligned_count / max(total_metrics, 1)) * 100, 2
        )

        return report
