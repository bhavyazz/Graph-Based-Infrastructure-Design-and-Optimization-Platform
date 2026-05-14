"""
Infrastructure component definitions and heuristics.
Defines what components can exist and their baseline characteristics.
"""
from backend.models.schemas import ComponentType, NodeMetadata


# Baseline metadata for each component type
COMPONENT_DEFAULTS = {
    ComponentType.API_GATEWAY: NodeMetadata(
        latency_ms=2.0,
        cpu_cost=0.5,
        memory_cost_mb=256,
        reliability=0.9999,
        throughput_rps=10000,
        replicas=1,
    ),
    ComponentType.LOAD_BALANCER: NodeMetadata(
        latency_ms=1.0,
        cpu_cost=0.25,
        memory_cost_mb=128,
        reliability=0.99999,
        throughput_rps=50000,
        replicas=1,
    ),
    ComponentType.BACKEND_SERVICE: NodeMetadata(
        latency_ms=15.0,
        cpu_cost=2.0,
        memory_cost_mb=1024,
        reliability=0.999,
        throughput_rps=2000,
        replicas=1,
    ),
    ComponentType.SERVICE_REPLICA: NodeMetadata(
        latency_ms=15.0,
        cpu_cost=2.0,
        memory_cost_mb=1024,
        reliability=0.999,
        throughput_rps=2000,
        replicas=1,
    ),
    ComponentType.POSTGRESQL: NodeMetadata(
        latency_ms=80.0,
        cpu_cost=4.0,
        memory_cost_mb=4096,
        reliability=0.9999,
        throughput_rps=500,
        replicas=1,
    ),
    ComponentType.REDIS_CACHE: NodeMetadata(
        latency_ms=3.0,
        cpu_cost=1.0,
        memory_cost_mb=2048,
        reliability=0.9999,
        throughput_rps=20000,
        replicas=1,
    ),
    ComponentType.MESSAGE_QUEUE: NodeMetadata(
        latency_ms=5.0,
        cpu_cost=1.5,
        memory_cost_mb=1024,
        reliability=0.9999,
        throughput_rps=10000,
        replicas=1,
    ),
    ComponentType.WORKER_SERVICE: NodeMetadata(
        latency_ms=50.0,
        cpu_cost=2.0,
        memory_cost_mb=1024,
        reliability=0.999,
        throughput_rps=500,
        replicas=1,
    ),
    ComponentType.CDN: NodeMetadata(
        latency_ms=5.0,
        cpu_cost=0.1,
        memory_cost_mb=64,
        reliability=0.99999,
        throughput_rps=100000,
        replicas=1,
    ),
}

# Cost per unit per month (USD)
COST_PER_UNIT = {
    "cpu": 50.0,       # per vCPU
    "memory_gb": 10.0,  # per GB
    "storage_gb": 0.10,  # per GB
    "network_gb": 0.05,  # per GB transfer
}

# Valid connection rules: source_type -> [allowed_target_types]
CONNECTION_RULES = {
    ComponentType.CDN: [ComponentType.API_GATEWAY, ComponentType.LOAD_BALANCER],
    ComponentType.API_GATEWAY: [ComponentType.LOAD_BALANCER, ComponentType.BACKEND_SERVICE],
    ComponentType.LOAD_BALANCER: [ComponentType.BACKEND_SERVICE, ComponentType.SERVICE_REPLICA],
    ComponentType.BACKEND_SERVICE: [
        ComponentType.POSTGRESQL,
        ComponentType.REDIS_CACHE,
        ComponentType.MESSAGE_QUEUE,
        ComponentType.BACKEND_SERVICE,
    ],
    ComponentType.SERVICE_REPLICA: [
        ComponentType.POSTGRESQL,
        ComponentType.REDIS_CACHE,
        ComponentType.MESSAGE_QUEUE,
    ],
    ComponentType.MESSAGE_QUEUE: [ComponentType.WORKER_SERVICE],
    ComponentType.WORKER_SERVICE: [
        ComponentType.POSTGRESQL,
        ComponentType.REDIS_CACHE,
    ],
    ComponentType.POSTGRESQL: [],
    ComponentType.REDIS_CACHE: [],
}


def get_monthly_cost(metadata: NodeMetadata) -> float:
    """Calculate monthly infrastructure cost for a component."""
    cpu_cost = metadata.cpu_cost * metadata.replicas * COST_PER_UNIT["cpu"]
    mem_cost = (metadata.memory_cost_mb / 1024) * metadata.replicas * COST_PER_UNIT["memory_gb"]
    return cpu_cost + mem_cost
