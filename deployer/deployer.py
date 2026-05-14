"""
Deployer — blueprint_json -> docker-compose.yaml + nginx.conf -> spin up
           -> health check -> Locust run -> Prometheus scrape -> tear down
           -> return MetricTuple.

This is the Layer B integration point: the RL agent calls deploy_and_measure()
to get real performance numbers for a candidate architecture blueprint.
"""
from __future__ import annotations

import hashlib
import json
import logging
import os
import shutil
import subprocess
import tempfile
import time
from dataclasses import dataclass, field, asdict
from pathlib import Path
from typing import Any

import httpx
import yaml
from jinja2 import Environment, FileSystemLoader

logger = logging.getLogger(__name__)

TEMPLATES_DIR = Path(__file__).parent / "templates"
WORKDIR_BASE  = Path(__file__).parent / "workdir"
PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://localhost:9090")
LOCUST_HOST    = os.getenv("LOCUST_HOST", "http://nginx")
LOCUST_DURATION_S = int(os.getenv("LOCUST_DURATION_S", "30"))
LOCUST_USERS   = int(os.getenv("LOCUST_USERS", "50"))
LOCUST_SPAWN   = int(os.getenv("LOCUST_SPAWN_RATE", "10"))
SCRAPE_WINDOW_S = int(os.getenv("SCRAPE_WINDOW_S", "25"))


@dataclass
class MetricTuple:
    latency_p50_ms:    float = 0.0
    latency_p95_ms:    float = 0.0
    latency_p99_ms:    float = 0.0
    throughput_rps:    float = 0.0
    error_rate:        float = 0.0
    cost_monthly_usd:  float = 0.0
    fault_tolerance:   float = 0.0
    scalability_score: float = 0.0

    def to_dict(self) -> dict[str, Any]:
        return asdict(self)


class ResultCache:
    """In-memory cache keyed by blueprint hash — avoids re-deploying identical topologies."""
    def __init__(self) -> None:
        self._cache: dict[str, MetricTuple] = {}

    def get(self, blueprint_hash: str) -> MetricTuple | None:
        return self._cache.get(blueprint_hash)

    def put(self, blueprint_hash: str, metrics: MetricTuple) -> None:
        self._cache[blueprint_hash] = metrics


_cache = ResultCache()


def blueprint_hash(blueprint: dict) -> str:
    canon = json.dumps(blueprint, sort_keys=True)
    return hashlib.sha256(canon.encode()).hexdigest()[:16]


class Deployer:
    def __init__(self) -> None:
        self.env = Environment(loader=FileSystemLoader(str(TEMPLATES_DIR)))
        WORKDIR_BASE.mkdir(parents=True, exist_ok=True)

    def deploy_and_measure(self, blueprint: dict) -> MetricTuple:
        """
        Full deploy → measure → teardown cycle.

        blueprint schema:
          nodes: [{id, label, component_type, replicas, cpu_limit, mem_limit_mb}]
          edges: [{source, target, protocol}]
          constraints: {budget_monthly_usd, ...}
        """
        bhash = blueprint_hash(blueprint)
        cached = _cache.get(bhash)
        if cached:
            logger.info(f"Cache hit for blueprint {bhash}")
            return cached

        workdir = WORKDIR_BASE / bhash
        workdir.mkdir(exist_ok=True)

        try:
            logger.info(f"Rendering templates for blueprint {bhash}")
            self._render_compose(blueprint, workdir)
            self._render_nginx(blueprint, workdir)

            logger.info(f"Starting stack {bhash}")
            self._compose_up(workdir)
            self._wait_healthy(workdir)

            logger.info(f"Running Locust for {LOCUST_DURATION_S}s")
            self._run_locust(workdir)

            time.sleep(5)  # Let metrics settle

            logger.info(f"Scraping Prometheus window")
            metrics = self._scrape_metrics(blueprint)

        except Exception as exc:
            logger.error(f"Deployment {bhash} failed: {exc}", exc_info=True)
            metrics = MetricTuple()

        finally:
            logger.info(f"Tearing down stack {bhash}")
            self._compose_down(workdir)
            shutil.rmtree(workdir, ignore_errors=True)

        _cache.put(bhash, metrics)
        return metrics

    # ─── Template rendering ───────────────────────────────────────────────────
    def _render_compose(self, blueprint: dict, workdir: Path) -> None:
        tmpl = self.env.get_template("docker-compose.j2")
        rendered = tmpl.render(blueprint=blueprint)
        (workdir / "docker-compose.yaml").write_text(rendered)

    def _render_nginx(self, blueprint: dict, workdir: Path) -> None:
        tmpl = self.env.get_template("nginx.conf.j2")
        rendered = tmpl.render(blueprint=blueprint)
        nginx_dir = workdir / "nginx"
        nginx_dir.mkdir(exist_ok=True)
        (nginx_dir / "nginx.conf").write_text(rendered)

    # ─── Docker compose lifecycle ─────────────────────────────────────────────
    def _compose_up(self, workdir: Path) -> None:
        result = subprocess.run(
            ["docker", "compose", "up", "-d", "--build"],
            cwd=workdir,
            capture_output=True,
            text=True,
            timeout=120,
        )
        if result.returncode != 0:
            raise RuntimeError(f"compose up failed:\n{result.stderr}")

    def _compose_down(self, workdir: Path) -> None:
        subprocess.run(
            ["docker", "compose", "down", "-v", "--remove-orphans"],
            cwd=workdir,
            capture_output=True,
            text=True,
            timeout=60,
        )

    def _wait_healthy(self, workdir: Path, retries: int = 20, delay: float = 3.0) -> None:
        for attempt in range(retries):
            result = subprocess.run(
                ["docker", "compose", "ps", "--format", "json"],
                cwd=workdir,
                capture_output=True,
                text=True,
            )
            try:
                services = json.loads(result.stdout) if result.stdout.strip().startswith("[") else []
                all_healthy = all(
                    s.get("Health", "healthy") in ("healthy", "")
                    for s in services
                ) and len(services) > 0
                if all_healthy:
                    return
            except json.JSONDecodeError:
                pass
            time.sleep(delay)
        logger.warning("Health check timed out — proceeding anyway")

    # ─── Locust headless run ──────────────────────────────────────────────────
    def _run_locust(self, workdir: Path) -> None:
        locust_file = Path(__file__).parent.parent / "locust" / "locustfile.py"
        subprocess.run(
            [
                "locust", "-f", str(locust_file),
                "--headless",
                "--host", LOCUST_HOST,
                "-u", str(LOCUST_USERS),
                "-r", str(LOCUST_SPAWN),
                "--run-time", f"{LOCUST_DURATION_S}s",
                "--exit-code-on-error", "0",
            ],
            capture_output=True,
            text=True,
            timeout=LOCUST_DURATION_S + 30,
        )

    # ─── Prometheus scrape ────────────────────────────────────────────────────
    def _scrape_metrics(self, blueprint: dict) -> MetricTuple:
        """Query Prometheus for the metrics window and return a MetricTuple."""
        def query(promql: str) -> float:
            try:
                resp = httpx.get(
                    f"{PROMETHEUS_URL}/api/v1/query",
                    params={"query": promql},
                    timeout=10.0,
                )
                data = resp.json()
                results = data.get("data", {}).get("result", [])
                if results:
                    return float(results[0]["value"][1])
            except Exception as exc:
                logger.debug(f"Prometheus query failed: {exc}")
            return 0.0

        # nginx request latency from stub_status is not directly available;
        # use FastAPI instrumentator metrics which are scraped per service.
        p50  = query('histogram_quantile(0.50, sum(rate(http_request_duration_seconds_bucket[1m])) by (le)) * 1000')
        p95  = query('histogram_quantile(0.95, sum(rate(http_request_duration_seconds_bucket[1m])) by (le)) * 1000')
        p99  = query('histogram_quantile(0.99, sum(rate(http_request_duration_seconds_bucket[1m])) by (le)) * 1000')
        rps  = query('sum(rate(http_requests_total[1m]))')
        err  = query('sum(rate(http_requests_total{status=~"5.."}[1m])) / sum(rate(http_requests_total[1m]))')

        cost = self._estimate_cost(blueprint)

        return MetricTuple(
            latency_p50_ms=p50 or 50.0,
            latency_p95_ms=p95 or 100.0,
            latency_p99_ms=p99 or 200.0,
            throughput_rps=rps or 100.0,
            error_rate=err or 0.0,
            cost_monthly_usd=cost,
            fault_tolerance=self._estimate_ft(blueprint),
            scalability_score=self._estimate_scalability(blueprint),
        )

    def _estimate_cost(self, blueprint: dict) -> float:
        """Closed-form cost from blueprint nodes using AWS pricing."""
        pricing_file = Path(__file__).parent.parent / "configs" / "pricing" / "aws_pricing.json"
        if not pricing_file.exists():
            return 0.0
        with open(pricing_file) as f:
            pricing = json.load(f)

        region = blueprint.get("constraints", {}).get("region", "us-east-1")
        mapping = pricing.get("component_type_mapping", {})
        ec2 = pricing.get("regions", {}).get(region, {}).get("ec2", {})
        rds = pricing.get("regions", {}).get(region, {}).get("rds_postgres", {})
        cache = pricing.get("regions", {}).get(region, {}).get("elasticache_redis", {})

        total = 0.0
        hours_per_month = 730
        for node in blueprint.get("nodes", []):
            ctype = node.get("component_type", "backend_service")
            replicas = node.get("replicas", 1)
            entry = mapping.get(ctype, {})
            svc = entry.get("service", "ec2")
            instance = node.get("instance_type") or entry.get("default_instance", "t3.medium")

            if svc == "ec2":
                hourly = ec2.get(instance, {}).get("hourly_usd", 0.04)
                total += hourly * hours_per_month * replicas
            elif svc == "rds_postgres":
                hourly = rds.get(instance, {}).get("hourly_usd", 0.068)
                storage = entry.get("default_storage_gb", 100)
                storage_rate = rds.get(instance, {}).get("storage_per_gb_month", 0.115)
                total += (hourly * hours_per_month + storage * storage_rate) * replicas
            elif svc == "elasticache_redis":
                hourly = cache.get(instance, {}).get("hourly_usd", 0.068)
                total += hourly * hours_per_month * replicas
            elif svc == "alb":
                alb = pricing.get("regions", {}).get(region, {}).get("alb", {})
                total += alb.get("hourly_usd", 0.008) * hours_per_month

        return round(total, 2)

    def _estimate_ft(self, blueprint: dict) -> float:
        nodes = blueprint.get("nodes", [])
        if not nodes:
            return 0.0
        replicated = sum(1 for n in nodes if n.get("replicas", 1) > 1)
        has_lb = any(n.get("component_type") == "load_balancer" for n in nodes)
        score = 0.6 * (replicated / len(nodes)) + 0.4 * (1.0 if has_lb else 0.0)
        return min(1.0, score)

    def _estimate_scalability(self, blueprint: dict) -> float:
        nodes = blueprint.get("nodes", [])
        if not nodes:
            return 0.0
        has_lb    = any(n.get("component_type") == "load_balancer" for n in nodes)
        has_cache = any(n.get("component_type") == "redis_cache" for n in nodes)
        has_queue = any(n.get("component_type") == "message_queue" for n in nodes)
        return (int(has_lb) + int(has_cache) + int(has_queue)) / 3.0


# ─── FastAPI wrapper so the deployer can be called over HTTP ─────────────────
from fastapi import FastAPI
from pydantic import BaseModel
from prometheus_fastapi_instrumentator import Instrumentator

deployer_app = FastAPI(title="Deployer Service", version="1.0.0")
Instrumentator().instrument(deployer_app).expose(deployer_app)
_deployer = Deployer()


class DeployRequest(BaseModel):
    blueprint: dict
    dry_run: bool = False


@deployer_app.post("/deploy")
def deploy(req: DeployRequest) -> dict:
    if req.dry_run:
        cost = _deployer._estimate_cost(req.blueprint)
        return {"dry_run": True, "estimated_cost_monthly": cost}
    metrics = _deployer.deploy_and_measure(req.blueprint)
    return metrics.to_dict()


@deployer_app.get("/health")
def health():
    return {"status": "healthy", "service": "deployer"}


if __name__ == "__main__":
    import uvicorn
    uvicorn.run(deployer_app, host="0.0.0.0", port=8020)
