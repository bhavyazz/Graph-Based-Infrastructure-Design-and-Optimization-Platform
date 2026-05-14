import React, { useState, useEffect, useMemo } from 'react';
import {
  AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import useStore from '../store/useStore';

const SHOP_URL = 'http://localhost:3100';
const LOCUST_URL = 'http://localhost:8089';
const PROMETHEUS_URL = 'http://localhost:9091';
const GRAFANA_URL = 'http://localhost:3101';

const SERVICES = [
  { name: 'nginx', label: 'NGINX Load Balancer', color: '#6366f1' },
  { name: 'product-service', label: 'Product Service (×2 replicas)', color: '#8b5cf6' },
  { name: 'order-service', label: 'Order Service', color: '#06b6d4' },
  { name: 'payment-service', label: 'Payment Service', color: '#10b981' },
  { name: 'user-service', label: 'User Service', color: '#3b82f6' },
  { name: 'notification-service', label: 'Notification Service', color: '#f59e0b' },
  { name: 'postgres', label: 'PostgreSQL', color: '#059669' },
  { name: 'redis', label: 'Redis Cache', color: '#ef4444' },
];

const SCENARIOS = [
  { id: 'steady_state', label: 'Steady State', desc: 'Normal browsing and checkout flow', users: 50 },
  { id: 'flash_sale', label: 'Flash Sale', desc: '10× traffic spike, rapid concurrent orders', users: 500 },
  { id: 'failure_storm', label: 'Failure Storm', desc: 'Service failures under sustained load', users: 200 },
];

export default function ECommerceStorefront() {
  const serviceHealth = useStore((s) => s.serviceHealth);
  const checkServiceHealth = useStore((s) => s.checkServiceHealth);
  const dockerOnline = useStore((s) => s.dockerOnline);
  const loadTestRunning = useStore((s) => s.loadTestRunning);
  const loadTestMetrics = useStore((s) => s.loadTestMetrics);
  const runLoadTest = useStore((s) => s.runLoadTest);
  const locustStats = useStore((s) => s.locustStats);
  const advanceStage = useStore((s) => s.advanceStage);
  const setRealMetrics = useStore((s) => s.setRealMetrics);
  const rlEpisodes = useStore((s) => s.rlEpisodes);

  const [selectedScenario, setSelectedScenario] = useState('steady_state');

  useEffect(() => { checkServiceHealth(); }, []);

  const simMetrics = useMemo(() => {
    if (!rlEpisodes.length) return null;
    return rlEpisodes[rlEpisodes.length - 1]?.metrics || null;
  }, [rlEpisodes]);

  const handleLoadTest = () => runLoadTest(selectedScenario);

  const handleCompare = () => {
    if (loadTestMetrics) {
      setRealMetrics({
        avg_latency_ms: loadTestMetrics.avg_latency_ms,
        throughput_rps: loadTestMetrics.throughput_rps,
        reliability: loadTestMetrics.reliability,
        total_cost_monthly: loadTestMetrics.total_cost_monthly,
      });
    }
    advanceStage();
  };

  const healthyCount = Object.values(serviceHealth).filter(v => v === 'healthy').length;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="stage-badge">4</div>
          <div style={{ flex: 1 }}>
            <h1>Deploy & Test</h1>
            <p>Review simulation predictions, then run a real load test on the deployed e-commerce app to validate.</p>
          </div>
          <div style={{
            padding: '8px 16px', borderRadius: 8, fontSize: '0.72rem', fontWeight: 700,
            background: dockerOnline ? 'rgba(16,185,129,0.08)' : 'rgba(239,68,68,0.08)',
            color: dockerOnline ? '#059669' : '#dc2626',
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
            <span style={{ width: 8, height: 8, borderRadius: '50%', background: dockerOnline ? '#10b981' : '#ef4444' }} />
            {dockerOnline ? 'Docker Online — Real Mode' : 'Docker Offline — Mock Mode'}
          </div>
        </div>
      </div>

      {!dockerOnline && (
        <div style={{
          padding: '14px 20px', marginBottom: 24, background: '#fef3c7', border: '1px solid #f59e0b',
          borderRadius: 10, fontSize: '0.75rem', color: '#92400e', lineHeight: 1.7,
        }}>
          <b>Docker is not running.</b> To use real load testing, start the e-commerce Docker stack:
          <code style={{ display: 'block', margin: '8px 0', padding: '8px 12px', background: '#fff', borderRadius: 6, fontFamily: 'var(--font-mono)', fontSize: '0.7rem' }}>
            cd ecommerce-app && docker compose up --build -d
          </code>
          The dashboard connects to Locust, Prometheus, and Grafana APIs automatically. Currently using simulated data.
        </div>
      )}

      {/* Step 1: Simulation Predictions */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2>Step 1 — RL Simulation Predictions</h2>
          <span className="tag tag-blue">From Stage 3</span>
        </div>
        <div className="card-body">
          <div style={{ fontSize: '0.75rem', color: '#6b7280', marginBottom: 16, lineHeight: 1.6 }}>
            The RL agent optimized your architecture over 40 episodes. These are the <b>simulated</b> performance
            predictions. The next step runs a real load test to validate whether the actual system matches.
          </div>
          {simMetrics ? (
            <div className="stats-grid">
              {[
                { label: 'Predicted Latency', value: `${simMetrics.avg_latency_ms?.toFixed(1)}ms`, color: '#f59e0b' },
                { label: 'Predicted Throughput', value: `${simMetrics.throughput_rps?.toFixed(0)} RPS`, color: '#10b981' },
                { label: 'Predicted Reliability', value: `${(simMetrics.reliability * 100).toFixed(3)}%`, color: '#3b82f6' },
                { label: 'Predicted Cost', value: `$${simMetrics.total_cost_monthly?.toFixed(0)}/mo`, color: '#8b5cf6' },
              ].map(s => (
                <div key={s.label} className="stat-card" style={{ borderTop: `3px solid ${s.color}` }}>
                  <div style={{ fontSize: '0.6rem', color: '#9ca3af', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 6 }}>{s.label}</div>
                  <div style={{ fontSize: '1.15rem', fontWeight: 800, color: '#111827', fontFamily: 'var(--font-mono)' }}>{s.value}</div>
                </div>
              ))}
            </div>
          ) : (
            <div style={{ textAlign: 'center', padding: 24, color: '#9ca3af', fontSize: '0.8rem' }}>
              No simulation data available. Go back to Stage 3 to run RL optimization first.
            </div>
          )}
        </div>
      </div>

      {/* Step 2: Architecture + Health */}
      <div className="grid-2" style={{ gap: 20, marginBottom: 24 }}>
        <div className="card">
          <div className="card-header">
            <h2>Step 2 — Deployed Architecture</h2>
            <span className={`tag ${healthyCount >= 6 ? 'tag-green' : healthyCount > 0 ? 'tag-orange' : 'tag-red'}`}>
              {healthyCount}/{SERVICES.length} online
            </span>
          </div>
          <div className="card-body">
            <div style={{ fontSize: '0.72rem', color: '#6b7280', marginBottom: 14 }}>
              The RL-optimized architecture deployed as Docker containers:
            </div>
            <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
              {SERVICES.map(svc => {
                const status = serviceHealth[svc.name] || 'offline';
                return (
                  <div key={svc.name} style={{
                    display: 'flex', alignItems: 'center', gap: 10,
                    padding: '8px 12px', background: '#f9fafb',
                    borderRadius: 8, borderLeft: `3px solid ${svc.color}`,
                  }}>
                    <div style={{
                      width: 8, height: 8, borderRadius: '50%',
                      background: status === 'healthy' ? '#10b981' : '#ef4444',
                    }} />
                    <span style={{ fontSize: '0.75rem', fontWeight: 600, flex: 1 }}>{svc.label}</span>
                    <span style={{ fontSize: '0.6rem', fontFamily: 'var(--font-mono)', color: status === 'healthy' ? '#059669' : '#9ca3af' }}>
                      {status}
                    </span>
                  </div>
                );
              })}
            </div>
            {dockerOnline && (
              <div style={{ marginTop: 14 }}>
                <a href={SHOP_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm">
                  Open ShopFlow Store
                </a>
              </div>
            )}
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h2>How Testing Works</h2></div>
          <div className="card-body">
            <div style={{ fontSize: '0.72rem', color: '#6b7280', lineHeight: 1.9 }}>
              <div style={{ marginBottom: 8, fontSize: '0.68rem', color: '#9ca3af', fontWeight: 600 }}>
                Everything is automated — just click "Run Load Test":
              </div>
              {[
                { n: '1', title: 'Dashboard starts Locust', desc: 'Calls Locust API to spawn virtual users hitting e-commerce endpoints' },
                { n: '2', title: 'Locust sends traffic to NGINX', desc: '/products/, /orders/, /payments/ — real HTTP requests to microservices' },
                { n: '3', title: 'Prometheus scrapes metrics', desc: 'Collects latency, throughput, error rates from every service' },
                { n: '4', title: 'Dashboard polls results', desc: 'Fetches live stats from Locust and final metrics from Prometheus' },
                { n: '5', title: 'Compare sim vs real', desc: 'Real metrics compared against what RL simulation predicted' },
              ].map(s => (
                <div key={s.n} style={{ display: 'flex', gap: 10, marginBottom: 10 }}>
                  <div style={{
                    width: 22, height: 22, borderRadius: 6, background: '#111827', color: '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                    fontSize: '0.6rem', fontWeight: 700, flexShrink: 0,
                  }}>{s.n}</div>
                  <div>
                    <div style={{ fontWeight: 700, color: '#111827', fontSize: '0.72rem' }}>{s.title}</div>
                    <div style={{ color: '#9ca3af', fontSize: '0.62rem' }}>{s.desc}</div>
                  </div>
                </div>
              ))}
              <div style={{ marginTop: 12, padding: '8px 12px', background: '#f0fdf4', borderRadius: 6, fontSize: '0.65rem', color: '#059669' }}>
                You don't need to open Grafana, Prometheus, or Locust manually. The dashboard talks to their APIs directly.
              </div>
            </div>
          </div>
        </div>
      </div>

      {/* Step 3: Load Test */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2>Step 3 — Run Load Test</h2>
          {loadTestRunning && <span className="tag tag-blue" style={{ animation: 'pulse 1s infinite' }}>RUNNING</span>}
          {loadTestMetrics && !loadTestRunning && (
            <span className={`tag ${loadTestMetrics.source === 'real' ? 'tag-green' : 'tag-orange'}`}>
              {loadTestMetrics.source === 'real' ? 'Real Data' : 'Simulated Data'}
            </span>
          )}
        </div>
        <div className="card-body">
          <div style={{ fontSize: '0.75rem', color: '#6b7280', marginBottom: 16 }}>
            {dockerOnline
              ? 'Docker is running. This will start a real Locust load test and pull metrics from Prometheus automatically.'
              : 'Docker is offline. The test will use simulated data. Start Docker for real metrics.'
            }
          </div>

          <div style={{ display: 'flex', gap: 12, marginBottom: 16 }}>
            {SCENARIOS.map(sc => (
              <div key={sc.id}
                style={{
                  flex: 1, padding: '14px 16px', borderRadius: 10, cursor: loadTestRunning ? 'default' : 'pointer',
                  border: selectedScenario === sc.id ? '2px solid #111827' : '1px solid #e5e7eb',
                  background: selectedScenario === sc.id ? '#f9fafb' : '#fff',
                  opacity: loadTestRunning ? 0.6 : 1, transition: 'all 150ms',
                }}
                onClick={() => !loadTestRunning && setSelectedScenario(sc.id)}
              >
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827', marginBottom: 4 }}>{sc.label}</div>
                <div style={{ fontSize: '0.62rem', color: '#9ca3af', marginBottom: 6 }}>{sc.desc}</div>
                <div style={{ fontSize: '0.72rem', fontWeight: 700, fontFamily: 'var(--font-mono)', color: '#111827' }}>
                  {sc.users} users
                </div>
              </div>
            ))}
          </div>

          <button className="btn btn-primary" onClick={handleLoadTest} disabled={loadTestRunning} style={{ width: '100%' }}>
            {loadTestRunning
              ? <span className="loading-spinner"><span className="spinner" /> {dockerOnline ? 'Testing real services via Locust...' : 'Running simulated test...'}</span>
              : `Run Load Test${dockerOnline ? ' (Real — Locust → NGINX → Services → Prometheus)' : ' (Simulated)'}`
            }
          </button>
        </div>
      </div>

      {/* Live stats */}
      {locustStats.length > 0 && (
        <div className="card fade-in-up" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <h2>Live Traffic</h2>
            <span className="tag tag-blue">{locustStats.length} data points</span>
          </div>
          <div className="card-body">
            <div className="grid-2" style={{ gap: 20 }}>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#6b7280', marginBottom: 10 }}>THROUGHPUT (req/s)</div>
                <ResponsiveContainer width="100%" height={170}>
                  <AreaChart data={locustStats}>
                    <defs><linearGradient id="rpsG4" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#3b82f6" stopOpacity={0.3} /><stop offset="100%" stopColor="#3b82f6" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis dataKey="time" tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" />
                    <YAxis tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" />
                    <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                    <Area type="monotone" dataKey="rps" stroke="#3b82f6" fill="url(#rpsG4)" strokeWidth={2} dot={false} isAnimationActive={false} name="RPS" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
              <div>
                <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#6b7280', marginBottom: 10 }}>LATENCY (ms)</div>
                <ResponsiveContainer width="100%" height={170}>
                  <AreaChart data={locustStats}>
                    <defs><linearGradient id="latG4" x1="0" y1="0" x2="0" y2="1"><stop offset="0%" stopColor="#f59e0b" stopOpacity={0.3} /><stop offset="100%" stopColor="#f59e0b" stopOpacity={0} /></linearGradient></defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                    <XAxis dataKey="time" tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" />
                    <YAxis tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" />
                    <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} />
                    <Area type="monotone" dataKey="latency_ms" stroke="#f59e0b" fill="url(#latG4)" strokeWidth={2} dot={false} isAnimationActive={false} name="Latency (ms)" />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* Step 4: Results */}
      {loadTestMetrics && !loadTestRunning && (
        <div className="card fade-in-up" style={{ marginBottom: 24 }}>
          <div className="card-header">
            <h2>Step 4 — Results: Simulation vs Actual</h2>
            <span className={`tag ${loadTestMetrics.source === 'real' ? 'tag-green' : 'tag-orange'}`}>
              {loadTestMetrics.source === 'real' ? 'REAL DATA from Prometheus/Locust' : 'SIMULATED DATA'}
            </span>
          </div>
          <div className="card-body">
            <table>
              <thead>
                <tr><th>Metric</th><th>RL Simulation Predicted</th><th>Actual Load Test Result</th><th>Delta</th></tr>
              </thead>
              <tbody>
                {[
                  { label: 'Avg Latency', simKey: 'avg_latency_ms', realKey: 'avg_latency_ms', fmt: v => `${v?.toFixed(1)} ms` },
                  { label: 'Throughput', simKey: 'throughput_rps', realKey: 'throughput_rps', fmt: v => `${v?.toFixed(0)} RPS` },
                  { label: 'Reliability', simKey: 'reliability', realKey: 'reliability', fmt: v => `${(v * 100).toFixed(3)}%` },
                  { label: 'Cost', simKey: 'total_cost_monthly', realKey: 'total_cost_monthly', fmt: v => `$${v?.toFixed(0)}/mo` },
                ].map(m => {
                  const simVal = simMetrics?.[m.simKey] || 0;
                  const realVal = loadTestMetrics[m.realKey] || 0;
                  const delta = simVal > 0 ? ((realVal - simVal) / simVal * 100) : 0;
                  const match = Math.abs(delta) < 15;
                  return (
                    <tr key={m.label}>
                      <td style={{ fontWeight: 600 }}>{m.label}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.fmt(simVal)}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.fmt(realVal)}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: match ? '#059669' : '#dc2626' }}>
                        {delta > 0 ? '+' : ''}{delta.toFixed(1)}%
                        <span style={{ marginLeft: 8 }}>{match ? '✓' : '✗'}</span>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
            <div style={{ marginTop: 20 }}>
              <button className="btn btn-primary" onClick={handleCompare} style={{ width: '100%' }}>
                Go to Stage 5: Full Comparison & Re-optimization →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Optional deep-dive links */}
      {dockerOnline && (
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap', fontSize: '0.68rem', marginTop: 8 }}>
          <span style={{ color: '#9ca3af', alignSelf: 'center' }}>Optional deep-dive:</span>
          <a href={LOCUST_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm" style={{ fontSize: '0.62rem' }}>Locust UI</a>
          <a href={PROMETHEUS_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm" style={{ fontSize: '0.62rem' }}>Prometheus</a>
          <a href={GRAFANA_URL} target="_blank" rel="noopener noreferrer" className="btn btn-secondary btn-sm" style={{ fontSize: '0.62rem' }}>Grafana</a>
        </div>
      )}
    </div>
  );
}
