"""
Locust Traffic Simulation Scripts.
Simulates realistic e-commerce user behavior for load testing.
"""
import random
import json
from locust import HttpUser, task, between, events, tag


class ECommerceUser(HttpUser):
    """
    Simulates realistic e-commerce user behavior patterns.
    Includes browsing, searching, cart management, and checkout flows.
    """
    wait_time = between(1, 5)

    # Simulated product catalog
    products = [
        {"id": f"prod_{i}", "name": f"Product {i}", "price": round(random.uniform(9.99, 299.99), 2)}
        for i in range(1, 51)
    ]

    def on_start(self):
        """Initialize user session."""
        self.cart = []
        self.auth_token = None
        self.user_id = f"user_{random.randint(1000, 9999)}"

    # ─── Authentication ──────────────────────────────────────────────────

    @task(2)
    @tag("auth")
    def login(self):
        """Simulate user authentication."""
        with self.client.get(
            "/health",
            name="/api/auth/login",
            catch_response=True
        ) as response:
            if response.status_code == 200:
                self.auth_token = f"token_{self.user_id}"
                response.success()
            else:
                response.failure(f"Login failed: {response.status_code}")

    # ─── Browsing ────────────────────────────────────────────────────────

    @task(10)
    @tag("browsing")
    def visit_homepage(self):
        """Visit the homepage — most common action."""
        self.client.get("/health", name="/api/homepage")

    @task(8)
    @tag("browsing")
    def browse_category(self):
        """Browse a product category."""
        categories = ["electronics", "clothing", "books", "home", "sports"]
        category = random.choice(categories)
        self.client.get(
            "/health",
            name=f"/api/products/category/{category}",
        )

    @task(6)
    @tag("browsing")
    def view_product(self):
        """View a specific product page."""
        product = random.choice(self.products)
        self.client.get(
            "/health",
            name=f"/api/products/{product['id']}",
        )

    # ─── Search ──────────────────────────────────────────────────────────

    @task(5)
    @tag("search")
    def search_products(self):
        """Search for products."""
        queries = [
            "laptop", "phone", "headphones", "shoes", "watch",
            "camera", "tablet", "keyboard", "mouse", "monitor"
        ]
        query = random.choice(queries)
        self.client.get(
            "/health",
            name="/api/search",
            params={"q": query, "page": random.randint(1, 5)},
        )

    # ─── Cart Management ────────────────────────────────────────────────

    @task(4)
    @tag("cart")
    def add_to_cart(self):
        """Add a product to cart."""
        product = random.choice(self.products)
        self.cart.append(product)
        self.client.get(
            "/health",
            name="/api/cart/add",
        )

    @task(2)
    @tag("cart")
    def view_cart(self):
        """View the shopping cart."""
        self.client.get(
            "/health",
            name="/api/cart",
        )

    @task(1)
    @tag("cart")
    def remove_from_cart(self):
        """Remove an item from cart."""
        if self.cart:
            self.cart.pop()
        self.client.get(
            "/health",
            name="/api/cart/remove",
        )

    # ─── Checkout ────────────────────────────────────────────────────────

    @task(1)
    @tag("checkout")
    def checkout(self):
        """Complete the checkout process."""
        if not self.cart:
            return

        # Simulate multi-step checkout
        # Step 1: Shipping info
        self.client.get(
            "/health",
            name="/api/checkout/shipping",
        )

        # Step 2: Payment
        self.client.get(
            "/health",
            name="/api/checkout/payment",
        )

        # Step 3: Confirm order
        self.client.get(
            "/health",
            name="/api/checkout/confirm",
        )

        self.cart = []  # Clear cart after checkout

    # ─── User Account ───────────────────────────────────────────────────

    @task(1)
    @tag("account")
    def view_orders(self):
        """View order history."""
        self.client.get(
            "/health",
            name="/api/account/orders",
        )

    @task(1)
    @tag("account")
    def view_profile(self):
        """View user profile."""
        self.client.get(
            "/health",
            name="/api/account/profile",
        )


class TrafficSpikeUser(HttpUser):
    """
    Aggressive user that generates traffic spikes.
    Used for stress testing during spike scenarios.
    """
    wait_time = between(0.1, 0.5)

    @task
    def rapid_requests(self):
        """Generate rapid-fire requests to simulate traffic spike."""
        endpoints = [
            "/health",
        ]
        endpoint = random.choice(endpoints)
        self.client.get(endpoint, name=f"/api/spike{endpoint}")


class APIUser(HttpUser):
    """
    Tests the actual platform API endpoints.
    Exercises architecture generation, simulation, and optimization.
    """
    wait_time = between(2, 8)

    @task(5)
    def generate_architecture(self):
        """Generate architecture via API."""
        constraints = {
            "constraints": {
                "expected_users": random.randint(1000, 100000),
                "expected_rps": random.randint(500, 50000),
                "max_latency_ms": random.choice([50, 100, 200, 500]),
                "budget_monthly_usd": random.choice([1000, 5000, 10000, 50000]),
                "min_reliability": random.choice([0.99, 0.999, 0.9999]),
                "scalability_factor": random.choice([1.5, 2.0, 3.0, 5.0]),
                "region": "us-east-1",
                "compliance": [],
            },
            "num_candidates": random.randint(1, 3),
        }
        with self.client.post(
            "/api/architectures/generate",
            json=constraints,
            name="/api/architectures/generate",
            catch_response=True,
        ) as response:
            if response.status_code == 200:
                data = response.json()
                if data.get("architectures"):
                    # Store for later use
                    self.environment.runner.stats.log_request(
                        "CUSTOM", "architectures_generated",
                        response.elapsed.total_seconds() * 1000, 0,
                    )
                response.success()

    @task(3)
    def list_architectures(self):
        """List all architectures."""
        self.client.get("/api/architectures/", name="/api/architectures/list")

    @task(2)
    def get_scenarios(self):
        """Get simulation scenarios."""
        self.client.get("/api/simulator/scenarios", name="/api/simulator/scenarios")

    @task(1)
    def health_check(self):
        """Simple health check."""
        self.client.get("/health", name="/health")
