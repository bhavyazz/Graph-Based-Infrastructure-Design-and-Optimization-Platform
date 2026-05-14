import React, { useState } from 'react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip,
} from 'recharts';

export default function SimulatorPanel({ simResult, architecture, onRunSimulation }) {
  const [scenario, setScenario] = useState('normal');
  const [loading, setLoading] = useState(false);

  const scenarios = [
    { id: 'normal', label: 'Normal' },
    { id: 'traffic_spike', label: 'Traffic Spike 3x' },
    { id: 'traffic_spike_5x', label: 'Traffic Spike 5x' },
    { id: 'db_failure', label: 'DB Failure' },
    { id: 'cache_miss_storm', label: 'Cache Miss Storm' },
    { id: 'network_degradation', label: 'Network Degradation' },
    { id: 'gradual_load', label: 'Gradual Load' },
  ];

  const handleRun = async () => {
    if (!architecture || !onRunSimulation) return;
    setLoading(true);
    try { await onRunSimulation(architecture.id, scenario); } finally { setLoading(false); }
  };

  const radarData = simResult ? [
    { metric: 'Latency', value: Math.max(0, 1 - simResult.avg_latency_ms / 500), fullMark: 1 },
    { metric: 'Throughput', value: Math.min(1, simResult.throughput_rps / 10000), fullMark: 1 },
    { metric: 'Reliability', value: simResult.reliability, fullMark: 1 },
    { metric: 'Fault Tol.', value: simResult.fault_tolerance_score, fullMark: 1 },
    { metric: 'Scalability', value: simResult.scalability_score, fullMark: 1 },
    { metric: 'Cost Eff.', value: Math.max(0, 1 - simResult.total_cost_monthly / 10000), fullMark: 1 },
  ] : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div className="card-header"><h2>Simulation Scenarios</h2></div>
        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginBottom: '16px' }}>
            {scenarios.map((s) => (
              <button key={s.id} className={`btn btn-sm ${scenario === s.id ? 'btn-primary' : 'btn-secondary'}`} onClick={() => setScenario(s.id)}>
                {s.label}
              </button>
            ))}
          </div>
          <button className="btn btn-primary" onClick={handleRun} disabled={loading || !architecture}>
            {loading ? (<span className="loading-spinner"><span className="spinner"></span> Simulating...</span>) : 'Run Simulation'}
          </button>
        </div>
      </div>

      {simResult && (
        <>
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-icon blue" style={{ fontSize: '0.7rem', fontWeight: 800 }}>LT</div>
              <div className="stat-value">{simResult.avg_latency_ms?.toFixed(1)}</div>
              <div className="stat-label">Avg Latency (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon purple" style={{ fontSize: '0.7rem', fontWeight: 800 }}>P99</div>
              <div className="stat-value">{simResult.p99_latency_ms?.toFixed(1)}</div>
              <div className="stat-label">P99 Latency (ms)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon cyan" style={{ fontSize: '0.7rem', fontWeight: 800 }}>TP</div>
              <div className="stat-value">{simResult.throughput_rps?.toFixed(0)}</div>
              <div className="stat-label">Throughput (RPS)</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon green" style={{ fontSize: '0.7rem', fontWeight: 800 }}>RL</div>
              <div className="stat-value">{(simResult.reliability * 100)?.toFixed(2)}%</div>
              <div className="stat-label">Reliability</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon orange" style={{ fontSize: '0.7rem', fontWeight: 800 }}>FT</div>
              <div className="stat-value">{(simResult.fault_tolerance_score * 100)?.toFixed(1)}%</div>
              <div className="stat-label">Fault Tolerance</div>
            </div>
            <div className="stat-card">
              <div className="stat-icon red" style={{ fontSize: '0.7rem', fontWeight: 800 }}>$$</div>
              <div className="stat-value">${simResult.total_cost_monthly?.toFixed(0)}</div>
              <div className="stat-label">Monthly Cost</div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h2>Performance Radar</h2></div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={350}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="#f3f4f6" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#6b7280', fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 1]} tick={false} />
                  <Radar name="Performance" dataKey="value" stroke="#111827" fill="#111827" fillOpacity={0.06} strokeWidth={2} />
                </RadarChart>
              </ResponsiveContainer>
            </div>
          </div>

          {simResult.bottlenecks?.length > 0 && (
            <div className="card">
              <div className="card-header">
                <h2>Identified Bottlenecks</h2>
                <span className="tag tag-orange">{simResult.bottlenecks.length} found</span>
              </div>
              <div className="card-body">
                {simResult.bottlenecks.map((b, i) => (
                  <div key={i} className="explanation-item" style={{ borderLeftColor: '#d97706' }}>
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
