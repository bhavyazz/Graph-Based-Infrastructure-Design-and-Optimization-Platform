import React, { useState } from 'react';

const NAV_SECTIONS = [
  {
    label: 'Core',
    items: [
      { id: 'dashboard', label: 'Dashboard' },
      { id: 'constraints', label: 'Constraints' },
      { id: 'architectures', label: 'Architectures' },
      { id: 'graph', label: 'Graph View' },
    ],
  },
  {
    label: 'AI Engine',
    items: [
      { id: 'training', label: 'RL Training' },
      { id: 'simulator', label: 'Simulator' },
      { id: 'comparison', label: 'Comparison' },
    ],
  },
  {
    label: 'Operations',
    items: [
      { id: 'deployment', label: 'Deployment' },
      { id: 'monitoring', label: 'Monitoring' },
      { id: 'explainability', label: 'Explainability' },
    ],
  },
];

export default function Sidebar({ activePanel, onPanelChange }) {
  return (
    <div className="sidebar">
      <div className="sidebar-header">
        <div className="sidebar-logo">IO</div>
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
                <span className="nav-label">{item.label}</span>
              </div>
            ))}
          </div>
        ))}
      </nav>
    </div>
  );
}
