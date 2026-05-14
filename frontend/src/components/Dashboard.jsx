import React, { useState, useEffect } from 'react';
import * as api from '../api';

export default function Dashboard({ architectures, simResults, trainingSession }) {
  const [serverStatus, setServerStatus] = useState('checking');

  useEffect(() => {
    api.checkHealth()
      .then(() => setServerStatus('connected'))
      .catch(() => setServerStatus('disconnected'));
  }, []);

  const totalNodes = architectures.reduce((sum, a) => sum + (a.nodes?.length || 0), 0);
  const totalEdges = architectures.reduce((sum, a) => sum + (a.edges?.length || 0), 0);
  const latestSim = Object.values(simResults || {})[0];

  return (
    <div>
      <div className="page-header">
        <h1>Infrastructure Optimization Platform</h1>
        <p>
          Graph-Based Architecture Design with GNN Embeddings & Multi-Objective RL
          <span style={{
            marginLeft: '12px',
            display: 'inline-flex',
            alignItems: 'center',
            gap: '6px',
            fontSize: 'var(--font-size-xs)',
            color: serverStatus === 'connected' ? 'var(--color-accent-green)' : 'var(--color-accent-red)',
          }}>
            <span style={{
              width: 8, height: 8, borderRadius: '50%',
              background: serverStatus === 'connected' ? 'var(--color-accent-green)' : 'var(--color-accent-red)',
              animation: serverStatus === 'connected' ? 'none' : 'pulse 2s infinite',
            }}></span>
            {serverStatus === 'connected' ? 'Backend Connected' :
             serverStatus === 'checking' ? 'Connecting...' : 'Backend Offline'}
          </span>
        </p>
      </div>

      {/* Quick Stats */}
      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon blue">🏗️</div>
          <div className="stat-value">{architectures.length}</div>
          <div className="stat-label">Architectures</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon purple">🔗</div>
          <div className="stat-value">{totalNodes}</div>
          <div className="stat-label">Total Nodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon cyan">📡</div>
          <div className="stat-value">{totalEdges}</div>
          <div className="stat-label">Total Edges</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon green">🧠</div>
          <div className="stat-value">{trainingSession ? '✓' : '—'}</div>
          <div className="stat-label">RL Training</div>
        </div>
      </div>

      <div className="grid-2">
        {/* System Overview */}
        <div className="card">
          <div className="card-header">
            <h2>🔬 System Overview</h2>
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
              {[
                { label: 'Graph Generator', desc: 'Generates valid architectures from constraints', icon: '🏗️', status: 'active' },
                { label: 'GNN Encoder', desc: 'Graph Neural Network embeddings (GCN/GAT/SAGE)', icon: '🧬', status: 'active' },
                { label: 'RL Optimizer', desc: 'Multi-objective reinforcement learning', icon: '🧠', status: 'active' },
                { label: 'Simulator', desc: 'Distributed system performance estimation', icon: '🧪', status: 'active' },
                { label: 'Deployment', desc: 'Canary deployment with auto-rollback', icon: '🚀', status: 'ready' },
                { label: 'Monitoring', desc: 'Prometheus + Grafana metrics pipeline', icon: '📡', status: 'ready' },
                { label: 'Calibration', desc: 'Simulator-reality feedback loop', icon: '🔄', status: 'ready' },
              ].map((item) => (
                <div key={item.label} style={{
                  display: 'flex', alignItems: 'center', gap: 'var(--space-3)',
                  padding: 'var(--space-3)', background: 'var(--color-bg-input)',
                  borderRadius: 'var(--radius-md)',
                }}>
                  <span style={{ fontSize: '1.2rem' }}>{item.icon}</span>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: 'var(--font-size-sm)', fontWeight: 600, color: 'var(--color-text-primary)' }}>
                      {item.label}
                    </div>
                    <div style={{ fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)' }}>
                      {item.desc}
                    </div>
                  </div>
                  <span className={`tag ${item.status === 'active' ? 'tag-green' : 'tag-blue'}`}>
                    {item.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Latest Simulation */}
        <div className="card">
          <div className="card-header">
            <h2>📊 Latest Metrics</h2>
          </div>
          <div className="card-body">
            {latestSim ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-3)' }}>
                {[
                  { label: 'Avg Latency', value: `${latestSim.avg_latency_ms?.toFixed(1)}ms`, color: 'var(--color-accent-blue)' },
                  { label: 'P99 Latency', value: `${latestSim.p99_latency_ms?.toFixed(1)}ms`, color: 'var(--color-accent-purple)' },
                  { label: 'Throughput', value: `${latestSim.throughput_rps?.toFixed(0)} RPS`, color: 'var(--color-accent-cyan)' },
                  { label: 'Reliability', value: `${(latestSim.reliability * 100)?.toFixed(2)}%`, color: 'var(--color-accent-green)' },
                  { label: 'Monthly Cost', value: `$${latestSim.total_cost_monthly?.toFixed(0)}`, color: 'var(--color-accent-orange)' },
                ].map((m) => (
                  <div key={m.label} style={{
                    display: 'flex', justifyContent: 'space-between',
                    padding: 'var(--space-3)', background: 'var(--color-bg-input)',
                    borderRadius: 'var(--radius-md)',
                  }}>
                    <span style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)' }}>{m.label}</span>
                    <span style={{ color: m.color, fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state" style={{ padding: 'var(--space-8)' }}>
                <div className="empty-icon">📊</div>
                <h3>No Simulation Data</h3>
                <p>Generate and simulate an architecture to see metrics here.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Research Methodology */}
      <div className="card" style={{ marginTop: 'var(--space-6)' }}>
        <div className="card-header">
          <h2>🔬 Research Methodology</h2>
        </div>
        <div className="card-body">
          <div style={{
            display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(250px, 1fr))',
            gap: 'var(--space-4)',
          }}>
            {[
              { step: '1', title: 'Constraint Input', desc: 'User defines traffic, latency, budget, and reliability requirements' },
              { step: '2', title: 'Graph Generation', desc: 'Rule-based heuristics generate valid architecture graph candidates' },
              { step: '3', title: 'GNN Encoding', desc: 'Graph Neural Networks extract topology-aware embeddings' },
              { step: '4', title: 'RL Optimization', desc: 'Multi-objective RL agent iteratively improves architectures' },
              { step: '5', title: 'Simulation', desc: 'Distributed system simulator evaluates performance metrics' },
              { step: '6', title: 'Calibration', desc: 'Real-world feedback updates simulator for continuous improvement' },
            ].map((item) => (
              <div key={item.step} style={{
                padding: 'var(--space-4)', background: 'var(--color-bg-input)',
                borderRadius: 'var(--radius-md)', position: 'relative',
              }}>
                <div style={{
                  position: 'absolute', top: '-8px', left: '12px',
                  background: 'var(--gradient-primary)', color: 'white',
                  width: '24px', height: '24px', borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '12px', fontWeight: 700,
                }}>{item.step}</div>
                <div style={{
                  fontSize: 'var(--font-size-sm)', fontWeight: 600,
                  color: 'var(--color-text-primary)', marginTop: 'var(--space-2)',
                  marginBottom: 'var(--space-1)',
                }}>{item.title}</div>
                <div style={{
                  fontSize: 'var(--font-size-xs)', color: 'var(--color-text-muted)',
                  lineHeight: 'var(--line-height-relaxed)',
                }}>{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
