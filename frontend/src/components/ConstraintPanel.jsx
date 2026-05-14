import React, { useState } from 'react';

const DEFAULT_CONSTRAINTS = {
  expected_users: 10000,
  expected_rps: 5000,
  max_latency_ms: 200,
  budget_monthly_usd: 5000,
  min_reliability: 0.999,
  scalability_factor: 2.0,
  region: 'us-east-1',
  compliance: [],
};

export default function ConstraintPanel({ onGenerate, loading }) {
  const [constraints, setConstraints] = useState(DEFAULT_CONSTRAINTS);
  const [numCandidates, setNumCandidates] = useState(3);

  const updateField = (field, value) => {
    setConstraints((prev) => ({ ...prev, [field]: value }));
  };

  const handleSubmit = (e) => {
    e.preventDefault();
    onGenerate(constraints, numCandidates);
  };

  const presets = {
    startup: { expected_users: 1000, expected_rps: 500, max_latency_ms: 300, budget_monthly_usd: 1000, min_reliability: 0.99, scalability_factor: 3.0 },
    production: { expected_users: 50000, expected_rps: 10000, max_latency_ms: 100, budget_monthly_usd: 10000, min_reliability: 0.999, scalability_factor: 2.0 },
    enterprise: { expected_users: 500000, expected_rps: 50000, max_latency_ms: 50, budget_monthly_usd: 50000, min_reliability: 0.9999, scalability_factor: 5.0 },
  };

  return (
    <div className="card">
      <div className="card-header">
        <h2>⚙️ Infrastructure Constraints</h2>
        <span className="badge">Configure</span>
      </div>
      <div className="card-body">
        {/* Presets */}
        <div style={{ marginBottom: 'var(--space-5)', display: 'flex', gap: 'var(--space-2)' }}>
          {Object.entries(presets).map(([name, preset]) => (
            <button
              key={name}
              className="btn btn-secondary btn-sm"
              onClick={() => setConstraints({ ...constraints, ...preset, region: constraints.region, compliance: constraints.compliance })}
            >
              {name.charAt(0).toUpperCase() + name.slice(1)}
            </button>
          ))}
        </div>

        <form onSubmit={handleSubmit}>
          <div className="grid-2">
            <div className="form-group">
              <label className="form-label">Expected Concurrent Users</label>
              <input
                className="form-input"
                type="number"
                value={constraints.expected_users}
                onChange={(e) => updateField('expected_users', parseInt(e.target.value) || 0)}
                min="1"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Expected Requests/sec</label>
              <input
                className="form-input"
                type="number"
                value={constraints.expected_rps}
                onChange={(e) => updateField('expected_rps', parseFloat(e.target.value) || 0)}
                min="1"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Max Latency (ms)</label>
              <input
                className="form-input"
                type="number"
                value={constraints.max_latency_ms}
                onChange={(e) => updateField('max_latency_ms', parseFloat(e.target.value) || 0)}
                min="1"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Monthly Budget (USD)</label>
              <input
                className="form-input"
                type="number"
                value={constraints.budget_monthly_usd}
                onChange={(e) => updateField('budget_monthly_usd', parseFloat(e.target.value) || 0)}
                min="0"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Min Reliability (0-1)</label>
              <input
                className="form-input"
                type="number"
                value={constraints.min_reliability}
                onChange={(e) => updateField('min_reliability', parseFloat(e.target.value) || 0)}
                step="0.001"
                min="0"
                max="1"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Scalability Factor (x)</label>
              <input
                className="form-input"
                type="number"
                value={constraints.scalability_factor}
                onChange={(e) => updateField('scalability_factor', parseFloat(e.target.value) || 0)}
                step="0.5"
                min="1"
              />
            </div>

            <div className="form-group">
              <label className="form-label">Region</label>
              <select
                className="form-input form-select"
                value={constraints.region}
                onChange={(e) => updateField('region', e.target.value)}
              >
                <option value="us-east-1">US East (N. Virginia)</option>
                <option value="us-west-2">US West (Oregon)</option>
                <option value="eu-west-1">EU (Ireland)</option>
                <option value="ap-southeast-1">Asia Pacific (Singapore)</option>
              </select>
            </div>

            <div className="form-group">
              <label className="form-label">Architecture Candidates</label>
              <input
                className="form-input"
                type="number"
                value={numCandidates}
                onChange={(e) => setNumCandidates(parseInt(e.target.value) || 1)}
                min="1"
                max="10"
              />
            </div>
          </div>

          <div style={{ display: 'flex', gap: 'var(--space-3)', marginTop: 'var(--space-5)' }}>
            <button type="submit" className="btn btn-primary" disabled={loading}>
              {loading ? (
                <span className="loading-spinner">
                  <span className="spinner"></span> Generating...
                </span>
              ) : (
                '🏗️ Generate Architectures'
              )}
            </button>
            <button
              type="button"
              className="btn btn-secondary"
              onClick={() => setConstraints(DEFAULT_CONSTRAINTS)}
            >
              Reset
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
