"""
Constraint DSL — Pydantic schema that validates configs/example.yaml.
"""
from __future__ import annotations

from typing import Literal, Optional
from pydantic import BaseModel, Field, model_validator
import yaml
from pathlib import Path


class TrafficProfile(BaseModel):
    profile: Literal["steady_state", "flash_sale", "failure_storm", "budget_squeeze"] = "steady_state"
    expected_users: int = Field(ge=1, default=10_000)
    expected_rps: float = Field(ge=1, default=5_000)
    peak_rps_multiplier: float = Field(ge=1.0, default=1.0)
    ramp_up_seconds: int = Field(ge=0, default=30)


class NFR(BaseModel):
    latency_target_p99_ms: float = Field(gt=0, default=200)
    budget_monthly_usd: float = Field(gt=0, default=5_000)
    min_reliability: float = Field(ge=0.0, le=1.0, default=0.999)
    scalability_goal: float = Field(ge=1.0, default=2.0)
    region: str = "us-east-1"


class ObjectiveWeights(BaseModel):
    latency: float = Field(ge=0, default=0.30)
    throughput: float = Field(ge=0, default=0.25)
    cost: float = Field(ge=0, default=0.20)
    fault_tolerance: float = Field(ge=0, default=0.15)
    scalability: float = Field(ge=0, default=0.10)

    @model_validator(mode="after")
    def weights_sum_to_one(self) -> ObjectiveWeights:
        total = self.latency + self.throughput + self.cost + self.fault_tolerance + self.scalability
        if abs(total - 1.0) > 0.01:
            raise ValueError(f"objective_weights must sum to 1.0, got {total:.3f}")
        return self


class RLConfig(BaseModel):
    max_episodes: int = Field(ge=1, default=200)
    max_steps_per_episode: int = Field(ge=1, default=50)
    real_backend_every_n_steps: int = Field(ge=1, default=10)
    seed: int = 42


class CounterfactualScenario(BaseModel):
    name: str
    rps_multiplier: float = 1.0
    node_failure_probability: float = 0.0
    num_nodes_to_kill: int = 0
    kill_component_type: Optional[str] = None
    kill_replica: bool = False
    budget_multiplier: float = 1.0


class DesignDSL(BaseModel):
    version: str = "1"
    name: str
    description: str = ""
    service_count: int = Field(ge=1, le=20, default=5)
    workload_type: str = "generic"
    communication_intensity: Literal["low", "medium", "high"] = "medium"
    traffic: TrafficProfile = Field(default_factory=TrafficProfile)
    nfr: NFR = Field(default_factory=NFR)
    compliance: list[str] = Field(default_factory=list)
    objective_weights: ObjectiveWeights = Field(default_factory=ObjectiveWeights)
    rl: RLConfig = Field(default_factory=RLConfig)
    counterfactuals: list[CounterfactualScenario] = Field(default_factory=list)

    @classmethod
    def from_yaml(cls, path: str | Path) -> DesignDSL:
        with open(path) as f:
            data = yaml.safe_load(f)
        return cls.model_validate(data)

    def to_infra_constraints(self):
        from backend.models.schemas import InfraConstraints
        return InfraConstraints(
            expected_users=self.traffic.expected_users,
            expected_rps=self.traffic.expected_rps,
            max_latency_ms=self.nfr.latency_target_p99_ms,
            budget_monthly_usd=self.nfr.budget_monthly_usd,
            min_reliability=self.nfr.min_reliability,
            scalability_factor=self.nfr.scalability_goal,
            region=self.nfr.region,
            compliance=self.compliance,
        )
