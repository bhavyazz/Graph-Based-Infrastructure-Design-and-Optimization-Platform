import {
  ScatterChart, Scatter, XAxis, YAxis, ZAxis, CartesianGrid,
  Tooltip, Legend, ResponsiveContainer, ReferenceLine
} from 'recharts';

const COLORS = {
  pareto:    '#6366f1',
  dominated: '#cbd5e1',
  best:      '#10b981',
};

function MetricTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  const d = payload[0].payload;
  return (
    <div style={{
      background: '#ffffff',
      border: '1px solid #e5e7eb',
      borderRadius: 12,
      padding: '12px 16px',
      fontSize: 13,
      boxShadow: '0 4px 16px rgba(0,0,0,0.06)',
    }}>
      <div style={{ fontWeight: 700, marginBottom: 6, color: '#111827' }}>{d.arch_name || d.arch_id}</div>
      <div style={{ color: '#374151' }}>Latency p99: <b>{d.latency?.toFixed(1)} ms</b></div>
      <div style={{ color: '#374151' }}>Monthly cost: <b>${d.cost?.toFixed(0)}</b></div>
      <div style={{ color: '#374151' }}>Reliability: <b>{(d.reliability * 100)?.toFixed(3)}%</b></div>
      <div style={{ color: '#374151' }}>Reward: <b>{d.reward?.toFixed(3)}</b></div>
      {d.pareto && <div style={{ color: '#6366f1', marginTop: 4, fontWeight: 600 }}>Pareto-optimal</div>}
    </div>
  );
}

export default function ParetoChart({ candidates = [], paretoFront = [], constraints = null }) {
  const paretoIds = new Set(paretoFront.map((c) => c.arch_id));

  const points = candidates.map((c) => ({
    arch_id:    c.arch_id,
    arch_name:  c.arch_name,
    latency:    c.metrics?.avg_latency_ms ?? 0,
    cost:       c.metrics?.total_cost_monthly ?? 0,
    reliability:c.metrics?.reliability ?? 0,
    scalability:c.metrics?.scalability_score ?? 0,
    reward:     c.reward ?? 0,
    pareto:     paretoIds.has(c.arch_id),
    size:       paretoIds.has(c.arch_id) ? 120 : 60,
  }));

  const paretoPoints    = points.filter((p) => p.pareto);
  const dominatedPoints = points.filter((p) => !p.pareto);

  return (
    <div className="card">
      <div className="card-header">
        <h2>Pareto Front — Latency vs Cost</h2>
        <span className="tag tag-purple">{paretoPoints.length} non-dominated</span>
      </div>
      <div className="card-body">
        <ResponsiveContainer width="100%" height={340}>
          <ScatterChart margin={{ top: 10, right: 30, bottom: 20, left: 20 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis
              dataKey="latency"
              type="number"
              name="Latency (ms)"
              label={{ value: 'Latency p99 (ms)', position: 'insideBottom', offset: -10, fill: '#6b7280' }}
              tick={{ fill: '#6b7280', fontSize: 12 }}
            />
            <YAxis
              dataKey="cost"
              type="number"
              name="Monthly Cost ($)"
              label={{ value: '$/month', angle: -90, position: 'insideLeft', fill: '#6b7280' }}
              tick={{ fill: '#6b7280', fontSize: 12 }}
            />
            <ZAxis dataKey="size" range={[40, 200]} />
            <Tooltip content={<MetricTooltip />} />
            <Legend wrapperStyle={{ color: '#6b7280', fontSize: 12 }} />

            {constraints?.max_latency_ms && (
              <ReferenceLine
                x={constraints.max_latency_ms}
                stroke="#ef4444"
                strokeDasharray="4 2"
                label={{ value: 'Latency target', fill: '#ef4444', fontSize: 11 }}
              />
            )}
            {constraints?.budget_monthly_usd && (
              <ReferenceLine
                y={constraints.budget_monthly_usd}
                stroke="#f59e0b"
                strokeDasharray="4 2"
                label={{ value: 'Budget', fill: '#f59e0b', fontSize: 11 }}
              />
            )}

            <Scatter
              name="Dominated"
              data={dominatedPoints}
              fill={COLORS.dominated}
              fillOpacity={0.5}
            />
            <Scatter
              name="Pareto-optimal"
              data={paretoPoints}
              fill={COLORS.pareto}
              fillOpacity={0.9}
            />
          </ScatterChart>
        </ResponsiveContainer>

        {paretoPoints.length > 0 && (
          <div style={{ marginTop: 16 }}>
            <h3 style={{ fontSize: '0.78rem', color: '#6b7280', marginBottom: 8, fontWeight: 700 }}>
              Pareto-optimal designs
            </h3>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              {paretoPoints.slice(0, 6).map((p) => (
                <div key={p.arch_id} style={{
                  background: '#f9fafb',
                  border: '1px solid #e5e7eb',
                  borderRadius: 10,
                  padding: '10px 14px',
                  fontSize: 12,
                  minWidth: 140,
                  transition: 'all 200ms ease',
                }}>
                  <div style={{ fontWeight: 600, marginBottom: 4 }}>{p.arch_name || p.arch_id}</div>
                  <div>{p.latency?.toFixed(1)} ms | ${p.cost?.toFixed(0)}</div>
                  <div style={{ color: '#9ca3af' }}>
                    r={p.reward?.toFixed(2)}
                  </div>
                </div>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
