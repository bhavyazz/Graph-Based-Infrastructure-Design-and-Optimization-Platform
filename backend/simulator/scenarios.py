"""
Traffic and failure scenario definitions for the simulator.
"""
from dataclasses import dataclass, field
from typing import List, Optional
from enum import Enum


class ScenarioType(str, Enum):
    NORMAL = "normal"
    TRAFFIC_SPIKE = "traffic_spike"
    NODE_FAILURE = "node_failure"
    DB_FAILURE = "db_failure"
    CACHE_FAILURE = "cache_failure"
    NETWORK_PARTITION = "network_partition"
    CASCADING_FAILURE = "cascading_failure"
    GRADUAL_LOAD = "gradual_load"


@dataclass
class Scenario:
    """Defines a simulation scenario with specific conditions."""
    name: str
    scenario_type: ScenarioType
    duration_s: float = 60.0
    description: str = ""

    # Traffic parameters
    rps_multiplier: float = 1.0
    rps_ramp_up_s: float = 0.0

    # Failure parameters
    failed_node_ids: List[str] = field(default_factory=list)
    failure_start_s: float = 10.0
    failure_duration_s: float = 30.0

    # Cache parameters
    cache_hit_ratio_override: Optional[float] = None

    # Network parameters
    extra_latency_ms: float = 0.0
    packet_loss_pct: float = 0.0


# Pre-defined scenarios
SCENARIOS = {
    "normal": Scenario(
        name="Normal Operation",
        scenario_type=ScenarioType.NORMAL,
        duration_s=60,
        description="Steady-state traffic under normal conditions",
    ),
    "traffic_spike": Scenario(
        name="Traffic Spike (3x)",
        scenario_type=ScenarioType.TRAFFIC_SPIKE,
        duration_s=120,
        rps_multiplier=3.0,
        rps_ramp_up_s=5.0,
        description="Sudden 3x traffic increase simulating viral event",
    ),
    "traffic_spike_5x": Scenario(
        name="Traffic Spike (5x)",
        scenario_type=ScenarioType.TRAFFIC_SPIKE,
        duration_s=120,
        rps_multiplier=5.0,
        rps_ramp_up_s=10.0,
        description="Extreme 5x traffic increase simulating flash sale",
    ),
    "db_failure": Scenario(
        name="Database Primary Failure",
        scenario_type=ScenarioType.DB_FAILURE,
        duration_s=120,
        failure_start_s=20.0,
        failure_duration_s=60.0,
        description="Primary database goes down, testing failover",
    ),
    "cache_miss_storm": Scenario(
        name="Cache Miss Storm",
        scenario_type=ScenarioType.CACHE_FAILURE,
        duration_s=90,
        cache_hit_ratio_override=0.1,
        description="Cache invalidation causing mass cache misses",
    ),
    "network_degradation": Scenario(
        name="Network Degradation",
        scenario_type=ScenarioType.NETWORK_PARTITION,
        duration_s=90,
        extra_latency_ms=50.0,
        packet_loss_pct=5.0,
        description="Network quality degradation with increased latency and packet loss",
    ),
    "gradual_load": Scenario(
        name="Gradual Load Increase",
        scenario_type=ScenarioType.GRADUAL_LOAD,
        duration_s=300,
        rps_multiplier=4.0,
        rps_ramp_up_s=250.0,
        description="Slowly increasing load to find breaking point",
    ),
    "cascading_failure": Scenario(
        name="Cascading Failure",
        scenario_type=ScenarioType.CASCADING_FAILURE,
        duration_s=180,
        rps_multiplier=2.0,
        description="Combined load + failure causing cascade effects",
    ),
}
