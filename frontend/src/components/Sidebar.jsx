import React, { useState } from 'react';

const NAV_SECTIONS = [
  {
    label: 'Core',
    items: [
      { id: 'dashboard', icon: '📊', label: 'Dashboard' },
      { id: 'constraints', icon: '⚙️', label: 'Constraints' },
      { id: 'architectures', icon: '🏗️', label: 'Architectures' },
      { id: 'graph', icon: '🔗', label: 'Graph View' },
    ],
  },
  {
    label: 'AI Engine',
    items: [
      { id: 'training', icon: '🧠', label: 'RL Training' },
      { id: 'simulator', icon: '🧪', label: 'Simulator' },
      { id: 'comparison', icon: '📈', label: 'Comparison' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'deployment', icon: '🚀', label: 'Deployment' },
      { id: 'monitoring', icon: '📡', label: 'Monitoring' },
      { id: 'explainability', icon: '💡', label: 'Explainability' },
    ],
  },
];

export default function Sidebar({ activePanel, onPanelChange }) {
  const [collapsed, setCollapsed] = useState(false);

  return (
    <div className={`sidebar ${collapsed ? 'collapsed' : ''}`}>
      <div className="sidebar-header">
        <div className="sidebar-logo">⚡</div>
        <div>
          <div className="sidebar-title">InfraOptimizer</div>
          <div className="sidebar-subtitle">GNN + RL Platform</div>
        </div>
      </div>

      <nav className="sidebar-nav">
        {NAV_SECTIONS.map((section) => (
          <div key={section.label} className="nav-section">
            <div className="nav-section-label">{section.label}</div>
            {section.items.map((item) => (
              <div
                key={item.id}
                className={`nav-item ${activePanel === item.id ? 'active' : ''}`}
                onClick={() => onPanelChange(item.id)}
              >
                <span className="nav-icon">{item.icon}</span>
                <span className="nav-label">{item.label}</span>
              </div>
            ))}
          </div>
        ))}
      </nav>

      <div className="sidebar-footer">
        <button
          className="sidebar-toggle"
          onClick={() => setCollapsed(!collapsed)}
        >
          <span>{collapsed ? '→' : '←'}</span>
          {!collapsed && <span>Collapse</span>}
        </button>
      </div>
    </div>
  );
}
