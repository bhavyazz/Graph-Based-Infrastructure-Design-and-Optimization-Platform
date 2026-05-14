import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip, Legend, ReferenceLine, ResponsiveContainer
} from 'recharts';

const SCENARIO_LABELS = {
  load_2x:          '2× Load',
  load_5x:          '5× Load',
  kill_random_node: 'Kill Random Node',
  drop_db_replica:  'Drop DB Replica',
  halve_budget:     'Half Budget',
};

function DeltaBar({ deltas = {} }) {
  const data = Object.entries(deltas).map(([k, v]) => ({
    metric: k.replace(/_/g, ' ').replace('ms', ' ms').replace('rps', ' rps'),
    delta: typeof v === 'number' ? parseFloat(v.toFixed(2)) : 0,
  }));

  return (
    <ResponsiveContainer width="100%" height={140}>
      <BarChart data={data} margin={{ top: 5, right: 10, bottom: 20, left: 0 }}>
        <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
        <XAxis dataKey="metric" tick={{ fontSize: 10, fill: '#6b7280' }} stroke="#e5e7eb" />
        <YAxis tick={{ fontSize: 10, fill: '#6b7280' }} stroke="#e5e7eb" />
        <Tooltip
          contentStyle={{ background: '#ffffff', border: '1px solid #e5e7eb', fontSize: 11, borderRadius: 10, boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}
        />
        <ReferenceLine y={0} stroke="#e5e7eb" />
        <Bar
          dataKey="delta"
          fill="#6366f1"
          radius={[4, 4, 0, 0]}
          name="Delta vs baseline"
        />
      </BarChart>
    </ResponsiveContainer>
  );
}

export default function CounterfactualPanel({ counterfactuals = [] }) {
  if (!counterfactuals.length) {
    return (
      <div className="card">
        <div className="card-header"><h2>Counterfactual Stress Tests</h2></div>
        <div className="empty-state">
          <div className="empty-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/>
              <line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
            </svg>
          </div>
          <h3>No Stress Tests Yet</h3>
          <p>Complete a design optimization to see counterfactual stress test results.</p>
        </div>
      </div>
    );
  }

  const passed = counterfactuals.filter((c) => c.survived).length;

  return (
    <div className="card">
      <div className="card-header">
        <h2>Counterfactual Stress Tests</h2>
        <span className={`tag ${passed === counterfactuals.length ? 'tag-green' : passed === 0 ? 'tag-red' : 'tag-orange'}`}>
          {passed}/{counterfactuals.length} passed
        </span>
      </div>
      <div className="card-body">
        <div className="grid-2" style={{ gap: 14 }}>
          {counterfactuals.map((cf) => (
            <div
              key={cf.scenario}
              style={{
                background: '#f9fafb',
                border: `1px solid ${cf.survived ? '#6ee7b733' : '#fca5a533'}`,
                borderRadius: 12,
                padding: 18,
                transition: 'all 200ms ease',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 10 }}>
                <h3 style={{ fontSize: '0.85rem', fontWeight: 700, margin: 0, color: '#111827' }}>
                  {SCENARIO_LABELS[cf.scenario] || cf.scenario}
                </h3>
                <span className={`tag ${cf.survived ? 'tag-green' : 'tag-red'}`}>
                  {cf.survived ? 'Survived' : 'Degraded'}
                </span>
              </div>

              {cf.notes && (
                <p style={{ fontSize: '0.72rem', color: '#9ca3af', margin: '0 0 10px', lineHeight: 1.5 }}>
                  {cf.notes}
                </p>
              )}

              <DeltaBar deltas={cf.metric_deltas || {}} />

              {/* Key numbers */}
              <div style={{ display: 'flex', gap: 6, marginTop: 8, flexWrap: 'wrap' }}>
                {Object.entries(cf.stress_metrics || {}).slice(0, 3).map(([k, v]) => (
                  <div key={k} style={{
                    background: '#ffffff',
                    borderRadius: 8,
                    padding: '5px 10px',
                    fontSize: '0.68rem',
                    color: '#9ca3af',
                    border: '1px solid #f3f4f6',
                  }}>
                    <span style={{ color: '#111827', fontWeight: 600 }}>
                      {typeof v === 'number' ? v.toFixed(1) : v}
                    </span>{' '}
                    {k.replace(/_/g, ' ').replace('monthly usd', '/mo')}
                  </div>
                ))}
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
