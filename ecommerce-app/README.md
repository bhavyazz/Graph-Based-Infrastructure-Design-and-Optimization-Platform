# ShopFlow — E-Commerce Application

A real e-commerce platform used as the **workload** for the Graph-Based Infrastructure Optimization Platform.

## Architecture (RL-Optimized)

This deployment uses the **Standard Architecture** produced by the RL optimization agent:

```
                    ┌─────────────┐
                    │   Client    │
                    └──────┬──────┘
                           │
                    ┌──────▼──────┐
                    │    NGINX    │ ← Load Balancer (port 3100)
                    │  (reverse   │
                    │   proxy)    │
                    └──┬──┬──┬───┘
                       │  │  │
          ┌────────────┘  │  └────────────┐
          │               │               │
    ┌─────▼─────┐   ┌────▼─────┐   ┌─────▼─────┐
    │  Product   │   │  Order   │   │  Payment  │
    │  Service   │   │  Service │   │  Service  │
    │ (2 replicas)│   │          │   │           │
    └─────┬──────┘   └────┬─────┘   └─────┬─────┘
          │               │               │
          └───────┬───────┴───────┬───────┘
                  │               │
           ┌──────▼──────┐ ┌─────▼──────┐
           │  PostgreSQL │ │   Redis    │
           │   (DB)      │ │  (Cache)   │
           └─────────────┘ └────────────┘
```

## Services & Ports

| Service | Port | Description |
|---------|------|-------------|
| ShopFlow Frontend | 3100 | E-commerce website |
| Locust | 8089 | Load testing UI |
| Prometheus | 9091 | Metrics collection |
| Grafana | 3101 | Metrics dashboard |
| PostgreSQL | 5433 | Database |
| Redis | 6380 | Cache |

## Quick Start

```bash
cd ecommerce-app
docker compose up --build -d
```

Then:
- **Shop**: http://localhost:3100
- **Locust**: http://localhost:8089
- **Prometheus**: http://localhost:9091
- **Grafana**: http://localhost:3101 (admin/admin)

## Load Testing

1. Open Locust at http://localhost:8089
2. Set number of users (e.g., 50 for steady state, 500 for flash sale)
3. Set spawn rate (e.g., 10)
4. Start the test
5. Monitor in Prometheus/Grafana

Or run headless:
```bash
docker compose exec locust locust -f /mnt/locust/locustfile.py \
  --host http://nginx --headless -u 100 -r 10 --run-time 120s
```

## API Endpoints

| Method | Endpoint | Description |
|--------|----------|-------------|
| GET | /products/ | List all products |
| GET | /products/{id} | Get single product |
| GET | /products/search/?q= | Search products |
| POST | /orders/ | Create order |
| POST | /payments/process | Process payment |
| POST | /notifications/send | Send notification |
| GET | /health | Health check |
