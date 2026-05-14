import React from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  ResponsiveContainer, Legend, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';

const COLORS = ['#111827', '#6366f1', '#06b6d4', '#10b981', '#f59e0b'];

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload) return null;
  return (
    <div style={{
      background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px',
      padding: '10px 14px', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    }}>
      <p style={{ color: '#9ca3af', marginBottom: '4px', fontWeight: 600 }}>{label}</p>
      {payload.map((entry, i) => (
        <p key={i} style={{ color: entry.color, margin: '2px 0' }}>
          {entry.name}: <strong>{typeof entry.value === 'number' ? entry.value.toFixed(2) : entry.value}</strong>
        </p>
      ))}
    </div>
  );
};

export default function ArchitectureComparison({ architectures, simResults }) {
  if (!architectures || architectures.length === 0) {
    return (
      <div className="card">
        <div className="card-header"><h2>Architecture Comparison</h2></div>
        <div className="empty-state">
          <div className="empty-icon" style={{ fontSize: '2rem', opacity: 0.15, fontWeight: 900 }}>VS</div>
          <h3>No Architectures to Compare</h3>
          <p>Generate or optimize architectures to compare their performance.</p>
        </div>
      </div>
    );
  }

  const comparisonData = architectures.map((arch, idx) => {
    const sim = simResults?.[arch.id] || {};
    return {
      name: arch.name || `Arch ${idx + 1}`, id: arch.id,
      nodes: arch.nodes?.length || 0, edges: arch.edges?.length || 0,
      latency: sim.avg_latency_ms || 0, p99_latency: sim.p99_latency_ms || 0,
      throughput: sim.throughput_rps || 0, reliability: (sim.reliability || 0) * 100,
      fault_tolerance: (sim.fault_tolerance_score || 0) * 100,
      scalability: (sim.scalability_score || 0) * 100, cost: sim.total_cost_monthly || 0,
    };
  });

  const barMetrics = ['latency', 'throughput', 'cost'];
  const barLabels = { latency: 'Avg Latency (ms)', throughput: 'Throughput (RPS)', cost: 'Monthly Cost ($)' };
  const radarMetrics = ['Latency Score', 'Throughput', 'Reliability', 'Fault Tol.', 'Scalability', 'Cost Eff.'];

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div className="card-header">
          <h2>Architecture Comparison</h2>
          <span className="tag tag-blue">{architectures.length} architectures</span>
        </div>
        <div className="card-body" style={{ overflowX: 'auto' }}>
          <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.82rem' }}>
            <thead>
              <tr style={{ borderBottom: '2px solid #f3f4f6' }}>
                {['Architecture', 'Nodes', 'Latency', 'P99', 'Throughput', 'Reliability', 'Cost'].map(h => (
                  <th key={h} style={{ padding: '10px 12px', textAlign: 'left', color: '#9ca3af', fontWeight: 700, fontSize: '0.68rem', textTransform: 'uppercase', letterSpacing: '1px' }}>{h}</th>
                ))}
              </tr>
            </thead>
            <tbody>
              {comparisonData.map((row, idx) => (
                <tr key={row.id} style={{ borderBottom: '1px solid #f3f4f6' }}>
                  <td style={{ padding: '12px', color: '#111827', fontWeight: 600 }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <div style={{ width: 8, height: 8, borderRadius: '50%', background: COLORS[idx % COLORS.length] }}></div>
                      {row.name}
                    </div>
                  </td>
                  <td style={{ padding: '12px', color: '#374151' }}>{row.nodes}</td>
                  <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', color: '#374151' }}>{row.latency.toFixed(1)}ms</td>
                  <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', color: '#374151' }}>{row.p99_latency.toFixed(1)}ms</td>
                  <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', color: '#374151' }}>{row.throughput.toFixed(0)}</td>
                  <td style={{ padding: '12px' }}>
                    <span className={`tag ${row.reliability > 99 ? 'tag-green' : 'tag-orange'}`}>{row.reliability.toFixed(2)}%</span>
                  </td>
                  <td style={{ padding: '12px', fontFamily: 'var(--font-mono)', color: '#374151' }}>${row.cost.toFixed(0)}</td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      <div className="grid-2">
        {barMetrics.map((metric) => (
          <div key={metric} className="card">
            <div className="card-header"><h2>{barLabels[metric]}</h2></div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={200}>
                <BarChart data={comparisonData}>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="name" stroke="#d1d5db" fontSize={10} angle={-15} />
                  <YAxis stroke="#d1d5db" fontSize={10} />
                  <Tooltip content={<CustomTooltip />} />
                  <Bar dataKey={metric} fill={COLORS[barMetrics.indexOf(metric)]} radius={[4, 4, 0, 0]} />
                </BarChart>
              </ResponsiveContainer>
            </div>
          </div>
        ))}

        <div className="card">
          <div className="card-header"><h2>Multi-Dimension Comparison</h2></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={250}>
              <RadarChart data={radarMetrics.map((m, i) => {
                const point = { metric: m };
                comparisonData.forEach((arch, idx) => {
                  const values = [
                    Math.max(0, 1 - arch.latency / 500), Math.min(1, arch.throughput / 10000),
                    arch.reliability / 100, arch.fault_tolerance / 100,
                    arch.scalability / 100, Math.max(0, 1 - arch.cost / 10000),
                  ];
                  point[arch.name] = values[i];
                });
                return point;
              })}>
                <PolarGrid stroke="#f3f4f6" />
                <PolarAngleAxis dataKey="metric" tick={{ fill: '#6b7280', fontSize: 10 }} />
                <PolarRadiusAxis domain={[0, 1]} tick={false} />
                {comparisonData.slice(0, 3).map((arch, idx) => (
                  <Radar key={arch.id} name={arch.name} dataKey={arch.name} stroke={COLORS[idx]} fill={COLORS[idx]} fillOpacity={0.06} strokeWidth={2} />
                ))}
                <Legend />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>
    </div>
  );
}
