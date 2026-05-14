"""
Locust load test for ShopFlow E-Commerce.
Simulates realistic user traffic: browse, search, order, pay.
Run: locust -f locustfile.py --host http://nginx --web-host 0.0.0.0
"""
import random
import uuid
from locust import HttpUser, task, between, tag, LoadTestShape


class ShopFlowUser(HttpUser):
    """Simulates a typical e-commerce user session."""
    wait_time = between(0.5, 2)

    def on_start(self):
        self.user_id = str(uuid.uuid4())
        self.product_ids = []

    @task(10)
    @tag("browse")
    def browse_products(self):
        with self.client.get("/products/", name="GET /products/", catch_response=True) as r:
            if r.status_code == 200:
                try:
                    data = r.json()
                    self.product_ids = [p["id"] for p in data[:5]]
                except Exception:
                    pass
            elif r.status_code != 204:
                r.failure(f"status={r.status_code}")

    @task(6)
    @tag("browse")
    def search_products(self):
        queries = ["laptop", "shoes", "coffee", "book", "speaker"]
        q = random.choice(queries)
        self.client.get(f"/products/search/?q={q}", name="GET /products/search")

    @task(3)
    @tag("browse")
    def view_single_product(self):
        if self.product_ids:
            pid = random.choice(self.product_ids)
            self.client.get(f"/products/{pid}", name="GET /products/:id")

    @task(4)
    @tag("order")
    def create_order(self):
        pid = random.choice(self.product_ids) if self.product_ids else str(uuid.uuid4())
        payload = {
            "user_id": self.user_id,
            "items": [
                {"product_id": pid, "quantity": random.randint(1, 3), "unit_price": 49.99}
            ]
        }
        with self.client.post("/orders/", json=payload, name="POST /orders/", catch_response=True) as r:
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
        self.client.post("/payments/process", json=payload, name="POST /payments/process")

    @task(1)
    @tag("notification")
    def send_notification(self):
        self.client.post(
            "/notifications/send",
            json={"user_id": self.user_id, "channel": "email",
                  "subject": "Order update", "body": "Your order is confirmed"},
            name="POST /notifications/send",
        )

    @task(2)
    @tag("health")
    def health_check(self):
        self.client.get("/health", name="GET /health")


class FlashSaleUser(HttpUser):
    """High-speed product browsing + ordering — flash sale simulation."""
    wait_time = between(0.05, 0.3)
    weight = 3

    @task(15)
    def hammer_products(self):
        self.client.get("/products/", name="GET /products/ [flash]")

    @task(8)
    def flash_order(self):
        self.client.post(
            "/orders/",
            json={
                "user_id": str(uuid.uuid4()),
                "items": [{"product_id": str(uuid.uuid4()), "quantity": 1, "unit_price": 199.99}]
            },
            name="POST /orders/ [flash]",
        )


class FlashSaleShape(LoadTestShape):
    """Ramp: 10→50→300→500→50 users over 5 minutes."""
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
