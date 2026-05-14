"""
Locust load test scenarios for the e-commerce microservice stack.

Scenarios:
  steady_state     — normal baseline traffic
  flash_sale_spike — 10x RPS spike over 60 seconds
  failure_storm    — concurrent failures + high load
  budget_squeeze   — low-replica stress test
"""
import random
import uuid
import json
from locust import HttpUser, task, between, events, tag, LoadTestShape


PRODUCT_IDS = [
    "00000000-0000-0000-0000-000000000001",
    "00000000-0000-0000-0000-000000000002",
    "00000000-0000-0000-0000-000000000003",
]


# ─── Steady State ─────────────────────────────────────────────────────────────
class SteadyStateUser(HttpUser):
    """Simulates normal browsing + checkout behaviour."""
    wait_time = between(1, 3)
    weight = 3

    def on_start(self):
        self.user_id = str(uuid.uuid4())

    @task(10)
    @tag("browse")
    def browse_products(self):
        with self.client.get("/products/", name="/products/ list", catch_response=True) as r:
            if r.status_code not in (200, 204):
                r.failure(f"status={r.status_code}")

    @task(8)
    @tag("browse")
    def view_product(self):
        self.client.get("/products/search/?q=laptop", name="/products/search")

    @task(4)
    @tag("cart")
    def create_order(self):
        payload = {
            "user_id": self.user_id,
            "items": [
                {"product_id": str(uuid.uuid4()), "quantity": random.randint(1, 3), "unit_price": 49.99}
            ]
        }
        with self.client.post("/orders/", json=payload, name="/orders/ create", catch_response=True) as r:
            if r.status_code in (200, 201):
                r.success()
            else:
                r.failure(f"status={r.status_code}")

    @task(2)
    @tag("payment")
    def process_payment(self):
        payload = {
            "order_id": str(uuid.uuid4()),
            "amount": round(random.uniform(10, 500), 2),
            "provider": "stripe",
        }
        self.client.post("/payments/process", json=payload, name="/payments/process")

    @task(1)
    @tag("notification")
    def send_notification(self):
        self.client.post(
            "/notifications/send",
            json={"user_id": self.user_id, "channel": "email", "subject": "Order update", "body": "Your order is on the way"},
            name="/notifications/send",
        )

    @task(3)
    @tag("auth")
    def health(self):
        self.client.get("/health", name="/health")


# ─── Flash Sale Spike ─────────────────────────────────────────────────────────
class FlashSaleUser(HttpUser):
    """Heavy concurrent product page hits — simulates flash sale."""
    wait_time = between(0.05, 0.2)
    weight = 5

    @task(20)
    def hammer_products(self):
        self.client.get("/products/", name="/products/ [flash]")

    @task(10)
    def hammer_orders(self):
        self.client.post(
            "/orders/",
            json={
                "user_id": str(uuid.uuid4()),
                "items": [{"product_id": str(uuid.uuid4()), "quantity": 1, "unit_price": 199.99}]
            },
            name="/orders/ [flash]",
        )

    @task(5)
    def hammer_payments(self):
        self.client.post(
            "/payments/process",
            json={"order_id": str(uuid.uuid4()), "amount": 199.99},
            name="/payments/process [flash]",
        )


# ─── API (AI Brain) user ──────────────────────────────────────────────────────
class BrainAPIUser(HttpUser):
    """Exercises the AI brain architecture endpoints."""
    wait_time = between(2, 5)
    weight = 1

    @task(5)
    def generate_architecture(self):
        self.client.post(
            "/api/architectures/generate",
            json={
                "constraints": {
                    "expected_users": random.randint(1000, 50000),
                    "expected_rps": random.randint(500, 20000),
                    "max_latency_ms": random.choice([100, 200, 500]),
                    "budget_monthly_usd": random.choice([2000, 5000, 10000]),
                    "min_reliability": 0.999,
                    "scalability_factor": 2.0,
                    "region": "us-east-1",
                    "compliance": [],
                },
                "num_candidates": 2,
            },
            name="/api/architectures/generate",
        )

    @task(3)
    def list_architectures(self):
        self.client.get("/api/architectures/", name="/api/architectures/")

    @task(1)
    def health(self):
        self.client.get("/health", name="/health")


# ─── Load shape: flash sale spike ─────────────────────────────────────────────
class FlashSaleShape(LoadTestShape):
    """
    Ramp from 10 to 500 users over 60s, hold for 120s, ramp down over 60s.
    Use with: locust -f locustfile.py --headless -u 500 -r 10 --run-time 300s
    """
    stages = [
        {"duration": 60,  "users": 50,  "spawn_rate": 5},
        {"duration": 120, "users": 300, "spawn_rate": 50},
        {"duration": 180, "users": 500, "spawn_rate": 100},
        {"duration": 240, "users": 300, "spawn_rate": 50},
        {"duration": 300, "users": 50,  "spawn_rate": 50},
    ]

    def tick(self):
        run_time = self.get_run_time()
        for stage in self.stages:
            if run_time < stage["duration"]:
                return stage["users"], stage["spawn_rate"]
        return None
