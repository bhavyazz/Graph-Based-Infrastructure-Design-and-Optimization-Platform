import React, { useState } from 'react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip, BarChart, Bar, XAxis, YAxis,
  CartesianGrid, Legend,
} from 'recharts';

const METRIC_LABELS = {
  avg_latency_ms: 'Avg Latency (ms)',
  p99_latency_ms: 'P99 Latency (ms)',
  throughput_rps: 'Throughput (RPS)',
  reliability: 'Reliability',
  fault_tolerance_score: 'Fault Tolerance',
  scalability_score: 'Scalability',
  total_cost_monthly: 'Monthly Cost ($)',
};

export default function SimulatorPanel({ simResult, architecture, onRunSimulation }) {
  const [scenario, setScenario] = useState('normal');
  const [loading, setLoading] = useState(false);

  const scenarios = [
    { id: 'normal', label: 'Normal', icon: '✅' },
    { id: 'traffic_spike', label: 'Traffic Spike 3x', icon: '📈' },
    { id: 'traffic_spike_5x', label: 'Traffic Spike 5x', icon: '🔥' },
    { id: 'db_failure', label: 'DB Failure', icon: '💥' },
    { id: 'cache_miss_storm', label: 'Cache Miss Storm', icon: '🌊' },
    { id: 'network_degradation', label: 'Network Degradation', icon: '🌐' },
    { id: 'gradual_load', label: 'Gradual Load', icon: '📊' },
  ];

  const handleRun = async () => {
    if (!architecture || !onRunSimulation) return;
    setLoading(true);
    try {
      await onRunSimulation(architecture.id, scenario);
    } finally {
      setLoading(false);
    }
  };

  // Radar chart data
  const radarData = simResult ? [
    { metric: 'Latency', value: Math.max(0, 1 - simResult.avg_latency_ms / 500), fullMark: 1 },
    { metric: 'Throughput', value: Math.min(1, simResult.throughput_rps / 10000), fullMark: 1 },
    { metric: 'Reliability', value: simResult.reliability, fullMark: 1 },
    { metric: 'Fault Tol.', value: simResult.fault_tolerance_score, fullMark: 1 },
    { metric: 'Scalability', value: simResult.scalability_score, fullMark: 1 },
    { metric: 'Cost Eff.', value: Math.max(0, 1 - simResult.total_cost_monthly / 10000), fullMark: 1 },
  ] : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {/* Scenario Selector */}
      <div className="card">
        <div className="card-header">
          <h2>🧪 Simulation Scenarios</h2>
        </div>
        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-4)' }}>
            {scenarios.map((s) => (
              <button
                key={s.id}
                className={`btn btn-sm ${scenario === s.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setScenario(s.id)}
              >
                {s.icon} {s.label}
              </button>
            ))}
          </div>
          <button
            className="btn btn-primary"
            onClick={handleRun}
            disabled={loading || !architecture}
          >
            {loading ? (
              <span className="loading-spinner"><span className="spinner"></span> Simulating...</span>
            ) : '▶️ Run Simulation'}
          </button>
        </div>
      </div>

      {simResult && (
        <>
          {/* Metrics Cards */}
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon blue">⏱️</div>
              <div className="stat-value">{simResult.avg_latency_ms?.toFixed(1)}</div>
              <div className="stat-label">Avg Latency (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon purple">📊</div>
              <div className="stat-value">{simResult.p99_latency_ms?.toFixed(1)}</div>
              <div className="stat-label">P99 Latency (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon cyan">🚀</div>
              <div className="stat-value">{simResult.throughput_rps?.toFixed(0)}</div>
              <div className="stat-label">Throughput (RPS)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon green">✅</div>
              <div className="stat-value">{(simResult.reliability * 100)?.toFixed(2)}%</div>
              <div className="stat-label">Reliability</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon orange">🛡️</div>
              <div className="stat-value">{(simResult.fault_tolerance_score * 100)?.toFixed(1)}%</div>
              <div className="stat-label">Fault Tolerance</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon red">💰</div>
              <div className="stat-value">${simResult.total_cost_monthly?.toFixed(0)}</div>
              <div className="stat-label">Monthly Cost</div>
            </div>
          </div>

          {/* Radar Chart */}
          <div className="card">
            <div className="card-header">
              <h2>📐 Performance Radar</h2>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={350}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="rgba(99,115,171,0.15)" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#8b93b0', fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 1]} tick={false} />
                  <Radar
                    name="Performance"
                    dataKey="value"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.2}
                    strokeWidth={2}
                  />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Bottlenecks */}
          {simResult.bottlenecks?.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2>⚠️ Identified Bottlenecks</h2>
                <span className="tag tag-orange">{simResult.bottlenecks.length} found</span>
              </div>
              <div className="card-body">
                {simResult.bottlenecks.map((b, i) => (
                  <div key={i} className="explanation-item" style={{ borderLeftColor: 'var(--color-accent-orange)' }}>
                    <div className="explanation-text">{b}</div>
                  </div>
                ))}
              </div>
            </div>
          )}
        </>
      )}
    </div>
  );
}
