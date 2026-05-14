# Intelligent Graph-Based Infrastructure Design and Optimization Platform

### Using Generative GNNs and Multi-Objective Reinforcement Learning

---

## Overview

This platform automatically generates, evaluates, optimizes, and continuously improves distributed system architectures for applications such as e-commerce platforms. It combines:

- **Graph Neural Networks (GNNs)** for topology-aware architecture encoding
- **Multi-Objective Reinforcement Learning** for iterative architecture optimization
- **Distributed Systems Simulation** for performance estimation
- **Real-world Calibration** via monitoring feedback loops
- **Canary Deployment** with automatic rollback for safe staged rollouts

---

## Architecture

```
┌─────────────┐     ┌──────────────┐     ┌─────────────────┐
│  Constraints │────▶│   Graph      │────▶│  GNN Encoder    │
│  (User Input)│     │  Generator   │     │ (GCN/GAT/SAGE)  │
└─────────────┘     └──────────────┘     └────────┬────────┘
                                                   │
                    ┌──────────────┐               ▼
                    │  Simulator   │◀────── ┌─────────────┐
                    │  Engine      │───────▶│  RL Agent    │
                    └──────┬───────┘        │  (PPO/ε-G)  │
                           │               └──────┬──────┘
                    ┌──────▼───────┐               │
                    │  Calibration │        ┌──────▼──────┐
                    │  Loop        │◀───────│  Optimized  │
                    └──────┬───────┘        │  Arch Graph │
                           │               └──────┬──────┘
                    ┌──────▼───────┐               │
                    │  Prometheus  │        ┌──────▼──────┐
                    │  + Grafana   │◀───────│   Canary    │
                    └──────────────┘        │  Deployment │
                                           └─────────────┘
```

---

## Tech Stack

| Component            | Technology                          |
|----------------------|-------------------------------------|
| Frontend             | React + Plain CSS + ReactFlow       |
| Backend API          | FastAPI (Python)                    |
| Database             | PostgreSQL                          |
| Cache                | Redis                               |
| Graph Processing     | NetworkX                            |
| GNN                  | PyTorch Geometric                   |
| Reinforcement Learning| Stable-Baselines3                  |
| Containerization     | Docker + Docker Compose             |
| Traffic Simulation   | Locust                              |
| Reverse Proxy / LB   | NGINX                              |
| Monitoring           | Prometheus + Grafana                |
| Metrics Exporter     | nginx-prometheus-exporter           |

---

## Project Structure

```
├── backend/
│   ├── main.py                 # FastAPI entry point
│   ├── config.py               # Global configuration
│   ├── api/                    # REST API routes
│   │   ├── architectures.py    # Architecture CRUD + simulation
│   │   ├── training.py         # RL training endpoints
│   │   ├── simulator.py        # Simulator endpoints
│   │   └── deployment.py       # Deployment + monitoring
│   ├── graph_generator/        # Phase 1: Architecture generation
│   │   ├── generator.py        # Graph generation engine
│   │   ├── components.py       # Component definitions
│   │   └── constraints.py      # Constraint analysis
│   ├── simulator/              # Phase 2: Performance simulator
│   │   ├── engine.py           # Simulation engine
│   │   ├── params.py           # Configurable parameters
│   │   └── scenarios.py        # Traffic/failure scenarios
│   ├── gnn/                    # Phase 3: Graph Neural Networks
│   │   ├── encoder.py          # High-level encoder API
│   │   ├── models.py           # GCN, GraphSAGE, GAT models
│   │   └── utils.py            # Graph-to-tensor conversion
│   ├── rl/                     # Phase 4: Reinforcement Learning
│   │   ├── environment.py      # Gymnasium RL environment
│   │   ├── agent.py            # PPO + built-in agents
│   │   ├── rewards.py          # Multi-objective reward function
│   │   └── actions.py          # Action space definition
│   ├── deployment/             # Phase 6 & 10: Deployment
│   │   └── deployer.py         # Canary deployment manager
│   ├── monitoring/             # Phase 8 & 9: Monitoring
│   │   └── collector.py        # Metrics + calibration
│   ├── explainability/         # Explainability layer
│   │   └── explainer.py        # Decision explanation engine
│   └── models/
│       └── schemas.py          # Pydantic data models
├── frontend/
│   └── src/
│       ├── App.jsx             # Main application
│       ├── api.js              # Backend API client
│       └── components/         # React components
│           ├── Dashboard.jsx
│           ├── ConstraintPanel.jsx
│           ├── GraphViewer.jsx
│           ├── RLMetrics.jsx
│           ├── SimulatorPanel.jsx
│           ├── ArchitectureComparison.jsx
│           ├── ExplainabilityPanel.jsx
│           ├── DeploymentStatus.jsx
│           └── Sidebar.jsx
├── docker/
│   └── Dockerfile.backend
├── locust/
│   └── locustfile.py           # Traffic simulation scripts
├── nginx/
│   └── nginx.conf              # Reverse proxy config
├── prometheus/
│   └── prometheus.yml          # Monitoring config
├── grafana/
│   ├── dashboards/
│   └── provisioning/
├── docker-compose.yml          # Full stack orchestration
└── README.md
```

---

## Quick Start

### Prerequisites

- Python 3.10+
- Node.js 18+
- Docker & Docker Compose (for full deployment)

### 1. Backend (Development)

```bash
# Install Python dependencies
cd backend
pip install -r requirements.txt

# Start the API server
python -m uvicorn backend.main:app --host 0.0.0.0 --port 8000 --reload
```

The API docs are available at: http://localhost:8000/docs

### 2. Frontend (Development)

```bash
cd frontend
npm install
npm run dev
```

The dashboard opens at: http://localhost:5173

### 3. Full Stack (Docker)

```bash
# Build and start all services
docker-compose up --build

# Access points:
# - NGINX (load balanced): http://localhost
# - Backend API: http://localhost:8001, http://localhost:8002
# - Frontend Dev: http://localhost:5173
# - Prometheus: http://localhost:9090
# - Grafana: http://localhost:3001 (admin/admin)
# - Locust: http://localhost:8089
```

---

## System Phases

### Phase 1 — Graph Generator
Generates valid distributed system architecture graphs from user constraints using rule-based heuristics with controlled randomness. Components include API Gateways, Load Balancers, Services, PostgreSQL, Redis, Message Queues, Workers, and CDN.

### Phase 2 — Simulator
Estimates latency, throughput, reliability, fault tolerance, scalability, and cost. Supports traffic spikes, node failures, cache misses, and cascading failure scenarios with configurable parameters.

### Phase 3 — GNN Encoder
Uses PyTorch Geometric to learn graph-level embeddings via message passing. Supports GCN, GraphSAGE, and GAT architectures. Falls back to hand-crafted features when PyTorch is unavailable.

### Phase 4 — RL Optimizer
Multi-objective reinforcement learning agent that iteratively modifies architectures. Action space includes: add/remove cache, replicate DB, split/merge services, add queue, adjust replicas, add load balancer. Reward function balances latency, cost, reliability, and scalability.

### Phase 5 — Architecture Evolution UI
React dashboard with ReactFlow graph visualization showing architecture evolution step-by-step across RL iterations.

### Phase 6 — Real Deployment
Docker Compose deploys NGINX → FastAPI (2 replicas) → Redis → PostgreSQL with load balancing and access logging.

### Phase 7 — Locust Traffic Simulation
Simulates e-commerce users: homepage visits, product search, cart management, checkout flows, with spike and sustained traffic patterns.

### Phase 8 — Monitoring Pipeline
Prometheus scrapes NGINX metrics via exporter, backend health checks. Grafana dashboards visualize request rates, latency, and connections.

### Phase 9 — Simulator Calibration Loop
Compares simulator predictions vs real-world metrics, detects mismatches, and updates simulator parameters using exponential moving average. This creates a self-improving feedback loop.

### Phase 10 — Safe Deployment
Canary deployment with staged rollout (5% → 25% → 50% → 100%), health checks at each stage, and automatic rollback when thresholds are exceeded.

### Explainability Layer
Every architectural decision includes human-readable explanations: "Redis added because DB bottleneck detected", "Replication added due to reliability constraints", etc.

---

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| POST | `/api/architectures/generate` | Generate architecture candidates |
| GET | `/api/architectures/` | List all architectures |
| GET | `/api/architectures/{id}` | Get specific architecture |
| POST | `/api/architectures/{id}/simulate` | Run simulation |
| POST | `/api/architectures/{id}/simulate-all` | Run all scenarios |
| GET | `/api/architectures/{id}/embedding` | Get GNN embedding |
| POST | `/api/architectures/compare` | Compare architectures |
| POST | `/api/training/optimize` | Start RL optimization |
| GET | `/api/training/sessions` | List training sessions |
| GET | `/api/training/sessions/{id}` | Get session details |
| GET | `/api/training/sessions/{id}/history` | Get training history |
| GET | `/api/training/sessions/{id}/explanations` | Get explanations |
| GET | `/api/simulator/scenarios` | List scenarios |
| GET | `/api/simulator/parameters` | Get simulator params |
| POST | `/api/simulator/run/{id}` | Run specific simulation |
| POST | `/api/deployment/create` | Create deployment |
| POST | `/api/deployment/{id}/simulate-canary` | Simulate canary |
| GET | `/api/monitoring/metrics` | Get current metrics |
| POST | `/api/monitoring/calibrate` | Run calibration |

---

## Research Goals

This project demonstrates:
- Graph-based architecture representation using NetworkX
- GNN embeddings for topology-aware feature extraction
- RL optimization with multi-objective reward shaping
- Simulator-based offline policy learning
- Real-world calibration via monitoring feedback
- Distributed systems concepts (load balancing, replication, caching)
- Infrastructure cost optimization
- Self-improving architecture generation through calibration loops

---

## License

This project is developed for academic and research purposes.
