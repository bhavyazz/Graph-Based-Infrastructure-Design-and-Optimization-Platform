# InfraOptimizer: Step-by-Step User Guide

Welcome to the **Intelligent Graph-Based Infrastructure Design Platform**. This guide will walk you through exactly how to use the website, what each section does, and the complete flow from start to finish.

---

## The Core Concept: What are we doing?
This platform acts as an **AI Architect**. You tell it your requirements (like how many users you expect, your budget, and latency needs), and the AI will:
1. Generate possible infrastructure designs (servers, databases, caches).
2. Use Reinforcement Learning to tweak and improve the design.
3. Simulate traffic to see if the design survives.
4. Show you why it made certain decisions.

---

## 🚀 The End-to-End Workflow

Open the dashboard in your browser: **http://localhost:5173**
Follow these steps in order using the left-hand sidebar:

### Step 1: Constraints (Tell the AI what you need)
1. Click **Constraints** on the left sidebar.
2. You will see a form asking for "Expected Concurrent Users", "Max Latency", "Monthly Budget", etc.
3. **Easy Route:** Just click the **"Production"** or **"Enterprise"** preset button at the top to auto-fill the form with realistic numbers.
4. Click the blue **🏗️ Generate Architectures** button at the bottom.
5. *What happens:* The backend AI looks at your rules and generates a few different valid infrastructure setups (e.g., adding a Load Balancer, a Redis cache, or PostgreSQL).

### Step 2: Architectures (Pick a design)
1. You will be automatically redirected to the **Architectures** tab.
2. At the top, you'll see buttons like "Production Architecture v1", "v2", etc. 
3. Click on one of them to select it. You will see basic stats (number of nodes, edges, and estimated monthly cost).

### Step 3: Graph View (See the design)
1. Click **Graph View** on the left sidebar.
2. You will see a visual map of the architecture you selected. 
3. You can drag the nodes around, zoom in/out, and see how the CDN connects to the API Gateway, which connects to the Load Balancer, routing to various Backend Services and Databases.

### Step 4: Simulator (Test the design)
1. Click **Simulator** on the left sidebar.
2. Here, you test if the architecture can handle the real world.
3. Select a scenario at the top (e.g., **"Normal"** or **"Traffic Spike 5x"**).
4. Click **▶️ Run Simulation**.
5. *What happens:* A radar chart and stat cards will appear showing the predicted Latency, Throughput, Reliability, and Cost. It will also warn you if there are bottlenecks (like a database being overwhelmed).

### Step 5: RL Training (Let the AI optimize it)
1. Click **RL Training** on the left sidebar.
2. Click the **🧠 Start RL Training** button.
3. *What happens:* The AI uses "Reinforcement Learning". It will start making random changes to your architecture (adding a cache, removing a server) and simulating the results. If the result is better, it gets a "reward". 
4. Wait about 30-60 seconds. You will see charts showing the AI learning and improving the architecture over multiple "Episodes".

### Step 6: Explainability (Why did the AI do that?)
1. Click **Explainability** on the left sidebar.
2. This is the most important research feature. It explains in plain English *why* the RL Training AI made changes. 
3. You will see a list of steps like: *"Step 2 — ADD LOAD BALANCER: Load balancer added to distribute traffic across backend services."*
4. It also shows the final Optimization Results (e.g., Latency reduced by 30%, Reliability increased).

### Step 7: Comparison (Compare the original vs. optimized)
1. Click **Comparison** on the left sidebar.
2. Here you can see a side-by-side table and bar charts comparing the original architectures you generated in Step 1 against the new, AI-optimized architecture.

### Step 8: Deployment (Safe rollout)
1. Click **Deployment** on the left sidebar.
2. Click **🐤 Simulate Canary Deploy**.
3. *What happens:* In the real world, you don't deploy to 100% of users immediately. This simulates a "Canary Deployment" where traffic is routed to the new architecture in stages (5%, 25%, 50%, 100%). It checks the health at each stage to ensure the system doesn't crash.

---

## 📡 Bonus: The Monitoring Dashboard (Grafana)
While the React Dashboard (above) handles the *design* of the architecture, we also have tools to simulate and monitor *real live traffic*.

1. **Start Traffic:** Open a new tab and go to **http://localhost:8089**. This is "Locust", a tool that creates fake users browsing a fake e-commerce store. Type `50` for users, `5` for spawn rate, and click **Start Swarming**.
2. **View Traffic:** Open another tab and go to **http://localhost:3001** (Login: `admin` / `admin`). Click the 4-squares icon on the left to go to Dashboards, and click **Infrastructure Optimizer Dashboard**. You will see live charts of the traffic you just started!
3. **Calibration:** Back in your React Dashboard, go to the **Monitoring** tab and click **🔄 Run Calibration**. This takes the live metrics from Grafana and feeds them back into the Simulator (Step 4) to make its future predictions more accurate!
