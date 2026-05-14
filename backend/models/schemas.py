"""
Pydantic schemas for API request/response models and database schemas.
"""
from pydantic import BaseModel, Field
from typing import Optional, List, Dict, Any
from enum import Enum
from datetime import datetime
import uuid


# ─── Enums ───────────────────────────────────────────────────────────────────

class ComponentType(str, Enum):
    API_GATEWAY = "api_gateway"
    LOAD_BALANCER = "load_balancer"
    BACKEND_SERVICE = "backend_service"
    SERVICE_REPLICA = "service_replica"
    POSTGRESQL = "postgresql"
    REDIS_CACHE = "redis_cache"
    MESSAGE_QUEUE = "message_queue"
    WORKER_SERVICE = "worker_service"
    CDN = "cdn"


class EdgeType(str, Enum):
    HTTP = "http"
    GRPC = "grpc"
    TCP = "tcp"
    ASYNC_QUEUE = "async_queue"
    REPLICATION = "replication"
    CACHE_READ = "cache_read"
    CACHE_WRITE = "cache_write"


class ActionType(str, Enum):
    ADD_CACHE = "add_cache"
    REMOVE_CACHE = "remove_cache"
    REPLICATE_DB = "replicate_db"
    SPLIT_SERVICE = "split_service"
    MERGE_SERVICES = "merge_services"
    ADD_QUEUE = "add_queue"
    INCREASE_REPLICAS = "increase_replicas"
    REDUCE_REPLICAS = "reduce_replicas"
    ADD_LOAD_BALANCER = "add_load_balancer"
    REMOVE_COMPONENT = "remove_component"


class DeploymentStatus(str, Enum):
    PENDING = "pending"
    DEPLOYING = "deploying"
    RUNNING = "running"
    CANARY = "canary"
    ROLLING_BACK = "rolling_back"
    ROLLED_BACK = "rolled_back"
    COMPLETED = "completed"
    FAILED = "failed"


# ─── Node / Edge Models ─────────────────────────────────────────────────────

class NodeMetadata(BaseModel):
    latency_ms: float = Field(default=10.0, description="Average processing latency in ms")
    cpu_cost: float = Field(default=1.0, description="CPU cost units")
    memory_cost_mb: float = Field(default=512.0, description="Memory cost in MB")
    reliability: float = Field(default=0.999, description="Reliability score 0-1")
    throughput_rps: float = Field(default=1000.0, description="Throughput in requests/sec")
    replicas: int = Field(default=1, description="Number of replicas")


class ArchNode(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4())[:8])
    label: str
    component_type: ComponentType
    metadata: NodeMetadata = Field(default_factory=NodeMetadata)
    position: Optional[Dict[str, float]] = None  # For UI positioning


class ArchEdge(BaseModel):
    source: str
    target: str
    edge_type: EdgeType = EdgeType.HTTP
    bandwidth_mbps: float = 1000.0
    latency_ms: float = 1.0


# ─── Constraints ─────────────────────────────────────────────────────────────

class InfraConstraints(BaseModel):
    expected_users: int = Field(default=10000, description="Expected concurrent users")
    expected_rps: float = Field(default=5000, description="Expected requests per second")
    max_latency_ms: float = Field(default=200, description="Maximum acceptable latency in ms")
    budget_monthly_usd: float = Field(default=5000, description="Monthly budget in USD")
    min_reliability: float = Field(default=0.999, description="Minimum reliability score")
    scalability_factor: float = Field(default=2.0, description="Expected growth multiplier")
    region: str = Field(default="us-east-1", description="Deployment region")
    compliance: List[str] = Field(default_factory=list, description="Compliance requirements")


# ─── Architecture Graph ──────────────────────────────────────────────────────

class ArchitectureGraph(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    name: str = Field(default="Architecture")
    nodes: List[ArchNode] = Field(default_factory=list)
    edges: List[ArchEdge] = Field(default_factory=list)
    constraints: Optional[InfraConstraints] = None
    created_at: datetime = Field(default_factory=datetime.utcnow)
    metadata: Dict[str, Any] = Field(default_factory=dict)


# ─── Simulator Results ───────────────────────────────────────────────────────

class SimulationResult(BaseModel):
    architecture_id: str
    avg_latency_ms: float
    p99_latency_ms: float
    throughput_rps: float
    reliability: float
    fault_tolerance_score: float
    scalability_score: float
    total_cost_monthly: float
    bottlenecks: List[str] = Field(default_factory=list)
    details: Dict[str, Any] = Field(default_factory=dict)


# ─── RL Models ────────────────────────────────────────────────────────────────

class RLAction(BaseModel):
    action_type: ActionType
    target_node_id: Optional[str] = None
    parameters: Dict[str, Any] = Field(default_factory=dict)


class RLState(BaseModel):
    graph_embedding: List[float] = Field(default_factory=list)
    constraints: Optional[InfraConstraints] = None
    current_metrics: Optional[SimulationResult] = None
    step: int = 0


class RLTrainingStep(BaseModel):
    episode: int
    step: int
    action: RLAction
    reward: float
    state_metrics: Dict[str, float] = Field(default_factory=dict)
    explanation: str = ""


class RLTrainingSession(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    constraints: InfraConstraints
    episodes_completed: int = 0
    best_reward: float = float("-inf")
    best_architecture_id: Optional[str] = None
    history: List[RLTrainingStep] = Field(default_factory=list)
    status: str = "idle"  # idle, training, completed, failed
    created_at: datetime = Field(default_factory=datetime.utcnow)


# ─── Explainability ──────────────────────────────────────────────────────────

class ExplanationEntry(BaseModel):
    action: ActionType
    reason: str
    evidence: Dict[str, Any] = Field(default_factory=dict)
    confidence: float = 0.0


# ─── Deployment ───────────────────────────────────────────────────────────────

class DeploymentRequest(BaseModel):
    architecture_id: str
    strategy: str = "canary"  # canary, rolling, blue-green
    canary_percentage: int = 5


class DeploymentState(BaseModel):
    id: str = Field(default_factory=lambda: str(uuid.uuid4()))
    architecture_id: str
    status: DeploymentStatus = DeploymentStatus.PENDING
    current_percentage: int = 0
    metrics: Dict[str, Any] = Field(default_factory=dict)
    started_at: Optional[datetime] = None
    completed_at: Optional[datetime] = None


# ─── Calibration ──────────────────────────────────────────────────────────────

class CalibrationResult(BaseModel):
    parameter: str
    simulated_value: float
    real_value: float
    mismatch_pct: float
    updated_value: float
    timestamp: datetime = Field(default_factory=datetime.utcnow)


# ─── API Responses ────────────────────────────────────────────────────────────

class GenerateRequest(BaseModel):
    constraints: InfraConstraints
    num_candidates: int = Field(default=3, ge=1, le=10)


class GenerateResponse(BaseModel):
    architectures: List[ArchitectureGraph]
    generation_time_ms: float


class OptimizeRequest(BaseModel):
    architecture_id: str
    constraints: InfraConstraints
    max_iterations: int = Field(default=50, ge=1, le=500)


class OptimizeResponse(BaseModel):
    original_architecture: ArchitectureGraph
    optimized_architecture: ArchitectureGraph
    training_history: List[RLTrainingStep]
    improvements: Dict[str, float]
    explanations: List[ExplanationEntry]
