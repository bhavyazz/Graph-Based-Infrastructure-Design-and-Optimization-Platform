"""
Global configuration for the Infrastructure Optimization Platform.
"""
import os
from pathlib import Path

# Base paths
BASE_DIR = Path(__file__).resolve().parent
PROJECT_ROOT = BASE_DIR.parent
DATA_DIR = BASE_DIR / "data"
MODELS_DIR = BASE_DIR / "trained_models"

# Ensure directories exist
DATA_DIR.mkdir(exist_ok=True)
MODELS_DIR.mkdir(exist_ok=True)

# Database
DATABASE_URL = os.getenv("DATABASE_URL", "postgresql://platform:platform@localhost:5432/infra_platform")

# Redis
REDIS_URL = os.getenv("REDIS_URL", "redis://localhost:6379/0")

# API
API_HOST = os.getenv("API_HOST", "0.0.0.0")
API_PORT = int(os.getenv("API_PORT", "8000"))
CORS_ORIGINS = os.getenv("CORS_ORIGINS", "http://localhost:3000,http://localhost:5173").split(",")

# Simulator defaults
SIMULATOR_CONFIG = {
    "service_call_latency": (5, 20),        # ms
    "db_query_latency": (50, 150),           # ms
    "redis_access_latency": (1, 10),         # ms
    "network_hop_latency": (1, 10),          # ms
    "cache_hit_ratio": 0.85,
    "default_reliability": 0.999,
    "default_throughput": 1000,              # req/s
    "failure_probability": 0.001,
    "queue_delay": (5, 50),                  # ms
    "replication_factor": 1,
}

# RL Configuration
RL_CONFIG = {
    "learning_rate": 3e-4,
    "gamma": 0.99,
    "n_steps": 2048,
    "batch_size": 64,
    "n_epochs": 10,
    "max_episodes": 1000,
    "max_steps_per_episode": 50,
    "exploration_fraction": 0.3,
}

# GNN Configuration
GNN_CONFIG = {
    "hidden_channels": 64,
    "num_layers": 3,
    "embedding_dim": 128,
    "dropout": 0.1,
    "model_type": "GAT",  # GCN, GraphSAGE, GAT
}

# Monitoring
PROMETHEUS_URL = os.getenv("PROMETHEUS_URL", "http://localhost:9090")
GRAFANA_URL = os.getenv("GRAFANA_URL", "http://localhost:3001")

# Deployment
DEPLOYMENT_CONFIG = {
    "canary_percentage": 5,
    "rollback_threshold": {
        "error_rate": 0.05,
        "latency_p99": 500,     # ms
    },
    "staged_percentages": [5, 25, 50, 100],
}

# Logging
LOG_LEVEL = os.getenv("LOG_LEVEL", "INFO")
