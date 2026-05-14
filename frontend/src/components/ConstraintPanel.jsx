import React, { useState } from 'react';
import useStore from '../store/useStore';

const CONSTRAINT_FIELDS = [
  { key: 'expected_users',     label: 'Expected Users',      min: 100,   max: 500000, step: 100,  format: (v) => v.toLocaleString() },
  { key: 'expected_rps',      label: 'Expected RPS',         min: 100,   max: 100000, step: 100,  format: (v) => v.toLocaleString() },
  { key: 'max_latency_ms',    label: 'Max P99 Latency (ms)', min: 10,    max: 1000,   step: 10,   format: (v) => `${v}ms` },
  { key: 'budget_monthly_usd',label: 'Monthly Budget ($)',   min: 500,   max: 50000,  step: 500,  format: (v) => `$${v.toLocaleString()}` },
  { key: 'min_reliability',   label: 'Min Reliability',      min: 0.99,  max: 0.9999, step: 0.001,format: (v) => `${(v * 100).toFixed(2)}%` },
  { key: 'scalability_factor',label: 'Scalability Factor',   min: 1.0,   max: 10.0,   step: 0.5,  format: (v) => `${v}x` },
];

const REGIONS = [
  { id: 'us-east-1', label: 'US East (Virginia)' },
  { id: 'us-west-2', label: 'US West (Oregon)' },
  { id: 'eu-west-1', label: 'Europe (Ireland)' },
  { id: 'ap-southeast-1', label: 'Asia Pacific (Singapore)' },
  { id: 'ap-south-1', label: 'Asia Pacific (Mumbai)' },
];

const PRESETS = [
  { id: 'starter', label: 'Startup', desc: 'Low traffic, minimal cost', values: { expected_users: 5000, expected_rps: 500, max_latency_ms: 500, budget_monthly_usd: 1500, min_reliability: 0.995, scalability_factor: 2.0 } },
  { id: 'standard', label: 'Standard', desc: 'Mid-scale e-commerce', values: { expected_users: 50000, expected_rps: 15000, max_latency_ms: 200, budget_monthly_usd: 8000, min_reliability: 0.9995, scalability_factor: 3.0 } },
  { id: 'enterprise', label: 'Enterprise', desc: 'High-traffic, strict SLA', values: { expected_users: 500000, expected_rps: 80000, max_latency_ms: 50, budget_monthly_usd: 40000, min_reliability: 0.9999, scalability_factor: 8.0 } },
  { id: 'flash_sale', label: 'Flash Sale', desc: 'Spike-heavy, burst traffic', values: { expected_users: 200000, expected_rps: 60000, max_latency_ms: 100, budget_monthly_usd: 15000, min_reliability: 0.999, scalability_factor: 10.0 } },
];

const COMPLIANCE_OPTIONS = [
  { id: 'pci-dss', label: 'PCI-DSS', desc: 'Payment card security' },
  { id: 'hipaa', label: 'HIPAA', desc: 'Health data protection' },
  { id: 'soc2', label: 'SOC 2', desc: 'Security & availability' },
  { id: 'gdpr', label: 'GDPR', desc: 'EU data privacy' },
];

const OBJECTIVE_WEIGHTS = [
  { key: 'latency', label: 'Latency', color: '#f59e0b', default: 0.30 },
  { key: 'throughput', label: 'Throughput', color: '#3b82f6', default: 0.25 },
  { key: 'cost', label: 'Cost', color: '#10b981', default: 0.20 },
  { key: 'fault_tolerance', label: 'Fault Tolerance', color: '#8b5cf6', default: 0.15 },
  { key: 'scalability', label: 'Scalability', color: '#ef4444', default: 0.10 },
];

export default function ConstraintPanel() {
  const constraints = useStore((s) => s.constraints);
  const updateConstraint = useStore((s) => s.updateConstraint);
  const generateCandidates = useStore((s) => s.generateCandidates);
  const generatingCandidates = useStore((s) => s.generatingCandidates);
  const advanceStage = useStore((s) => s.advanceStage);
  const [yamlView, setYamlView] = useState(false);
  const [activePreset, setActivePreset] = useState('standard');
  const [weights, setWeights] = useState(Object.fromEntries(OBJECTIVE_WEIGHTS.map(w => [w.key, w.default])));

  const applyPreset = (preset) => {
    setActivePreset(preset.id);
    Object.entries(preset.values).forEach(([key, val]) => updateConstraint(key, val));
  };

  const handleGenerate = async () => {
    await generateCandidates();
    advanceStage();
  };

  const toggleCompliance = (id) => {
    const current = constraints.compliance || [];
    const next = current.includes(id) ? current.filter(c => c !== id) : [...current, id];
    updateConstraint('compliance', next);
  };

  const complexityScore = Math.min(100, Math.round(
    (constraints.expected_users / 500000) * 25 +
    (constraints.expected_rps / 100000) * 25 +
    ((1000 - constraints.max_latency_ms) / 1000) * 20 +
    (constraints.min_reliability > 0.999 ? 15 : constraints.min_reliability > 0.995 ? 8 : 3) +
    (constraints.scalability_factor / 10) * 15
  ));

  const yamlPreview = `# InfraOptimizer Constraint Specification
workload_type: "ecommerce"
preset: "${activePreset}"

traffic:
  expected_users: ${constraints.expected_users}
  expected_rps: ${constraints.expected_rps}

nfr:
  latency_target_p99_ms: ${constraints.max_latency_ms}
  budget_monthly_usd: ${constraints.budget_monthly_usd}
  min_reliability: ${constraints.min_reliability}
  scalability_goal: ${constraints.scalability_factor}
  region: "${constraints.region}"
  compliance: [${(constraints.compliance || []).map(c => `"${c}"`).join(', ')}]

objective_weights:
${OBJECTIVE_WEIGHTS.map(w => `  ${w.key}: ${weights[w.key].toFixed(2)}`).join('\n')}

rl:
  algorithm: "PPO"
  max_episodes: 50
  gnn_encoder: "GATv2"
  reward_fn: "multi_objective_weighted"
  seed: 42`;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="stage-badge">1</div>
          <div>
            <h1>Define Infrastructure Requirements</h1>
            <p>Configure traffic, budget, and reliability constraints. Choose a preset or customize manually.</p>
          </div>
        </div>
      </div>

      {/* Presets */}
      <div style={{ display: 'flex', gap: 12, marginBottom: 24 }}>
        {PRESETS.map(p => (
          <div key={p.id}
            style={{
              flex: 1, padding: '16px 18px', borderRadius: 12, cursor: 'pointer',
              border: activePreset === p.id ? '2px solid #111827' : '1px solid #e5e7eb',
              background: activePreset === p.id ? '#f9fafb' : '#fff',
              transition: 'all 150ms',
            }}
            onClick={() => applyPreset(p)}
          >
            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827', marginBottom: 4 }}>{p.label}</div>
            <div style={{ fontSize: '0.65rem', color: '#9ca3af', lineHeight: 1.4 }}>{p.desc}</div>
          </div>
        ))}
      </div>

      <div className="grid-2" style={{ gap: 24 }}>
        {/* Left: Constraints */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2>Performance Constraints</h2>
              <button className="btn btn-sm btn-secondary" onClick={() => setYamlView(!yamlView)}>
                {yamlView ? 'Sliders' : 'YAML Preview'}
              </button>
            </div>
            <div className="card-body">
              {!yamlView ? (
                <div style={{ display: 'flex', flexDirection: 'column', gap: 18 }}>
                  {CONSTRAINT_FIELDS.map((f) => (
                    <div key={f.key}>
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                        <label className="form-label" style={{ margin: 0 }}>{f.label}</label>
                        <span style={{ fontSize: '0.78rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: '#111827' }}>
                          {f.format(constraints[f.key])}
                        </span>
                      </div>
                      <input
                        type="range" min={f.min} max={f.max} step={f.step}
                        value={constraints[f.key]}
                        onChange={(e) => updateConstraint(f.key, Number(e.target.value))}
                        className="constraint-slider"
                      />
                      <div style={{ display: 'flex', justifyContent: 'space-between', marginTop: 2 }}>
                        <span style={{ fontSize: '0.55rem', color: '#d1d5db' }}>{f.format(f.min)}</span>
                        <span style={{ fontSize: '0.55rem', color: '#d1d5db' }}>{f.format(f.max)}</span>
                      </div>
                    </div>
                  ))}
                  <div>
                    <label className="form-label">Deployment Region</label>
                    <select className="form-input form-select" value={constraints.region}
                      onChange={(e) => updateConstraint('region', e.target.value)}>
                      {REGIONS.map((r) => <option key={r.id} value={r.id}>{r.label}</option>)}
                    </select>
                  </div>
                </div>
              ) : (
                <textarea readOnly value={yamlPreview} style={{
                  width: '100%', minHeight: 380, background: '#f9fafb',
                  color: '#111827', border: '1px solid #e5e7eb', borderRadius: 10,
                  padding: 16, fontFamily: 'var(--font-mono)', fontSize: 12,
                  lineHeight: 1.6, resize: 'none', outline: 'none',
                }} />
              )}
            </div>
          </div>

          {/* Compliance */}
          <div className="card">
            <div className="card-header"><h2>Compliance Requirements</h2></div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
                {COMPLIANCE_OPTIONS.map(c => {
                  const active = (constraints.compliance || []).includes(c.id);
                  return (
                    <div key={c.id}
                      style={{
                        padding: '10px 14px', borderRadius: 8, cursor: 'pointer',
                        border: active ? '2px solid #111827' : '1px solid #e5e7eb',
                        background: active ? '#f0f9ff' : '#fff',
                        transition: 'all 150ms',
                      }}
                      onClick={() => toggleCompliance(c.id)}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                        <div>
                          <div style={{ fontSize: '0.75rem', fontWeight: 700, color: '#111827' }}>{c.label}</div>
                          <div style={{ fontSize: '0.6rem', color: '#9ca3af', marginTop: 2 }}>{c.desc}</div>
                        </div>
                        <div style={{
                          width: 18, height: 18, borderRadius: 4, flexShrink: 0,
                          border: active ? '2px solid #111827' : '1px solid #d1d5db',
                          background: active ? '#111827' : '#fff',
                          display: 'flex', alignItems: 'center', justifyContent: 'center',
                        }}>
                          {active && <span style={{ color: '#fff', fontSize: '0.65rem', fontWeight: 700 }}>✓</span>}
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          </div>
        </div>

        {/* Right: Summary + Objective Weights */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 20 }}>
          <div className="card">
            <div className="card-header">
              <h2>Workload Profile</h2>
              <span className={`tag ${complexityScore > 70 ? 'tag-red' : complexityScore > 40 ? 'tag-orange' : 'tag-green'}`}>
                Complexity: {complexityScore}/100
              </span>
            </div>
            <div className="card-body">
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 10 }}>
                {[
                  { label: 'Users', value: constraints.expected_users.toLocaleString(), color: '#3b82f6' },
                  { label: 'RPS', value: constraints.expected_rps.toLocaleString(), color: '#8b5cf6' },
                  { label: 'Latency', value: `≤${constraints.max_latency_ms}ms`, color: '#06b6d4' },
                  { label: 'Budget', value: `$${constraints.budget_monthly_usd.toLocaleString()}/mo`, color: '#10b981' },
                  { label: 'Reliability', value: `${(constraints.min_reliability * 100).toFixed(2)}%`, color: '#f59e0b' },
                  { label: 'Scale', value: `${constraints.scalability_factor}x`, color: '#ef4444' },
                ].map((s) => (
                  <div key={s.label} style={{
                    background: '#f9fafb', borderRadius: 10, padding: '12px 14px',
                    borderLeft: `3px solid ${s.color}`,
                  }}>
                    <div style={{ fontSize: '0.6rem', color: '#9ca3af', fontWeight: 600, textTransform: 'uppercase', letterSpacing: '0.5px' }}>{s.label}</div>
                    <div style={{ fontSize: '1rem', fontWeight: 800, color: '#111827', fontFamily: 'var(--font-mono)', marginTop: 4 }}>{s.value}</div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h2>Optimization Weights</h2></div>
            <div className="card-body">
              <div style={{ fontSize: '0.68rem', color: '#9ca3af', marginBottom: 14 }}>
                How the RL agent prioritizes each objective during optimization:
              </div>
              {OBJECTIVE_WEIGHTS.map(w => (
                <div key={w.key} style={{ marginBottom: 12 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#111827' }}>{w.label}</span>
                    <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: w.color }}>
                      {(weights[w.key] * 100).toFixed(0)}%
                    </span>
                  </div>
                  <div style={{ height: 6, background: '#f3f4f6', borderRadius: 3, overflow: 'hidden' }}>
                    <div style={{ height: '100%', width: `${weights[w.key] * 100}%`, background: w.color, borderRadius: 3, transition: 'width 200ms' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          <div className="card">
            <div className="card-header"><h2>AI Pipeline</h2></div>
            <div className="card-body">
              <div className="pipeline-steps-mini">
                {[
                  { label: 'GNN Encode', desc: 'Graph neural network' },
                  { label: 'PPO Optimize', desc: 'Proximal policy opt.' },
                  { label: 'Pareto Rank', desc: 'Multi-objective' },
                  { label: 'Stress Test', desc: 'Locust + Prometheus' },
                  { label: 'Validate', desc: 'Sim vs real' },
                ].map((step, i) => (
                  <div key={i} className="pipeline-step-mini">
                    <span className="step-dot" />
                    <div>
                      <span style={{ fontSize: '0.68rem', color: '#111827', fontWeight: 600 }}>{step.label}</span>
                      <div style={{ fontSize: '0.55rem', color: '#9ca3af' }}>{step.desc}</div>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>

          <button className="btn btn-primary" onClick={handleGenerate} disabled={generatingCandidates}
            style={{ width: '100%', padding: '14px 24px', fontSize: '0.9rem' }}>
            {generatingCandidates
              ? <span className="loading-spinner"><span className="spinner" /> Generating architectures via GNN...</span>
              : 'Generate Candidate Architectures →'
            }
          </button>
        </div>
      </div>
    </div>
  );
}
