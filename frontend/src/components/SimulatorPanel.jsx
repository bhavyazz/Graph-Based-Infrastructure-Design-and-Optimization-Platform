import React, { useState } from 'react';
import {
  RadarChart, Radar, PolarGrid, PolarAngleAxis, PolarRadiusAxis,
  ResponsiveContainer, Tooltip,
} from 'recharts';

const METRIC_LABELS = {
  avg_latency_ms:       'Avg Latency (ms)',
  p99_latency_ms:       'P99 Latency (ms)',
  throughput_rps:       'Throughput (RPS)',
  reliability:          'Reliability',
  fault_tolerance_score:'Fault Tolerance',
  scalability_score:    'Scalability',
  total_cost_monthly:   'Monthly Cost ($)',
};

const SCENARIOS = [
  { id: 'normal',              label: 'Normal'             },
  { id: 'traffic_spike',       label: 'Traffic Spike 3x'  },
  { id: 'traffic_spike_5x',    label: 'Traffic Spike 5x'  },
  { id: 'db_failure',          label: 'DB Failure'         },
  { id: 'cache_miss_storm',    label: 'Cache Miss Storm'   },
  { id: 'network_degradation', label: 'Network Degradation'},
  { id: 'gradual_load',        label: 'Gradual Load'       },
];

const STAT_ICONS = {
  blue:   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/></svg>,
  purple: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/></svg>,
  cyan:   <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/></svg>,
  green:  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><polyline points="20 6 9 17 4 12"/></svg>,
  orange: <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/></svg>,
  red:    <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"><line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/></svg>,
};

export default function SimulatorPanel({ simResult, architecture, onRunSimulation }) {
  const [scenario, setScenario] = useState('normal');
  const [loading, setLoading] = useState(false);

  const handleRun = async () => {
    if (!architecture || !onRunSimulation) return;
    setLoading(true);
    try {
      await onRunSimulation(architecture.id, scenario);
    } finally {
      setLoading(false);
    }
  };

  const radarData = simResult ? [
    { metric: 'Latency',    value: Math.max(0, 1 - simResult.avg_latency_ms / 500), fullMark: 1 },
    { metric: 'Throughput', value: Math.min(1, simResult.throughput_rps / 10000),   fullMark: 1 },
    { metric: 'Reliability',value: simResult.reliability,                           fullMark: 1 },
    { metric: 'Fault Tol.', value: simResult.fault_tolerance_score,                 fullMark: 1 },
    { metric: 'Scalability',value: simResult.scalability_score,                     fullMark: 1 },
    { metric: 'Cost Eff.',  value: Math.max(0, 1 - simResult.total_cost_monthly / 10000), fullMark: 1 },
  ] : [];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div className="card">
        <div className="card-header">
          <h2>Simulation Scenarios</h2>
        </div>
        <div className="card-body">
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginBottom: 'var(--space-4)' }}>
            {SCENARIOS.map((s) => (
              <button
                key={s.id}
                className={`btn btn-sm ${scenario === s.id ? 'btn-primary' : 'btn-secondary'}`}
                onClick={() => setScenario(s.id)}
              >
                {s.label}
              </button>
            ))}
          </div>
          <button
            className="btn btn-primary"
            onClick={handleRun}
            disabled={loading || !architecture}
          >
            {loading
              ? <span className="loading-spinner"><span className="spinner"></span> Simulating...</span>
              : 'Run Simulation'}
          </button>
        </div>
      </div>

      {simResult && (
        <>
          <div className="stats-grid">
            {[
              { color: 'blue',   icon: STAT_ICONS.blue,   value: simResult.avg_latency_ms?.toFixed(1),           label: 'Avg Latency (ms)' },
              { color: 'purple', icon: STAT_ICONS.purple, value: simResult.p99_latency_ms?.toFixed(1),           label: 'P99 Latency (ms)' },
              { color: 'cyan',   icon: STAT_ICONS.cyan,   value: simResult.throughput_rps?.toFixed(0),           label: 'Throughput (RPS)' },
              { color: 'green',  icon: STAT_ICONS.green,  value: `${(simResult.reliability * 100)?.toFixed(2)}%`,label: 'Reliability'      },
              { color: 'orange', icon: STAT_ICONS.orange, value: `${(simResult.fault_tolerance_score * 100)?.toFixed(1)}%`, label: 'Fault Tolerance' },
              { color: 'red',    icon: STAT_ICONS.red,    value: `$${simResult.total_cost_monthly?.toFixed(0)}`, label: 'Monthly Cost'     },
            ].map((s) => (
              <div key={s.label} className="stat-card">
                <div className={`stat-icon ${s.color}`}>{s.icon}</div>
                <div className="stat-value">{s.value}</div>
                <div className="stat-label">{s.label}</div>
              </div>
            ))}
          </div>

          <div className="card">
            <div className="card-header">
              <h2>Performance Radar</h2>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={350}>
                <RadarChart data={radarData}>
                  <PolarGrid stroke="rgba(15,23,42,0.08)" />
                  <PolarAngleAxis dataKey="metric" tick={{ fill: '#64748b', fontSize: 12 }} />
                  <PolarRadiusAxis domain={[0, 1]} tick={false} axisLine={false} />
                  <Radar
                    name="Performance"
                    dataKey="value"
                    stroke="#3b82f6"
                    fill="#3b82f6"
                    fillOpacity={0.15}
                    strokeWidth={2}
                  />
                  <Tooltip
                    contentStyle={{ background: '#ffffff', border: '1px solid rgba(15,23,42,0.10)', borderRadius: 8, fontSize: 12 }}
                  />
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
