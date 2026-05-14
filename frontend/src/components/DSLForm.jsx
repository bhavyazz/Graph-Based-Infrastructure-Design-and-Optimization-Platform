import { useState } from 'react';

const DEFAULT_YAML = `version: "1"
name: "my-platform"
description: "High-throughput API platform"

service_count: 5
workload_type: "ecommerce"
communication_intensity: "high"

traffic:
  profile: "flash_sale"
  expected_users: 50000
  expected_rps: 15000
  peak_rps_multiplier: 5.0
  ramp_up_seconds: 60

nfr:
  latency_target_p99_ms: 200
  budget_monthly_usd: 8000
  min_reliability: 0.9995
  scalability_goal: 3.0
  region: "us-east-1"

compliance:
  - "pci-dss"

objective_weights:
  latency: 0.30
  throughput: 0.25
  cost: 0.20
  fault_tolerance: 0.15
  scalability: 0.10

rl:
  max_episodes: 50
  seed: 42
`;

export default function DSLForm({ onSubmit, loading = false }) {
  const [yaml, setYaml] = useState(DEFAULT_YAML);
  const [error, setError] = useState(null);
  const [useRealBackend, setUseRealBackend] = useState(false);

  const handleSubmit = async () => {
    setError(null);
    try {
      // Parse YAML client-side for quick validation feedback
      const resp = await fetch('/api/design/', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          constraints: _yamlToConstraints(yaml),
          max_episodes: _extractField(yaml, 'max_episodes', 50),
          seed: _extractField(yaml, 'seed', 42),
          use_real_backend: useRealBackend,
        }),
      });
      if (!resp.ok) {
        const err = await resp.json().catch(() => ({}));
        throw new Error(err.detail || `HTTP ${resp.status}`);
      }
      const data = await resp.json();
      onSubmit?.(data.id);
    } catch (err) {
      setError(err.message);
    }
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>Constraint DSL</h2>
        <span className="tag tag-blue">YAML</span>
      </div>
      <div className="card-body">
        <p style={{ fontSize: 13, color: 'var(--color-text-secondary)', marginBottom: 12 }}>
          Define infrastructure requirements in structured YAML. The AI will generate and
          optimize architectures to satisfy these constraints.
        </p>

        <textarea
          value={yaml}
          onChange={(e) => setYaml(e.target.value)}
          style={{
            width: '100%',
            minHeight: 360,
            background: '#f9fafb',
            color: '#111827',
            border: '1px solid #e5e7eb',
            borderRadius: 12,
            padding: 16,
            fontFamily: 'var(--font-mono)',
            fontSize: 13,
            lineHeight: 1.6,
            resize: 'vertical',
            outline: 'none',
            transition: 'border-color 150ms ease',
          }}
          onFocus={(e) => e.target.style.borderColor = '#111827'}
          onBlur={(e) => e.target.style.borderColor = '#e5e7eb'}
        />

        {error && (
          <div style={{
            background: '#fef2f2',
            border: '1px solid #fecaca',
            borderRadius: 10,
            padding: '10px 14px',
            fontSize: 12,
            color: '#991b1b',
            marginTop: 10,
            fontWeight: 500,
          }}>
            {error}
          </div>
        )}

        <div style={{ display: 'flex', alignItems: 'center', gap: 16, marginTop: 16 }}>
          <label style={{ display: 'flex', alignItems: 'center', gap: 8, fontSize: 13, cursor: 'pointer' }}>
            <input
              type="checkbox"
              checked={useRealBackend}
              onChange={(e) => setUseRealBackend(e.target.checked)}
            />
            Use real backend (slower, more accurate)
          </label>

          <button
            className="btn btn-primary"
            onClick={handleSubmit}
            disabled={loading}
            style={{ marginLeft: 'auto' }}
          >
            {loading ? (
              <span className="loading-spinner"><span className="spinner"></span> Submitting...</span>
            ) : 'Submit Design'}
          </button>
        </div>
      </div>
    </div>
  );
}

// ── Helpers ────────────────────────────────────────────────────────────────────
function _extractField(yaml, field, fallback) {
  const m = yaml.match(new RegExp(`${field}:\\s*([\\d.]+)`));
  return m ? Number(m[1]) : fallback;
}

function _yamlToConstraints(yaml) {
  // Minimal YAML to constraints mapping without a parser library
  const num = (key, def) => {
    const m = yaml.match(new RegExp(`${key}:\\s*([\\d.]+)`));
    return m ? Number(m[1]) : def;
  };
  const str = (key, def) => {
    const m = yaml.match(new RegExp(`${key}:\\s*"?([\\w-]+)"?`));
    return m ? m[1] : def;
  };
  const arr = (key) => {
    const m = yaml.match(new RegExp(`${key}:\\s*\\n((?:\\s+-[^\\n]+\\n?)*)`));
    if (!m) return [];
    return m[1].trim().split('\n').map((s) => s.replace(/^\s*-\s*"?/, '').replace(/"?$/, '').trim()).filter(Boolean);
  };

  return {
    expected_users:     num('expected_users', 10000),
    expected_rps:       num('expected_rps', 5000),
    max_latency_ms:     num('latency_target_p99_ms', 200),
    budget_monthly_usd: num('budget_monthly_usd', 5000),
    min_reliability:    num('min_reliability', 0.999),
    scalability_factor: num('scalability_goal', 2.0),
    region:             str('region', 'us-east-1'),
    compliance:         arr('compliance'),
  };
}
