import React from 'react';

export default function ExplainabilityPanel({ explanations, improvements }) {
  if (!explanations || explanations.length === 0) {
    return (
      <div className="card">
        <div className="card-header"><h2>Explainability</h2></div>
        <div className="empty-state">
          <div className="empty-icon" style={{ fontSize: 0 }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#f59e0b" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.45 }}>
              <circle cx="12" cy="12" r="10"/>
              <line x1="12" y1="8" x2="12" y2="12"/>
              <line x1="12" y1="16" x2="12.01" y2="16"/>
            </svg>
          </div>
          <h3>No Explanations Yet</h3>
          <p>Run RL optimization to see why architectural decisions were made.</p>
        </div>
      </div>
    );
  }

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {improvements && (
        <div className="card">
          <div className="card-header">
            <h2>Optimization Results</h2>
            <span className="tag tag-green">Completed</span>
          </div>
          <div className="card-body">
            <div className="stats-grid">
              <div className="stat-card">
                <div className="stat-icon green">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
                  </svg>
                </div>
                <div className="stat-value">
                  {improvements.latency_reduction_pct > 0 ? '-' : '+'}{Math.abs(improvements.latency_reduction_pct).toFixed(1)}%
                </div>
                <div className="stat-label">Latency Change</div>
                <div className={`stat-change ${improvements.latency_reduction_pct > 0 ? 'positive' : 'negative'}`}>
                  {improvements.latency_reduction_pct > 0 ? 'Reduced' : 'Increased'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon orange">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <line x1="12" y1="1" x2="12" y2="23"/><path d="M17 5H9.5a3.5 3.5 0 0 0 0 7h5a3.5 3.5 0 0 1 0 7H6"/>
                  </svg>
                </div>
                <div className="stat-value">
                  {improvements.cost_change_pct > 0 ? '+' : ''}{improvements.cost_change_pct.toFixed(1)}%
                </div>
                <div className="stat-label">Cost Change</div>
                <div className={`stat-change ${improvements.cost_change_pct <= 0 ? 'positive' : 'negative'}`}>
                  {improvements.cost_change_pct <= 0 ? 'Savings' : 'Increase'}
                </div>
              </div>
              <div className="stat-card">
                <div className="stat-icon cyan">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12"/>
                  </svg>
                </div>
                <div className="stat-value">
                  {improvements.reliability_improvement >= 0 ? '+' : ''}{(improvements.reliability_improvement * 100).toFixed(3)}%
                </div>
                <div className="stat-label">Reliability Delta</div>
              </div>
              <div className="stat-card">
                <div className="stat-icon purple">
                  <svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="23 6 13.5 15.5 8.5 10.5 1 18"/><polyline points="17 6 23 6 23 12"/>
                  </svg>
                </div>
                <div className="stat-value">
                  {improvements.scalability_improvement >= 0 ? '+' : ''}{(improvements.scalability_improvement * 100).toFixed(1)}%
                </div>
                <div className="stat-label">Scalability Delta</div>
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
                Reward: <span style={{ color: exp.reward >= 0 ? 'var(--color-accent-green)' : 'var(--color-accent-red)' }}>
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
