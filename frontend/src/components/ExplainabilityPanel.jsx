import React from 'react';

export default function ExplainabilityPanel({ explanations, improvements }) {
  if (!explanations || explanations.length === 0) {
    return (
      <div className="card">
        <div className="card-header"><h2>Explainability</h2></div>
        <div className="empty-state">
          <div className="empty-icon" style={{ fontSize: '2rem', opacity: 0.15, fontWeight: 900 }}>WHY</div>
          <h3>No Explanations Yet</h3>
          <p>Run RL optimization to see why architectural decisions were made.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      {improvements && (
        <div className="card">
          <div className="card-header">
            <h2>Optimization Results</h2>
            <span className="tag tag-green">Completed</span>
          </div>
          <div className="card-body">
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon green" style={{ fontSize: '0.7rem', fontWeight: 800 }}>LT</div>
                <div className="stat-value">
                  {improvements.latency_reduction_pct > 0 ? '-' : '+'}
                  {Math.abs(improvements.latency_reduction_pct).toFixed(1)}%
                </div>
                <div className="stat-label">Latency Change</div>
                <div className={`stat-change ${improvements.latency_reduction_pct > 0 ? 'positive' : 'negative'}`}>
                  {improvements.latency_reduction_pct > 0 ? 'Reduced' : 'Increased'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon orange" style={{ fontSize: '0.7rem', fontWeight: 800 }}>$$</div>
                <div className="stat-value">
                  {improvements.cost_change_pct > 0 ? '+' : ''}
                  {improvements.cost_change_pct.toFixed(1)}%
                </div>
                <div className="stat-label">Cost Change</div>
                <div className={`stat-change ${improvements.cost_change_pct <= 0 ? 'positive' : 'negative'}`}>
                  {improvements.cost_change_pct <= 0 ? 'Savings' : 'Increase'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon cyan" style={{ fontSize: '0.7rem', fontWeight: 800 }}>RL</div>
                <div className="stat-value">
                  {improvements.reliability_improvement >= 0 ? '+' : ''}
                  {(improvements.reliability_improvement * 100).toFixed(3)}%
                </div>
                <div className="stat-label">Reliability</div>
              </div>
              <div className="stat-card">
                <div className="stat-icon purple" style={{ fontSize: '0.7rem', fontWeight: 800 }}>SC</div>
                <div className="stat-value">
                  {improvements.scalability_improvement >= 0 ? '+' : ''}
                  {(improvements.scalability_improvement * 100).toFixed(1)}%
                </div>
                <div className="stat-label">Scalability</div>
              </div>
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header">
          <h2>Decision Explanations</h2>
          <span className="tag tag-blue">{explanations.length} decisions</span>
        </div>
        <div className="card-body">
          {explanations.map((exp, idx) => (
            <div key={idx} className="explanation-item">
              <div className="explanation-action">
                Step {exp.step} — {exp.action?.replace(/_/g, ' ')}
              </div>
              <div className="explanation-text">{exp.explanation}</div>
              <div className="explanation-confidence">
                Reward: <span style={{ color: exp.reward >= 0 ? '#059669' : '#dc2626', fontWeight: 700 }}>
                  {exp.reward?.toFixed(4)}
                </span>
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
