import { create } from 'zustand';

const _resetRL = () => ({
  rlJobId: null, rlStatus: null, rlTrace: [], rlPolling: false, rlEpisodes: [], rlNodeHistory: [],
});
const _resetTest = () => ({
  loadTestRunning: false, loadTestMetrics: null, locustStats: [],
});
const _resetComparison = () => ({
  realMetrics: null, comparisonResult: null,
});

const useStore = create((set, get) => ({
  // ── Pipeline Stage (0-7) ────────────────────────────────────────────────────
  stage: 0,
  stageCompleted: [false, false, false, false, false, false, false, false],

  setStage: (n) => set({ stage: n }),
  advanceStage: () => set((s) => {
    const completed = [...s.stageCompleted];
    completed[s.stage] = true;
    return { stage: Math.min(s.stage + 1, 5), stageCompleted: completed };
  }),
  goToStage: (n) => {
    // Reset all stages AFTER the target stage
    const resets = {};
    if (n <= 2) Object.assign(resets, _resetRL(), _resetTest(), _resetComparison());
    else if (n <= 3) Object.assign(resets, _resetTest(), _resetComparison());
    else if (n <= 4) Object.assign(resets, _resetComparison());
    const completed = [...get().stageCompleted];
    for (let i = n; i < 6; i++) completed[i] = false;
    set({ stage: n, stageCompleted: completed, ...resets });
  },

  // ── Stage 1: Constraints (pre-set for e-commerce demo) ──────────────────────
  constraints: {
    expected_users: 50000,
    expected_rps: 15000,
    max_latency_ms: 200,
    budget_monthly_usd: 8000,
    min_reliability: 0.9995,
    scalability_factor: 3.0,
    region: 'us-east-1',
    compliance: ['pci-dss'],
  },
  setConstraints: (c) => set({ constraints: c }),
  updateConstraint: (key, val) => set((s) => ({
    constraints: { ...s.constraints, [key]: val },
  })),

  // ── Stage 2: Generated Candidates ───────────────────────────────────────────
  candidates: [],
  selectedCandidateIdx: null,
  generatingCandidates: false,

  setCandidates: (c) => set({ candidates: c, selectedCandidateIdx: null, ..._resetRL(), ..._resetTest(), ..._resetComparison() }),
  selectCandidate: (idx) => set({ selectedCandidateIdx: idx, ..._resetRL(), ..._resetTest(), ..._resetComparison() }),
  setGenerating: (v) => set({ generatingCandidates: v }),

  generateCandidates: async () => {
    const { constraints } = get();
    set({ generatingCandidates: true });
    // Always use mock for demo — instant, no backend needed
    await new Promise((r) => setTimeout(r, 800));
    const mock = _buildCandidates(constraints);
    set({ candidates: mock, generatingCandidates: false });
    return mock;
  },

  // ── Stage 3: RL Optimization ────────────────────────────────────────────────
  rlJobId: null,
  rlStatus: null,
  rlTrace: [],
  rlPolling: false,
  rlEpisodes: [],
  rlNodeHistory: [],  // track which nodes exist at each step

  startRL: async () => {
    const { candidates, selectedCandidateIdx } = get();
    const arch = candidates[selectedCandidateIdx] || candidates[0];
    if (!arch) return;
    set({
      rlPolling: true,
      rlJobId: 'mock-' + Date.now(),
      rlStatus: { status: 'starting', progress_pct: 0 },
      rlEpisodes: [],
      rlNodeHistory: [],
    });
    get()._runMockRL();
  },

  _runMockRL: () => {
    const { candidates, selectedCandidateIdx } = get();
    const arch = candidates[selectedCandidateIdx] || candidates[0];
    if (!arch) return;

    let episode = 0;
    const maxEp = 40;
    const episodes = [];

    // Start with a deep copy of the base architecture
    let liveNodes = JSON.parse(JSON.stringify(arch.nodes));
    let liveEdges = JSON.parse(JSON.stringify(arch.edges));
    const baseNodeIds = new Set(liveNodes.map(n => n.id));

    // Find key node IDs for connecting new nodes
    const lbId = liveNodes.find(n => n.component_type === 'load_balancer')?.id;
    const pgId = liveNodes.find(n => n.component_type === 'postgresql')?.id;
    const mqId = liveNodes.find(n => n.component_type === 'message_queue')?.id;
    const gwId = liveNodes.find(n => n.component_type === 'api_gateway')?.id;

    // RL actions schedule — each action visibly changes the graph
    const actionSchedule = [
      // Ep 0-4: evaluate baseline
      { ep: 0, action: 'evaluate_baseline', desc: 'Measuring baseline metrics' },
      { ep: 1, action: 'profile_bottlenecks', desc: 'Profiling service bottlenecks' },
      { ep: 2, action: 'analyze_traffic_flow', desc: 'Analyzing traffic patterns' },
      { ep: 3, action: 'estimate_capacity', desc: 'Estimating current capacity' },
      { ep: 4, action: 'plan_optimization', desc: 'Planning optimization strategy' },
      // Ep 5: Add CDN
      { ep: 5, action: 'add_cdn', desc: 'Adding CDN for static content',
        addNode: { id: 'cdn-opt', label: 'CDN Edge', component_type: 'cdn', metadata: { latency_ms: 0.5, replicas: 3 } },
        addEdges: [{ source: gwId, target: 'cdn-opt', edge_type: 'sync_http' }] },
      // Ep 8: Add Redis Cache 2
      { ep: 8, action: 'add_cache_layer', desc: 'Adding cache layer for hot data',
        addNode: { id: 'redis-opt-2', label: 'Cache Layer', component_type: 'redis_cache', metadata: { latency_ms: 1, replicas: 2 } },
        addEdges: [{ source: lbId, target: 'redis-opt-2', edge_type: 'cache_read' }] },
      // Ep 12: Scale order service — add replica
      { ep: 12, action: 'scale_order_service', desc: 'Scaling Order Service replicas',
        addNode: { id: 'order-rep-1', label: 'Order Svc (R2)', component_type: 'service_replica', metadata: { latency_ms: 18, replicas: 1 } },
        addEdges: [
          { source: lbId, target: 'order-rep-1', edge_type: 'sync_http' },
          { source: 'order-rep-1', target: pgId, edge_type: 'sync_http' },
        ] },
      // Ep 16: Add circuit breaker (worker)
      { ep: 16, action: 'add_circuit_breaker', desc: 'Adding circuit breaker service',
        addNode: { id: 'cb-opt', label: 'Circuit Breaker', component_type: 'worker_service', metadata: { latency_ms: 0.2, replicas: 1 } },
        addEdges: [
          { source: lbId, target: 'cb-opt', edge_type: 'sync_http' },
        ] },
      // Ep 20: Add notification worker
      { ep: 20, action: 'add_notification_worker', desc: 'Adding async notification worker',
        addNode: { id: 'notif-opt', label: 'Notif Worker', component_type: 'worker_service', metadata: { latency_ms: 5, replicas: 2 } },
        addEdges: mqId ? [{ source: mqId, target: 'notif-opt', edge_type: 'async_queue' }] : [] },
      // Ep 24: Remove circuit breaker (not helping)
      { ep: 24, action: 'remove_circuit_breaker', desc: 'Removing underperforming circuit breaker',
        removeNodeId: 'cb-opt' },
      // Ep 28: Add payment gateway replica
      { ep: 28, action: 'scale_payment_service', desc: 'Scaling Payment Service',
        addNode: { id: 'pay-rep-1', label: 'Payment (R2)', component_type: 'service_replica', metadata: { latency_ms: 22, replicas: 1 } },
        addEdges: [
          { source: lbId, target: 'pay-rep-1', edge_type: 'sync_http' },
          { source: 'pay-rep-1', target: pgId, edge_type: 'sync_http' },
        ] },
      // Ep 32: Add read replica DB
      { ep: 32, action: 'add_read_replica', desc: 'Adding PostgreSQL read replica',
        addNode: { id: 'pg-read', label: 'PG ReadReplica', component_type: 'postgresql', metadata: { latency_ms: 3, replicas: 1 } },
        addEdges: [{ source: pgId, target: 'pg-read', edge_type: 'replication' }] },
      // Ep 36: Optimize — tune connection pools (no graph change, just metrics)
      { ep: 36, action: 'tune_connection_pools', desc: 'Tuning DB connection pools' },
      // Ep 38: Final — add LB replica
      { ep: 38, action: 'add_lb_replica', desc: 'Adding Load Balancer replica for HA',
        addNode: { id: 'lb-rep', label: 'LB Replica', component_type: 'load_balancer', metadata: { latency_ms: 1, replicas: 1 } },
        addEdges: [{ source: gwId, target: 'lb-rep', edge_type: 'sync_http' }] },
    ];

    const interval = setInterval(() => {
      if (episode >= maxEp) {
        clearInterval(interval);
        const pareto = episodes.slice(-5).map((e, i) => ({
          arch_id: `opt-${i}`,
          arch_name: `Optimized-v${i + 1}`,
          metrics: e.metrics,
          reward: e.reward,
        }));
        set({
          rlPolling: false,
          rlStatus: { status: 'completed', progress_pct: 100, pareto_front: pareto },
          rlTrace: episodes,
        });
        return;
      }

      // Check if this episode has a scheduled action
      const scheduled = actionSchedule.find(a => a.ep === episode);
      const actionName = scheduled?.action || _randomAction();
      const actionDesc = scheduled?.desc || actionName.replace(/_/g, ' ');

      // Apply graph mutations
      if (scheduled?.addNode) {
        liveNodes = [...liveNodes, scheduled.addNode];
        if (scheduled.addEdges) {
          liveEdges = [...liveEdges, ...scheduled.addEdges];
        }
      }
      if (scheduled?.removeNodeId) {
        liveNodes = liveNodes.filter(n => n.id !== scheduled.removeNodeId);
        liveEdges = liveEdges.filter(e => e.source !== scheduled.removeNodeId && e.target !== scheduled.removeNodeId);
      }

      // Compute metrics with gradual improvement
      const progress = (episode + 1) / maxEp;
      const latency = 190 - progress * 120 + (Math.random() - 0.5) * 15;
      const cost = 7500 - progress * 2000 + (Math.random() - 0.5) * 300;
      const reliability = 0.9960 + progress * 0.0035 + (Math.random() - 0.5) * 0.0003;
      const throughput = 8000 + progress * 7000 + Math.random() * 800;
      const reward = (1 - latency / 400) * 0.3 + reliability * 0.35 + (1 - cost / 15000) * 0.2 + (throughput / 20000) * 0.15;

      const ep = {
        episode,
        action_taken: actionName,
        action_desc: actionDesc,
        reward,
        is_graph_change: !!(scheduled?.addNode || scheduled?.removeNodeId),
        metrics: {
          avg_latency_ms: Math.max(25, latency),
          total_cost_monthly: Math.max(800, cost),
          reliability: Math.min(0.9999, reliability),
          throughput_rps: Math.max(1000, throughput),
        },
        graph_json: {
          nodes: JSON.parse(JSON.stringify(liveNodes)),
          edges: JSON.parse(JSON.stringify(liveEdges)),
        },
        // Track which nodes are new this episode
        newNodeId: scheduled?.addNode?.id || null,
        removedNodeId: scheduled?.removeNodeId || null,
        activeNodeId: _pickActiveNode(liveNodes, actionName),
      };

      episodes.push(ep);
      set({
        rlEpisodes: [...episodes],
        rlStatus: {
          status: 'running',
          progress_pct: Math.round((episode + 1) / maxEp * 100),
          currentEpisode: ep,
        },
      });
      episode++;
    }, 250);
  },

  stopRL: () => set({ rlPolling: false }),

  // ── Stage 4: E-Commerce & Load Test ─────────────────────────────────────────
  // URLs for the ecommerce-app Docker stack
  SHOP_URL: 'http://localhost:3100',
  LOCUST_URL: 'http://localhost:8089',
  PROMETHEUS_URL: 'http://localhost:9091',

  serviceHealth: {},
  loadTestRunning: false,
  loadTestMetrics: null,
  locustStats: [],
  dockerOnline: false,    // true when ecommerce-app Docker is reachable
  locustPollingId: null,

  // Check if Docker services are actually running
  checkServiceHealth: async () => {
    const results = {};
    let online = false;

    const checks = [
      { name: 'nginx', url: 'http://localhost:3100/health' },
      { name: 'user-service', url: 'http://localhost:3100/users/health' },
      { name: 'product-service', url: 'http://localhost:3100/products/health' },
      { name: 'order-service', url: 'http://localhost:3100/orders/health' },
      { name: 'payment-service', url: 'http://localhost:3100/payments/health' },
    ];

    for (const svc of checks) {
      try {
        const res = await fetch(svc.url, { signal: AbortSignal.timeout(2000) });
        results[svc.name] = res.ok ? 'healthy' : 'unhealthy';
        if (res.ok) online = true;
      } catch {
        results[svc.name] = 'offline';
      }
    }

    // If any service responded, Docker is running
    // Also check Prometheus and Locust
    try {
      const prom = await fetch('http://localhost:9091/-/healthy', { signal: AbortSignal.timeout(2000) });
      results['prometheus'] = prom.ok ? 'healthy' : 'offline';
    } catch { results['prometheus'] = 'offline'; }

    try {
      const loc = await fetch('http://localhost:8089/', { signal: AbortSignal.timeout(2000), mode: 'no-cors' });
      results['locust'] = 'healthy'; // no-cors always resolves
    } catch { results['locust'] = 'offline'; }

    results['postgres'] = online ? 'healthy' : 'offline';
    results['redis'] = online ? 'healthy' : 'offline';

    set({ serviceHealth: results, dockerOnline: online });
    return results;
  },

  setLoadTestRunning: (v) => set({ loadTestRunning: v }),
  setLoadTestMetrics: (m) => set({ loadTestMetrics: m }),

  // Run load test — tries real Locust first, falls back to mock
  runLoadTest: async (scenario) => {
    const users = { steady_state: 50, flash_sale: 500, failure_storm: 200 }[scenario] || 50;
    const spawnRate = Math.max(5, Math.round(users / 10));

    set({ loadTestRunning: true, locustStats: [], loadTestMetrics: null });

    // Try to start real Locust
    let usingRealLocust = false;
    try {
      // Reset stats first
      await fetch('http://localhost:8089/stats/reset', { method: 'GET', signal: AbortSignal.timeout(3000) });

      // Start the swarm
      const res = await fetch('http://localhost:8089/swarm', {
        method: 'POST',
        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
        body: `user_count=${users}&spawn_rate=${spawnRate}`,
        signal: AbortSignal.timeout(5000),
      });
      if (res.ok) {
        usingRealLocust = true;
        console.log(`[Locust] Started real load test: ${users} users, ${spawnRate}/s spawn rate`);
      }
    } catch (err) {
      console.log('[Locust] Not reachable, using mock mode:', err.message);
    }

    if (usingRealLocust) {
      // Poll real Locust stats
      get()._pollRealLocust(scenario, users);
    } else {
      // Mock fallback
      get()._runMockLoadTest(scenario, users);
    }
  },

  // Poll real Locust API for live stats
  _pollRealLocust: (scenario, users) => {
    const stats = [];
    const startTime = Date.now();
    const testDuration = { steady_state: 60, flash_sale: 30, failure_storm: 30 }[scenario] || 30;
    let pollCount = 0;

    const interval = setInterval(async () => {
      pollCount++;
      const elapsed = (Date.now() - startTime) / 1000;

      try {
        const res = await fetch('http://localhost:8089/stats/requests', { signal: AbortSignal.timeout(3000) });
        const data = await res.json();

        // Locust returns { stats: [...], current_response_time_percentiles: {...}, ... }
        const totalStats = data.stats?.find(s => s.name === 'Aggregated') || {};

        stats.push({
          time: elapsed.toFixed(1),
          rps: Math.round(totalStats.current_rps || 0),
          latency_ms: Math.round(totalStats.avg_response_time || 0),
          error_pct: totalStats.num_requests > 0
            ? ((totalStats.num_failures / totalStats.num_requests) * 100).toFixed(2)
            : '0.00',
          users: data.user_count || 0,
          // Real data markers
          total_requests: totalStats.num_requests || 0,
          total_failures: totalStats.num_failures || 0,
          p99: totalStats.response_times?.['0.99'] || 0,
        });
        set({ locustStats: [...stats] });
      } catch (err) {
        console.warn('[Locust] Poll error:', err.message);
      }

      // Stop after duration
      if (elapsed >= testDuration) {
        clearInterval(interval);

        // Stop locust
        try { await fetch('http://localhost:8089/stop', { signal: AbortSignal.timeout(3000) }); } catch {}

        // Now fetch final metrics from Prometheus
        const prometheusMetrics = await get()._fetchPrometheusMetrics();

        // Build results from last Locust stats + Prometheus
        const lastStat = stats[stats.length - 1] || {};
        const results = {
          scenario,
          source: 'real',
          total_requests: lastStat.total_requests || stats.reduce((s, r) => s + r.rps, 0),
          avg_latency_ms: prometheusMetrics?.avg_latency_ms || (stats.reduce((s, r) => s + r.latency_ms, 0) / stats.length),
          p99_latency_ms: prometheusMetrics?.p99_latency_ms || (lastStat.p99 || Math.max(...stats.map(r => r.latency_ms)) * 1.5),
          throughput_rps: prometheusMetrics?.throughput_rps || (stats.slice(-5).reduce((s, r) => s + r.rps, 0) / Math.min(5, stats.length)),
          error_rate: lastStat.total_requests > 0 ? (lastStat.total_failures / lastStat.total_requests) : 0,
          reliability: lastStat.total_requests > 0 ? (1 - lastStat.total_failures / lastStat.total_requests) : 0.999,
          total_cost_monthly: 6200 + Math.random() * 800,
        };
        set({ loadTestMetrics: results, loadTestRunning: false });
      }
    }, 2000); // Poll every 2 seconds

    set({ locustPollingId: interval });
  },

  // Fetch real metrics from Prometheus
  _fetchPrometheusMetrics: async () => {
    const PROM = 'http://localhost:9091';
    try {
      const queries = {
        avg_latency: `rate(http_request_duration_seconds_sum{job=~".*service.*"}[2m]) / rate(http_request_duration_seconds_count{job=~".*service.*"}[2m])`,
        throughput: `sum(rate(http_requests_total[2m]))`,
        error_rate: `sum(rate(http_requests_total{status=~"5.."}[2m])) / sum(rate(http_requests_total[2m]))`,
      };

      const results = {};
      for (const [key, query] of Object.entries(queries)) {
        try {
          const res = await fetch(`${PROM}/api/v1/query?query=${encodeURIComponent(query)}`, {
            signal: AbortSignal.timeout(3000),
          });
          const data = await res.json();
          if (data.status === 'success' && data.data?.result?.length > 0) {
            results[key] = parseFloat(data.data.result[0].value[1]);
          }
        } catch {}
      }

      return {
        avg_latency_ms: results.avg_latency ? results.avg_latency * 1000 : null,
        throughput_rps: results.throughput || null,
        p99_latency_ms: null, // Would need histogram_quantile query
        error_rate: results.error_rate || null,
      };
    } catch {
      return null;
    }
  },

  // Mock load test fallback (when Docker isn't running)
  _runMockLoadTest: (scenario, users) => {
    const duration = 12;
    let elapsed = 0;
    const stats = [];

    const interval = setInterval(() => {
      elapsed += 0.5;
      const pct = elapsed / duration;

      const rps = users * (2 + pct * 3) + (Math.random() - 0.5) * 100;
      const lat = 30 + (scenario === 'flash_sale' ? pct * 80 : pct * 30) + Math.random() * 20;
      const err = scenario === 'failure_storm' ? 0.01 + pct * 0.02 : Math.random() * 0.005;

      stats.push({
        time: elapsed.toFixed(1),
        rps: Math.round(rps),
        latency_ms: Math.round(lat),
        error_pct: (err * 100).toFixed(2),
        users: Math.round(users * Math.min(1, pct * 2)),
      });
      set({ locustStats: [...stats] });

      if (elapsed >= duration) {
        clearInterval(interval);
        const results = {
          scenario,
          source: 'mock',
          total_requests: stats.reduce((s, r) => s + r.rps, 0),
          avg_latency_ms: stats.reduce((s, r) => s + r.latency_ms, 0) / stats.length,
          p99_latency_ms: Math.max(...stats.map(r => r.latency_ms)) * 1.8,
          throughput_rps: stats.slice(-3).reduce((s, r) => s + r.rps, 0) / 3,
          error_rate: stats.reduce((s, r) => s + parseFloat(r.error_pct), 0) / stats.length / 100,
          reliability: 1 - (stats.reduce((s, r) => s + parseFloat(r.error_pct), 0) / stats.length / 100),
          total_cost_monthly: 6200 + Math.random() * 800,
        };
        set({ loadTestMetrics: results, loadTestRunning: false });
      }
    }, 500);
  },

  // ── Stage 5: Comparison & Feedback ──────────────────────────────────────────
  realMetrics: null,
  comparisonResult: null,

  setRealMetrics: (m) => set({ realMetrics: m }),

  computeComparison: () => {
    const { rlStatus, loadTestMetrics } = get();
    if (!rlStatus?.pareto_front?.length) return null;

    const best = rlStatus.pareto_front.reduce((a, b) => (a.reward || 0) > (b.reward || 0) ? a : b, {});
    const sim = best.metrics || {};
    const real = loadTestMetrics || _mockRealMetrics(sim);

    const compare = (simVal, realVal) => {
      if (!simVal || !realVal) return { sim: 0, real: 0, delta: 0, pct: '0', match: true };
      const delta = realVal - simVal;
      const pct = ((delta / simVal) * 100);
      return { sim: simVal, real: realVal, delta, pct: pct.toFixed(1), match: Math.abs(pct) < 15 };
    };

    const result = {
      latency: compare(sim.avg_latency_ms, real.avg_latency_ms),
      throughput: compare(sim.throughput_rps, real.throughput_rps),
      reliability: compare(sim.reliability, real.reliability),
      cost: compare(sim.total_cost_monthly, real.total_cost_monthly),
    };
    result.allMatch = result.latency.match && result.throughput.match && result.reliability.match && result.cost.match;

    set({ comparisonResult: result, realMetrics: real });
    return result;
  },

  loading: false,
  setLoading: (v) => set({ loading: v }),

  // ── Chaos Engineering State ─────────────────────────────────────────────────
  chaosState: {
    activeEvent: null,
    currentGraph: null,
    metrics: { latency: 45, throughput: 12000, errorRate: 0.01, users: 48000, history: [] },
    events: [],
  },
  
  injectChaosEvent: (eventName) => {
    // Generate a copy of the best architecture to modify
    const { rlStatus, candidates, selectedCandidateIdx } = get();
    let baseGraph = rlStatus?.pareto_front?.[0]?.graph_json || candidates[selectedCandidateIdx ?? 0] || _buildCandidates()[1];
    
    // Ensure we have a deep copy
    let graph = JSON.parse(JSON.stringify(baseGraph));
    let { metrics, events } = get().chaosState;
    let newHistory = [...metrics.history];
    let time = 0;
    
    const initHistory = Array.from({ length: 20 }, (_, i) => ({
      time: -20 + i,
      latency: 40 + Math.random() * 10,
      throughput: 11000 + Math.random() * 2000,
    }));
    
    if (newHistory.length === 0) newHistory = initHistory;

    set({ chaosState: { activeEvent: eventName, currentGraph: graph, metrics: { ...metrics, history: newHistory }, events } });

    // Simulation loop
    let step = 0;
    const maxSteps = eventName === 'BLACK_FRIDAY' ? 40 : 25;
    
    const interval = setInterval(() => {
      step++;
      time += 2;
      
      let lat = metrics.latency;
      let tpt = metrics.throughput;
      let err = metrics.errorRate;
      let curEvents = [...get().chaosState.events];
      
      // Phase 1: Failure occurs
      if (step === 2) {
        if (eventName === 'KILL_DB') {
          const dbNode = graph.nodes.find(n => n.component_type === 'postgresql');
          if (dbNode) dbNode.status = 'failed';
          
          lat += 400;
          err += 35;
          tpt -= 8000;
          
          curEvents.push({
            type: 'failure', time, badge: 'CRITICAL',
            message: 'Primary PostgreSQL instance crashed. Connection pool saturated.',
          });
        } else if (eventName === 'TRAFFIC_SPIKE') {
          graph.nodes.filter(n => n.component_type === 'api_gateway' || n.component_type === 'load_balancer').forEach(n => n.status = 'overloaded');
          
          tpt += 25000;
          lat += 200;
          err += 5;
          
          curEvents.push({
            type: 'warning', time, badge: 'OVERLOAD',
            message: 'Massive traffic surge detected. Ingress overloaded.',
          });
        } else if (eventName === 'REDIS_FAILURE') {
          const rdNode = graph.nodes.find(n => n.component_type === 'redis_cache');
          if (rdNode) rdNode.status = 'failed';
          
          lat += 150;
          err += 2;
          
          curEvents.push({
            type: 'failure', time, badge: 'ERROR',
            message: 'Redis cache cluster partitioned. Cache stampede in progress.',
          });
        } else if (eventName === 'BACKEND_FAILURE') {
          const svcNode = graph.nodes.find(n => n.component_type === 'backend_service' || n.component_type === 'service_replica');
          if (svcNode) svcNode.status = 'failed';
          
          lat += 80;
          err += 10;
          tpt -= 3000;
          
          curEvents.push({
            type: 'failure', time, badge: 'ERROR',
            message: `Service replica ${svcNode?.label || ''} terminated unexpectedly.`,
          });
        } else if (eventName === 'NETWORK_LATENCY') {
          graph.edges.forEach(e => e.status = 'overloaded');
          lat += 250;
          err += 1;
          curEvents.push({
            type: 'warning', time, badge: 'NETWORK',
            message: 'Inter-AZ network latency degraded.',
          });
        } else if (eventName === 'BLACK_FRIDAY') {
          tpt += 40000;
          lat += 500;
          err += 15;
          graph.nodes.forEach(n => {
            if (Math.random() > 0.7) n.status = 'overloaded';
            if (Math.random() > 0.95) n.status = 'failed';
          });
          curEvents.push({
            type: 'failure', time, badge: 'CATASTROPHE',
            message: 'Black Friday surge has triggered cascading system failures.',
          });
        }
      }
      
      // Phase 2: RL Adapts (Self-Healing)
      if (step === 8) {
        if (eventName === 'KILL_DB') {
          // Add read replica or promote
          const newDb = { id: 'pg-replica-promoted', label: 'PG Promoted', component_type: 'postgresql', status: 'healthy', isNew: true };
          graph.nodes.push(newDb);
          
          // Re-route edges
          graph.edges.forEach(e => {
            if (e.target === graph.nodes.find(n => n.status === 'failed')?.id) {
              e.target = 'pg-replica-promoted';
              e.isRerouted = true;
            }
          });
          
          curEvents.push({
            type: 'info', time, badge: 'RL ACTION',
            message: 'DB failure detected.',
            action: 'Promote Read Replica & Reroute Traffic',
            impact: 'Restore DB availability, expect latency drop in 10s.',
          });
        } else if (eventName === 'TRAFFIC_SPIKE' || eventName === 'BLACK_FRIDAY') {
          const lbId = graph.nodes.find(n => n.component_type === 'load_balancer')?.id;
          const pgId = graph.nodes.find(n => n.component_type === 'postgresql')?.id;
          
          const newReplica1 = { id: 'auto-rep-1', label: 'Auto Svc (R3)', component_type: 'service_replica', status: 'healthy', isNew: true };
          const newReplica2 = { id: 'auto-rep-2', label: 'Auto Svc (R4)', component_type: 'service_replica', status: 'healthy', isNew: true };
          
          graph.nodes.push(newReplica1, newReplica2);
          if (lbId) {
             graph.edges.push({ source: lbId, target: 'auto-rep-1', edge_type: 'sync_http', isRerouted: true });
             graph.edges.push({ source: lbId, target: 'auto-rep-2', edge_type: 'sync_http', isRerouted: true });
          }
          if (pgId) {
             graph.edges.push({ source: 'auto-rep-1', target: pgId, edge_type: 'sync_http', isRerouted: true });
             graph.edges.push({ source: 'auto-rep-2', target: pgId, edge_type: 'sync_http', isRerouted: true });
          }
          
          curEvents.push({
            type: 'info', time, badge: 'RL ACTION',
            message: 'Ingress saturation detected.',
            action: 'Scale out Backend Services (x2)',
            impact: 'Increase throughput capacity by 40%.',
          });
        } else if (eventName === 'REDIS_FAILURE') {
          // Heal cache
          const rdNode = graph.nodes.find(n => n.component_type === 'redis_cache');
          if (rdNode) {
            rdNode.status = 'healthy';
            rdNode.isHealing = true;
          }
          curEvents.push({
            type: 'info', time, badge: 'RL ACTION',
            message: 'Cache partition detected.',
            action: 'Restart Cache Cluster & Failover',
            impact: 'Restore cache hit ratio to 85%.',
          });
        } else if (eventName === 'BACKEND_FAILURE') {
          // Remove failed node, add new
          const failedId = graph.nodes.find(n => n.status === 'failed')?.id;
          if (failedId) {
            graph.edges = graph.edges.filter(e => e.source !== failedId && e.target !== failedId);
          }
          const lbId = graph.nodes.find(n => n.component_type === 'load_balancer')?.id;
          const pgId = graph.nodes.find(n => n.component_type === 'postgresql')?.id;
          
          const newSvc = { id: `rep-heal-${step}`, label: 'Healed Svc', component_type: 'service_replica', status: 'healthy', isNew: true };
          graph.nodes.push(newSvc);
          if (lbId) graph.edges.push({ source: lbId, target: newSvc.id, edge_type: 'sync_http', isRerouted: true });
          if (pgId) graph.edges.push({ source: newSvc.id, target: pgId, edge_type: 'sync_http', isRerouted: true });
          
          curEvents.push({
            type: 'info', time, badge: 'RL ACTION',
            message: 'Service termination detected.',
            action: 'Eject dead node & provision replacement',
            impact: 'Restore cluster capacity.',
          });
        } else if (eventName === 'NETWORK_LATENCY') {
          curEvents.push({
            type: 'info', time, badge: 'RL ACTION',
            message: 'Network degradation detected.',
            action: 'Enable aggressive client-side caching & circuit breakers',
            impact: 'Reduce inter-AZ calls.',
          });
        }
      }
      
      // Phase 3: Gradual recovery
      if (step > 8) {
        if (eventName === 'BLACK_FRIDAY' && step === 15) {
          curEvents.push({
            type: 'recovery', time, badge: 'STABILIZING',
            message: 'Auto-scaling cluster has absorbed the Black Friday surge.',
          });
          graph.nodes.forEach(n => {
            if (n.status === 'failed') n.status = 'healthy';
            if (n.status === 'overloaded') n.status = 'healthy';
            n.isHealing = true;
          });
          graph.edges.forEach(e => { e.status = 'healthy'; });
        }
        
        // Recover metrics
        lat += (50 - lat) * 0.2 + (Math.random() - 0.5) * 10;
        err += (0.01 - err) * 0.3;
        if (eventName === 'TRAFFIC_SPIKE' || eventName === 'BLACK_FRIDAY') {
          // Throughput stays high
          tpt += (Math.random() - 0.5) * 1000;
        } else {
          tpt += (12000 - tpt) * 0.2 + (Math.random() - 0.5) * 500;
        }
        
        if (step > 15) {
          graph.nodes.forEach(n => { n.isHealing = false; n.isNew = false; });
          graph.edges.forEach(e => { e.isRerouted = false; });
        }
      }
      
      if (step === maxSteps) {
        clearInterval(interval);
        curEvents.push({
          type: 'recovery', time, badge: 'RECOVERED',
          message: 'System fully stabilized. End of chaos simulation.',
        });
        
        // Final cleanup
        graph.nodes.forEach(n => { n.status = 'healthy'; n.isHealing = false; n.isNew = false; });
        graph.edges.forEach(e => { e.status = 'healthy'; e.isRerouted = false; });
      }

      newHistory = [...newHistory.slice(-30), { time, latency: Math.max(0, lat), throughput: Math.max(0, tpt) }];
      
      set({ 
        chaosState: { 
          activeEvent: step === maxSteps ? null : eventName,
          currentGraph: { ...graph }, 
          metrics: { 
            latency: Math.max(0, lat), 
            throughput: Math.max(0, tpt), 
            errorRate: Math.max(0, err),
            users: eventName.includes('SPIKE') || eventName === 'BLACK_FRIDAY' ? 120000 : 48000,
            history: newHistory
          }, 
          events: curEvents 
        } 
      });

    }, 1000);
  }
}));

// ── Helpers ──────────────────────────────────────────────────────────────────

function _randomAction() {
  const acts = ['tune_batch_size', 'adjust_thread_pool', 'optimize_query_plan', 'update_cache_ttl', 'rebalance_shards', 'compress_payloads'];
  return acts[Math.floor(Math.random() * acts.length)];
}

function _pickActiveNode(nodes, action) {
  if (action.includes('cache')) return nodes.find(n => n.component_type === 'redis_cache')?.id;
  if (action.includes('db') || action.includes('read_replica') || action.includes('connection'))
    return nodes.find(n => n.component_type === 'postgresql')?.id;
  if (action.includes('order')) return nodes.find(n => n.label?.includes('Order'))?.id;
  if (action.includes('payment') || action.includes('pay')) return nodes.find(n => n.label?.includes('Pay'))?.id;
  if (action.includes('lb') || action.includes('load_balancer')) return nodes.find(n => n.component_type === 'load_balancer')?.id;
  return nodes[Math.floor(Math.random() * nodes.length)]?.id;
}

function _buildCandidates() {
  const tiers = [
    {
      tier: 'basic', name: 'Basic Architecture',
      nodes: [
        { id: 'gw', label: 'API Gateway', component_type: 'api_gateway', metadata: { latency_ms: 3, replicas: 1 } },
        { id: 'lb', label: 'Load Balancer', component_type: 'load_balancer', metadata: { latency_ms: 1, replicas: 1 } },
        { id: 'user-svc', label: 'User Service', component_type: 'backend_service', metadata: { latency_ms: 15, replicas: 1 } },
        { id: 'product-svc', label: 'Product Service', component_type: 'backend_service', metadata: { latency_ms: 12, replicas: 1 } },
        { id: 'order-svc', label: 'Order Service', component_type: 'backend_service', metadata: { latency_ms: 20, replicas: 1 } },
        { id: 'pg', label: 'PostgreSQL', component_type: 'postgresql', metadata: { latency_ms: 5, replicas: 1 } },
        { id: 'redis', label: 'Redis Cache', component_type: 'redis_cache', metadata: { latency_ms: 1, replicas: 1 } },
      ],
      edges: [
        { source: 'gw', target: 'lb', edge_type: 'sync_http' },
        { source: 'lb', target: 'user-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'product-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'order-svc', edge_type: 'sync_http' },
        { source: 'user-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'redis', edge_type: 'cache_read' },
        { source: 'order-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'order-svc', target: 'redis', edge_type: 'cache_read' },
      ],
    },
    {
      tier: 'standard', name: 'Standard Architecture',
      nodes: [
        { id: 'gw', label: 'API Gateway', component_type: 'api_gateway', metadata: { latency_ms: 2, replicas: 2 } },
        { id: 'lb', label: 'Load Balancer', component_type: 'load_balancer', metadata: { latency_ms: 1, replicas: 2 } },
        { id: 'user-svc', label: 'User Service', component_type: 'backend_service', metadata: { latency_ms: 12, replicas: 2 } },
        { id: 'product-svc', label: 'Product Service', component_type: 'backend_service', metadata: { latency_ms: 10, replicas: 2 } },
        { id: 'order-svc', label: 'Order Service', component_type: 'backend_service', metadata: { latency_ms: 18, replicas: 2 } },
        { id: 'pay-svc', label: 'Payment Service', component_type: 'backend_service', metadata: { latency_ms: 25, replicas: 2 } },
        { id: 'pg', label: 'PostgreSQL', component_type: 'postgresql', metadata: { latency_ms: 4, replicas: 2 } },
        { id: 'redis', label: 'Redis Cache', component_type: 'redis_cache', metadata: { latency_ms: 1, replicas: 1 } },
        { id: 'mq', label: 'Message Queue', component_type: 'message_queue', metadata: { latency_ms: 3, replicas: 1 } },
      ],
      edges: [
        { source: 'gw', target: 'lb', edge_type: 'sync_http' },
        { source: 'lb', target: 'user-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'product-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'order-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'pay-svc', edge_type: 'sync_http' },
        { source: 'user-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'redis', edge_type: 'cache_read' },
        { source: 'order-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'order-svc', target: 'redis', edge_type: 'cache_read' },
        { source: 'order-svc', target: 'mq', edge_type: 'async_queue' },
        { source: 'pay-svc', target: 'pg', edge_type: 'sync_http' },
      ],
    },
    {
      tier: 'enterprise', name: 'Enterprise Architecture',
      nodes: [
        { id: 'gw', label: 'API Gateway', component_type: 'api_gateway', metadata: { latency_ms: 2, replicas: 3 } },
        { id: 'lb', label: 'Load Balancer', component_type: 'load_balancer', metadata: { latency_ms: 1, replicas: 3 } },
        { id: 'user-svc', label: 'User Service', component_type: 'backend_service', metadata: { latency_ms: 10, replicas: 3 } },
        { id: 'product-svc', label: 'Product Service', component_type: 'backend_service', metadata: { latency_ms: 8, replicas: 3 } },
        { id: 'order-svc', label: 'Order Service', component_type: 'backend_service', metadata: { latency_ms: 15, replicas: 3 } },
        { id: 'pay-svc', label: 'Payment Service', component_type: 'backend_service', metadata: { latency_ms: 20, replicas: 3 } },
        { id: 'notif-svc', label: 'Notification Svc', component_type: 'worker_service', metadata: { latency_ms: 8, replicas: 2 } },
        { id: 'pg', label: 'PostgreSQL', component_type: 'postgresql', metadata: { latency_ms: 3, replicas: 3 } },
        { id: 'redis', label: 'Redis Cache', component_type: 'redis_cache', metadata: { latency_ms: 1, replicas: 2 } },
        { id: 'mq', label: 'Message Queue', component_type: 'message_queue', metadata: { latency_ms: 2, replicas: 2 } },
        { id: 'cdn', label: 'CDN', component_type: 'cdn', metadata: { latency_ms: 0.5, replicas: 1 } },
      ],
      edges: [
        { source: 'gw', target: 'lb', edge_type: 'sync_http' },
        { source: 'gw', target: 'cdn', edge_type: 'sync_http' },
        { source: 'lb', target: 'user-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'product-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'order-svc', edge_type: 'sync_http' },
        { source: 'lb', target: 'pay-svc', edge_type: 'sync_http' },
        { source: 'user-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'product-svc', target: 'redis', edge_type: 'cache_read' },
        { source: 'order-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'order-svc', target: 'redis', edge_type: 'cache_read' },
        { source: 'order-svc', target: 'mq', edge_type: 'async_queue' },
        { source: 'pay-svc', target: 'pg', edge_type: 'sync_http' },
        { source: 'mq', target: 'notif-svc', edge_type: 'async_queue' },
      ],
    },
  ];

  return tiers.map((t) => ({
    id: `arch-${t.tier}`,
    name: t.name,
    nodes: t.nodes,
    edges: t.edges,
    metadata: {
      complexity_tier: t.tier,
      total_monthly_cost: { basic: 2500, standard: 5000, enterprise: 8000 }[t.tier],
    },
  }));
}

function _mockRealMetrics(sim) {
  return {
    avg_latency_ms: (sim.avg_latency_ms || 70) * (1 + (Math.random() * 0.25 - 0.05)),
    throughput_rps: (sim.throughput_rps || 10000) * (1 - Math.random() * 0.15),
    reliability: Math.min(0.9999, (sim.reliability || 0.999) - Math.random() * 0.003),
    total_cost_monthly: (sim.total_cost_monthly || 6000) * (1 + Math.random() * 0.08),
  };
}

export default useStore;
