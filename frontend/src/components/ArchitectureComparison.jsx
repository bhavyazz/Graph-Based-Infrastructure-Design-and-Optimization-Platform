import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import useStore from '../store/useStore';

const COLORS = ['#3b82f6', '#8b5cf6', '#06b6d4', '#10b981', '#f59e0b'];

export default function ArchitectureComparison() {
  const architectures = useStore((s) => s.candidates);
  const simResults = {}; // Fallback for simResults since it's not stored directly; we can map over architectures later.
  const advanceStage = useStore((s) => s.advanceStage);
  if (!architectures || architectures.length === 0) {
    return (
      <div className="card">
        <div className="card-header"><h2>Architecture Comparison</h2></div>
        <div className="empty-state">
          <div className="empty-icon">
            <svg width="32" height="32" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round"><path d="M18 20V10"/><path d="M12 20V4"/><path d="M6 20v-6"/></svg>
          </div>
          <h3>No Architectures to Compare</h3>
          <p>Generate or optimize architectures to compare their performance.</p>
        </div>
      </div>
    );
  }

  // Build comparison data
  const comparisonData = architectures.map((arch, idx) => {
    const sim = simResults?.[arch.id] || {};
    return {
      name: arch.name || `Arch ${idx + 1}`,
      id: arch.id,
      nodes: arch.nodes?.length || 0,
      edges: arch.edges?.length || 0,
      latency: sim.avg_latency_ms || 0,
      p99_latency: sim.p99_latency_ms || 0,
      throughput: sim.throughput_rps || 0,
      reliability: (sim.reliability || 0) * 100,
      fault_tolerance: (sim.fault_tolerance_score || 0) * 100,
      scalability: (sim.scalability_score || 0) * 100,
      cost: sim.total_cost_monthly || arch.metadata?.cost_monthly || 0,
    };
  });

  // Bar chart data for key metrics
  const barMetrics = ['latency', 'throughput', 'cost'];
  const barLabels = { latency: 'Avg Latency (ms)', throughput: 'Throughput (RPS)', cost: 'Monthly Cost ($)' };

  // Radar data for first 3 architectures
  const radarMetrics = ['Latency Score', 'Throughput', 'Reliability', 'Fault Tol.', 'Scalability', 'Cost Eff.'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {/* Summary Table */}
      <div className="card">
        <div className="card-header">
          <h2>Architecture Comparison</h2>
          <span className="tag tag-blue">{architectures.length} architectures</span>
        </div>
        <div className="card-body" style={{ overflowX: 'auto' }}>
          <table style={{
            width: '100%',
            borderCollapse: 'collapse',
            fontSize: 'var(--font-size-sm)',
          }}>
            <thead>
              <tr style={{ borderBottom: '1px solid var(--color-border)' }}>
                <th style={thStyle}>Architecture</th>
                <th style={thStyle}>Nodes</th>
                <th style={thStyle}>Latency</th>
                <th style={thStyle}>P99</th>
                <th style={thStyle}>Throughput</th>
                <th style={thStyle}>Reliability</th>
                <th style={thStyle}>Cost</th>
              </tr>
            </thead>
            <tbody>
              {comparisonData.map((row, idx) => (
                <tr key={row.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={tdStyle}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{
                        width: 10, height: 10, borderRadius: '50%',
                        background: COLORS[idx % COLORS.length],
                      }}></div>
                      {row.name}
                    </div>
                  </td>
                  <td style={tdStyle}>{row.nodes}</td>
                  <td style={tdStyle}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{row.latency.toFixed(1)}ms</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{row.p99_latency.toFixed(1)}ms</span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>{row.throughput.toFixed(0)}</span>
                  </td>
                  <td style={tdStyle}>
                    <span className={`tag ${row.reliability > 99 ? 'tag-green' : 'tag-orange'}`}>
                      {row.reliability.toFixed(2)}%
                    </span>
                  </td>
                  <td style={tdStyle}>
                    <span style={{ fontFamily: 'var(--font-mono)' }}>${row.cost.toFixed(0)}</span>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Metric Bar Charts */}
      <div className="grid-2">
        {barMetrics.map((metric) => (
          <div key={metric} className="card">
            <div className="card-header">
              <h2>{barLabels[metric]}</h2>
            </div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
                  <XAxis dataKey="name" stroke="#d1d5db" fontSize={10} tick={{ fill: '#6b7280', fontSize: 10 }} angle={-15} />
                  <YAxis stroke="#d1d5db" fontSize={10} tick={{ fill: '#6b7280', fontSize: 10 }} />
                  <Tooltip
                    contentStyle={{
                      background: '#ffffff',
                      border: '1px solid #e5e7eb',
                      borderRadius: '12px',
                      fontSize: '12px',
                      boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
                    }}
                  />
                  <Bar dataKey={metric} fill={COLORS[barMetrics.indexOf(metric)]} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}

        {/* Radar Overlay */}
        <div className="card">
          <div className="card-header">
            <h2>Multi-Dimension Comparison</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={250}>
              <RadarChart data={radarMetrics.map((m, i) => {
                const point = { metric: m };
                comparisonData.forEach((arch, idx) => {
                  const values = [
                    Math.max(0, 1 - arch.latency / 500),
                    Math.min(1, arch.throughput / 10000),
                    arch.reliability / 100,
                    arch.fault_tolerance / 100,
                    arch.scalability / 100,
                    Math.max(0, 1 - arch.cost / 10000),
                  ];
                  point[arch.name] = values[i];
                });
                return point;
              })}>
                <PolarGrid stroke="#e5e7eb" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: '#6b7280', fontSize: 10 }} />
                <PolarRadiusAxis domain={[0, 1]} tick={false} />
                {comparisonData.slice(0, 3).map((arch, idx) => (
                  <Radar
                    key={arch.id}
                    name={arch.name}
                    dataKey={arch.name}
                    stroke={COLORS[idx]}
                    fill={COLORS[idx]}
                    fillOpacity={0.1}
                    strokeWidth={2}
                  />
                ))}
                <Legend />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Proceed to Next Stage */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 32, paddingBottom: 32 }}>
        <button 
          className="btn btn-primary" 
          style={{ padding: '16px 32px', fontSize: '1.1rem', background: '#10b981', borderColor: '#10b981' }} 
          onClick={advanceStage}
        >
          Proceed to Explainability →
        </button>
      </div>
    </div>
  );
}

const thStyle = {
  padding: '10px 12px',
  textAlign: 'left',
  color: '#9ca3af',
  fontWeight: 700,
  fontSize: '0.68rem',
  textTransform: 'uppercase',
  letterSpacing: '0.8px',
};

const tdStyle = {
  padding: '10px 12px',
  color: '#374151',
  fontSize: '0.82rem',
};
