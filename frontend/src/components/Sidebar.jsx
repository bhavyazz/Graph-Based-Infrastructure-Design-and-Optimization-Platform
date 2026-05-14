import React from 'react';

const STAGES = [
  { id: 0, label: 'Define',    icon: '⊞', desc: 'Constraints' },
  { id: 1, label: 'Generate',  icon: '◈', desc: 'Candidates' },
  { id: 2, label: 'Optimize',  icon: '◉', desc: 'RL Training' },
  { id: 3, label: 'Test',      icon: '▶', desc: 'Load Test' },
  { id: 4, label: 'Validate',  icon: '◇', desc: 'Compare' },
];

export default function Sidebar({ stage, stageCompleted, onStageChange }) {
  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo">IO</div>
        <div>
          <div className="sidebar-title">InfraOptimizer</div>
          <div className="sidebar-subtitle">GNN + RL Pipeline</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        <div className="nav-section-label">Pipeline Stages</div>
        {STAGES.map((s) => {
          const isDone = stageCompleted[s.id];
          const isActive = stage === s.id;
          const isLocked = s.id > 0 && !stageCompleted[s.id - 1] && !isActive;

          return (
            <div
              key={s.id}
              className={`nav-item ${isActive ? 'active' : ''} ${isDone ? 'done' : ''} ${isLocked ? 'locked' : ''}`}
              onClick={() => !isLocked && onStageChange(s.id)}
              style={{ opacity: isLocked ? 0.4 : 1, pointerEvents: isLocked ? 'none' : 'auto' }}
            >
              <div className="stage-indicator">
                {isDone ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <span className="stage-number">{s.id + 1}</span>
                )}
              </div>
              <div className="stage-text">
                <span className="nav-label">{s.label}</span>
                <span className="stage-desc">{s.desc}</span>
              </div>
            </div>
          );
        })}

        <div className="nav-section-label" style={{ marginTop: 24 }}>Quick Links</div>
        <a className="nav-item" href="http://localhost:9090" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
          <span className="nav-icon-badge" style={{ fontSize: '0.72rem' }}>◎</span>
          <span className="nav-label">Prometheus</span>
        </a>
        <a className="nav-item" href="http://localhost:3001" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
          <span className="nav-icon-badge" style={{ fontSize: '0.72rem' }}>◎</span>
          <span className="nav-label">Grafana</span>
        </a>
        <a className="nav-item" href="http://localhost:8089" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
          <span className="nav-icon-badge" style={{ fontSize: '0.72rem' }}>◎</span>
          <span className="nav-label">Locust</span>
        </a>
        <a className="nav-item" href="http://localhost:16686" target="_blank" rel="noopener noreferrer" style={{ textDecoration: 'none' }}>
          <span className="nav-icon-badge" style={{ fontSize: '0.72rem' }}>◎</span>
          <span className="nav-label">Jaeger</span>
        </a>
      </nav>

      <div className="sidebar-footer">
        <div style={{
          fontSize: '0.65rem', color: '#9ca3af', textAlign: 'center',
          fontFamily: 'var(--font-mono)', fontWeight: 500,
        }}>
          Stage {stage + 1} of 5
        </div>
        <div className="pipeline-progress">
          <div className="pipeline-progress-fill" style={{ width: `${((stage + (stageCompleted[stage] ? 1 : 0)) / 5) * 100}%` }} />
        </div>
      </div>
    </div>
  );
}
