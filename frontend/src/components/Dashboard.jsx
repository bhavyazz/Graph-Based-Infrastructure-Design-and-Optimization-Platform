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
        <p style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
          Graph-Based Architecture Design with GNN Embeddings and Multi-Objective RL
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: '5px',
            fontSize: '0.72rem', fontWeight: 600,
            color: serverStatus === 'connected' ? '#059669' : '#dc2626',
          }}>
            <span style={{
              width: 7, height: 7, borderRadius: '50%',
              background: serverStatus === 'connected' ? '#059669' : '#dc2626',
            }}></span>
            {serverStatus === 'connected' ? 'Backend Connected' :
             serverStatus === 'checking' ? 'Connecting...' : 'Backend Offline'}
          </span>
        </p>
      </div>

      <div className="stats-grid">
        <div className="stat-card">
          <div className="stat-icon blue" style={{ fontSize: '0.7rem', fontWeight: 800 }}>AR</div>
          <div className="stat-value">{architectures.length}</div>
          <div className="stat-label">Architectures</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon purple" style={{ fontSize: '0.7rem', fontWeight: 800 }}>ND</div>
          <div className="stat-value">{totalNodes}</div>
          <div className="stat-label">Total Nodes</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon cyan" style={{ fontSize: '0.7rem', fontWeight: 800 }}>ED</div>
          <div className="stat-value">{totalEdges}</div>
          <div className="stat-label">Total Edges</div>
        </div>
        <div className="stat-card">
          <div className="stat-icon green" style={{ fontSize: '0.7rem', fontWeight: 800 }}>RL</div>
          <div className="stat-value">{trainingSession ? 'Done' : '--'}</div>
          <div className="stat-label">RL Training</div>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header"><h2>System Modules</h2></div>
          <div className="card-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {[
                { label: 'Graph Generator', desc: 'Generates valid architectures from constraints', status: 'active' },
                { label: 'GNN Encoder', desc: 'Graph Neural Network embeddings (GCN/GAT/SAGE)', status: 'active' },
                { label: 'RL Optimizer', desc: 'Multi-objective reinforcement learning', status: 'active' },
                { label: 'Simulator', desc: 'Distributed system performance estimation', status: 'active' },
                { label: 'Deployment', desc: 'Canary deployment with auto-rollback', status: 'ready' },
                { label: 'Monitoring', desc: 'Prometheus + Grafana metrics pipeline', status: 'ready' },
                { label: 'Calibration', desc: 'Simulator-reality feedback loop', status: 'ready' },
              ].map((item) => (
                <div key={item.label} style={{
                  display: 'flex', alignItems: 'center', gap: '12px',
                  padding: '10px 14px', background: '#f9fafb', borderRadius: '10px',
                }}>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827' }}>{item.label}</div>
                    <div style={{ fontSize: '0.7rem', color: '#9ca3af', marginTop: '1px' }}>{item.desc}</div>
                  </div>
                  <span className={`tag ${item.status === 'active' ? 'tag-green' : 'tag-blue'}`}>{item.status}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h2>Latest Metrics</h2></div>
          <div className="card-body">
            {latestSim ? (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                {[
                  { label: 'Avg Latency', value: `${latestSim.avg_latency_ms?.toFixed(1)}ms`, color: '#3b82f6' },
                  { label: 'P99 Latency', value: `${latestSim.p99_latency_ms?.toFixed(1)}ms`, color: '#8b5cf6' },
                  { label: 'Throughput', value: `${latestSim.throughput_rps?.toFixed(0)} RPS`, color: '#06b6d4' },
                  { label: 'Reliability', value: `${(latestSim.reliability * 100)?.toFixed(2)}%`, color: '#059669' },
                  { label: 'Monthly Cost', value: `$${latestSim.total_cost_monthly?.toFixed(0)}`, color: '#d97706' },
                ].map((m) => (
                  <div key={m.label} style={{
                    display: 'flex', justifyContent: 'space-between',
                    padding: '10px 14px', background: '#f9fafb', borderRadius: '10px',
                  }}>
                    <span style={{ color: '#6b7280', fontSize: '0.82rem' }}>{m.label}</span>
                    <span style={{ color: m.color, fontFamily: 'var(--font-mono)', fontWeight: 700, fontSize: '0.85rem' }}>{m.value}</span>
                  </div>
                ))}
              </div>
            ) : (
              <div className="empty-state" style={{ padding: '32px' }}>
                <div className="empty-icon" style={{ fontSize: '1.5rem', opacity: 0.15, fontWeight: 900 }}>DATA</div>
                <h3>No Simulation Data</h3>
                <p>Generate and simulate an architecture to see metrics here.</p>
              </div>
            )}
          </div>
        </div>
      </div>

      <div className="card" style={{ marginTop: '16px' }}>
        <div className="card-header"><h2>Research Methodology</h2></div>
        <div className="card-body">
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '10px' }}>
            {[
              { step: '1', title: 'Constraint Input', desc: 'User defines traffic, latency, budget, and reliability requirements' },
              { step: '2', title: 'Graph Generation', desc: 'Rule-based heuristics generate valid architecture graph candidates' },
              { step: '3', title: 'GNN Encoding', desc: 'Graph Neural Networks extract topology-aware embeddings' },
              { step: '4', title: 'RL Optimization', desc: 'Multi-objective RL agent iteratively improves architectures' },
              { step: '5', title: 'Simulation', desc: 'Distributed system simulator evaluates performance metrics' },
              { step: '6', title: 'Calibration', desc: 'Real-world feedback updates simulator for continuous improvement' },
            ].map((item) => (
              <div key={item.step} style={{
                padding: '16px', background: '#f9fafb', borderRadius: '12px', position: 'relative',
              }}>
                <div style={{
                  position: 'absolute', top: '-6px', left: '12px',
                  background: '#111827', color: 'white',
                  width: '22px', height: '22px', borderRadius: '50%',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '0.68rem', fontWeight: 800,
                }}>{item.step}</div>
                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827', marginTop: '6px', marginBottom: '4px' }}>{item.title}</div>
                <div style={{ fontSize: '0.72rem', color: '#9ca3af', lineHeight: 1.5 }}>{item.desc}</div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
