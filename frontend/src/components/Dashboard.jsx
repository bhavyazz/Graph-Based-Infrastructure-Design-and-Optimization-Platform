import React, { useState, useEffect } from 'react';
import { AreaChart, Area, ResponsiveContainer } from 'recharts';
import * as api from '../api';

const MOCK_UP = [2,3,4,3,5,6,5,7,8,7,9,10,9,11,12,11,13,14,13,15].map((v,i)=>({v,i}));
const MOCK_FLAT = Array.from({length:20},(_,i)=>({v:6,i}));

const PIPELINE_STEPS = [
  { num: '01', title: 'Constraint Input',  desc: 'Traffic, latency, budget, reliability NFRs', color: '#3b82f6' },
  { num: '02', title: 'GNN Generation',    desc: 'GraphSAGE + GAT conditional architecture synthesis', color: '#8b5cf6' },
  { num: '03', title: 'PPO Optimization',  desc: 'Action-masked multi-objective reinforcement learning', color: '#06b6d4' },
  { num: '04', title: 'Pareto Ranking',    desc: 'NSGA-II dominance: latency × cost × reliability', color: '#10b981' },
  { num: '05', title: 'Explainability',    desc: 'GNNExplainer subgraph + LLM natural-language rationale', color: '#f59e0b' },
  { num: '06', title: 'Stress Testing',    desc: 'Counterfactual fault injection across 5 scenarios', color: '#ef4444' },
];

const MODULES = [
  { label: 'GNN Generator',    detail: 'GraphSAGE + GAT hybrid conditional encoder', status: 'active', color: '#3b82f6' },
  { label: 'PPO Agent',        detail: 'MaskablePPO with LedgerCallback + SQLite',   status: 'active', color: '#8b5cf6' },
  { label: 'Closed-Form Sim',  detail: 'M/M/c queueing + Monte Carlo fault model',   status: 'active', color: '#06b6d4' },
  { label: 'GNNExplainer',     detail: 'Subgraph attribution + betweenness fallback', status: 'active', color: '#10b981' },
  { label: 'LLM Justifier',    detail: 'claude-haiku-4-5 + heuristic fallback mode', status: 'ready',  color: '#f59e0b' },
  { label: 'Deployer',         detail: 'Docker Compose + Locust headless load test',  status: 'ready',  color: '#ec4899' },
  { label: 'NSGA-II Baseline', detail: 'Pop 50 × 50 gen comparison harness',          status: 'ready',  color: '#6366f1' },
  { label: 'pgvector Cache',   detail: 'Cosine-similarity architecture dedup store',  status: 'ready',  color: '#14b8a6' },
];

function Sparkline({ data, color }) {
  const id = `sg${color.replace('#', '')}`;
  return (
    <ResponsiveContainer width="100%" height={56}>
      <AreaChart data={data} margin={{ top: 0, right: 0, bottom: 0, left: 0 }}>
        <defs>
          <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
            <stop offset="0%" stopColor={color} stopOpacity={0.30} />
            <stop offset="100%" stopColor={color} stopOpacity={0} />
          </linearGradient>
        </defs>
        <Area
          type="monotone" dataKey="v"
          stroke={color} strokeWidth={2}
          fill={`url(#${id})`}
          dot={false} isAnimationActive={false}
        />
      </AreaChart>
    </ResponsiveContainer>
  );
}

function MetricBar({ label, value, color, pct }) {
  return (
    <div style={{ marginBottom: 14 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6, alignItems: 'baseline' }}>
        <span style={{ fontSize: 13, color: '#6b7280', fontWeight: 500 }}>{label}</span>
        <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)', fontWeight: 700, color }}>{value}</span>
      </div>
      <div style={{ height: 5, background: '#f3f4f6', borderRadius: 99 }}>
        <div style={{
          height: '100%',
          width: `${Math.min(100, Math.max(0, pct))}%`,
          background: color,
          borderRadius: 99,
          transition: 'width 1s cubic-bezier(.4,0,.2,1)',
        }} />
      </div>
    </div>
  );
}

export default function Dashboard({ architectures, simResults, trainingSession }) {
  const [serverStatus, setServerStatus] = useState('checking');

  useEffect(() => {
    api.checkHealth()
      .then(() => setServerStatus('connected'))
      .catch(() => setServerStatus('disconnected'));
  }, []);

  const totalNodes = architectures.reduce((s, a) => s + (a.nodes?.length || 0), 0);
  const totalEdges = architectures.reduce((s, a) => s + (a.edges?.length || 0), 0);
  const latestSim = Object.values(simResults || {})[0];

  const STAT_CARDS = [
    {
      label: 'Architectures', value: architectures.length, sub: 'generated',
      color: '#3b82f6', trend: architectures.length ? MOCK_UP : MOCK_FLAT,
    },
    {
      label: 'Graph Nodes', value: totalNodes, sub: 'across all archs',
      color: '#8b5cf6', trend: totalNodes ? MOCK_UP : MOCK_FLAT,
    },
    {
      label: 'Graph Edges', value: totalEdges, sub: 'topology links',
      color: '#06b6d4', trend: totalEdges ? MOCK_UP : MOCK_FLAT,
    },
    {
      label: 'RL Training', value: trainingSession ? 'Done' : 'Ready',
      sub: trainingSession ? 'model optimized' : 'awaiting run',
      color: trainingSession ? '#10b981' : '#9ca3af',
      trend: trainingSession ? MOCK_UP : MOCK_FLAT,
    },
  ];

  return (
    <div>
      {/* Header */}
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 6 }}>
          <div style={{
            width: 34, height: 34, borderRadius: 10, background: '#111827',
            display: 'flex', alignItems: 'center', justifyContent: 'center',
            color: 'white', fontWeight: 900, fontSize: '0.75rem', fontFamily: 'var(--font-mono)',
          }}>IO</div>
          <div>
            <h1 style={{ fontSize: '1.6rem', marginBottom: 0 }}>Infrastructure Optimizer</h1>
          </div>
        </div>
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap', marginTop: 4 }}>
          <p style={{ margin: 0, color: '#9ca3af', fontSize: '0.82rem' }}>
            Graph-Neural-Network + Reinforcement Learning multi-objective architecture search
          </p>
          <span style={{
            display: 'inline-flex', alignItems: 'center', gap: 5,
            fontSize: 11, fontFamily: 'var(--font-mono)', fontWeight: 600,
            padding: '3px 10px', borderRadius: 99,
            background: serverStatus === 'connected' ? 'rgba(16,185,129,0.10)' :
                        serverStatus === 'checking'   ? '#f3f4f6' : 'rgba(239,68,68,0.10)',
            color:      serverStatus === 'connected' ? '#059669' :
                        serverStatus === 'checking'   ? '#9ca3af' : '#dc2626',
          }}>
            <span style={{
              width: 6, height: 6, borderRadius: '50%', background: 'currentColor',
              animation: serverStatus !== 'connected' ? 'pulse 2s infinite' : 'none',
              flexShrink: 0,
            }} />
            {serverStatus === 'connected' ? 'API online' :
             serverStatus === 'checking'  ? 'connecting...' : 'API offline'}
          </span>
        </div>
      </div>

      {/* Stat cards with sparklines */}
      <div className="stats-grid">
        {STAT_CARDS.map((s, idx) => (
          <div key={s.label} className="fade-in-up" style={{
            background: '#ffffff',
            border: '1px solid #e5e7eb',
            borderRadius: 16,
            overflow: 'hidden',
            transition: 'box-shadow 0.2s, transform 0.2s',
            animationDelay: `${idx * 60}ms`,
          }}
            onMouseEnter={e => { e.currentTarget.style.boxShadow = '0 4px 20px rgba(0,0,0,0.06)'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
            onMouseLeave={e => { e.currentTarget.style.boxShadow = 'none'; e.currentTarget.style.transform = 'translateY(0)'; }}
          >
            <div style={{ borderTop: `3px solid ${s.color}`, padding: '18px 20px 8px' }}>
              <div style={{
                fontSize: '0.6rem', fontWeight: 700, color: '#d1d5db',
                textTransform: 'uppercase', letterSpacing: '1.2px', marginBottom: 6,
              }}>
                {s.label}
              </div>
              <div style={{
                fontSize: '2rem', fontWeight: 900, color: '#111827',
                fontFamily: 'var(--font-mono)', lineHeight: 1.1, letterSpacing: '-0.5px',
              }}>
                {s.value}
              </div>
              <div style={{ fontSize: '0.68rem', color: '#9ca3af', marginTop: 3 }}>{s.sub}</div>
            </div>
            <Sparkline data={s.trend} color={s.color} />
          </div>
        ))}
      </div>

      {/* Two-column section */}
      <div className="grid-2" style={{ marginTop: 16, marginBottom: 20 }}>

        {/* System modules */}
        <div className="card fade-in-up" style={{ animationDelay: '120ms' }}>
          <div className="card-header">
            <h2>System Modules</h2>
            <span style={{
              fontSize: '0.65rem', fontWeight: 700, padding: '3px 10px', borderRadius: 99,
              background: 'rgba(59,130,246,0.10)', color: '#2563eb',
            }}>
              {MODULES.filter(m => m.status === 'active').length} active
            </span>
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
              {MODULES.map((m) => (
                <div key={m.label} style={{
                  display: 'flex', alignItems: 'center', gap: 10,
                  padding: '9px 12px',
                  background: '#f9fafb',
                  borderRadius: 10,
                  borderLeft: `3px solid ${m.color}`,
                  transition: 'background 150ms ease',
                  cursor: 'default',
                }}
                  onMouseEnter={e => e.currentTarget.style.background = '#f3f4f6'}
                  onMouseLeave={e => e.currentTarget.style.background = '#f9fafb'}
                >
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ fontSize: '0.82rem', fontWeight: 700, color: '#111827' }}>{m.label}</div>
                    <div style={{ fontSize: '0.68rem', color: '#9ca3af', marginTop: 1, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                      {m.detail}
                    </div>
                  </div>
                  <span style={{
                    fontSize: '0.56rem', fontWeight: 700, letterSpacing: '0.8px', textTransform: 'uppercase',
                    padding: '2px 8px', borderRadius: 99, flexShrink: 0,
                    background: m.status === 'active' ? 'rgba(16,185,129,0.10)' : '#f3f4f6',
                    color: m.status === 'active' ? '#059669' : '#9ca3af',
                  }}>
                    {m.status}
                  </span>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Latest simulation metrics */}
        <div className="card fade-in-up" style={{ animationDelay: '180ms' }}>
          <div className="card-header">
            <h2>Simulation Metrics</h2>
            {latestSim && (
              <span style={{
                fontSize: '0.56rem', fontWeight: 700, padding: '2px 8px', borderRadius: 99,
                background: 'rgba(16,185,129,0.10)', color: '#059669', letterSpacing: '0.8px',
              }}>LIVE</span>
            )}
          </div>
          <div className="card-body">
            {latestSim ? (
              <div>
                <MetricBar
                  label="Avg Latency"
                  value={`${latestSim.avg_latency_ms?.toFixed(1)} ms`}
                  color="#3b82f6"
                  pct={Math.min(100, (latestSim.avg_latency_ms || 0) / 5)}
                />
                <MetricBar
                  label="P99 Latency"
                  value={`${latestSim.p99_latency_ms?.toFixed(1)} ms`}
                  color="#8b5cf6"
                  pct={Math.min(100, (latestSim.p99_latency_ms || 0) / 10)}
                />
                <MetricBar
                  label="Throughput"
                  value={`${latestSim.throughput_rps?.toFixed(0)} RPS`}
                  color="#06b6d4"
                  pct={Math.min(100, (latestSim.throughput_rps || 0) / 100)}
                />
                <MetricBar
                  label="Reliability"
                  value={`${((latestSim.reliability || 0) * 100).toFixed(3)}%`}
                  color="#10b981"
                  pct={(latestSim.reliability || 0) * 100}
                />
                <MetricBar
                  label="Monthly Cost"
                  value={`$${latestSim.total_cost_monthly?.toFixed(0)}`}
                  color="#f59e0b"
                  pct={Math.min(100, (latestSim.total_cost_monthly || 0) / 100)}
                />
              </div>
            ) : (
              <div style={{
                display: 'flex', flexDirection: 'column', alignItems: 'center',
                justifyContent: 'center', padding: '44px 0', textAlign: 'center',
              }}>
                <div style={{
                  width: 56, height: 56, borderRadius: 14,
                  background: '#f3f4f6',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  marginBottom: 14,
                }}>
                  <svg width="24" height="24" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="22 12 18 12 15 21 9 3 6 12 2 12" />
                  </svg>
                </div>
                <div style={{ fontSize: '0.88rem', fontWeight: 700, color: '#111827', marginBottom: 6 }}>
                  No simulation data yet
                </div>
                <div style={{ fontSize: '0.78rem', color: '#9ca3af', lineHeight: 1.5 }}>
                  Generate an architecture via Constraints<br />or the DSL Form to see live metrics
                </div>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Pipeline steps */}
      <div className="card fade-in-up" style={{ animationDelay: '240ms' }}>
        <div className="card-header">
          <h2>Optimization Pipeline</h2>
          <span style={{
            fontSize: '0.65rem', fontWeight: 700, padding: '3px 10px', borderRadius: 99,
            background: '#f3f4f6', color: '#6b7280', border: '1px solid #e5e7eb',
          }}>6 stages</span>
        </div>
        <div className="card-body">
          <div style={{
            display: 'grid',
            gridTemplateColumns: 'repeat(auto-fit, minmax(210px, 1fr))',
            gap: 12,
          }}>
            {PIPELINE_STEPS.map((step) => (
              <div key={step.num} style={{
                padding: '16px 18px',
                background: '#f9fafb',
                borderRadius: 12,
                borderTop: `3px solid ${step.color}`,
                transition: 'all 200ms ease',
                cursor: 'default',
              }}
                onMouseEnter={e => { e.currentTarget.style.background = '#f3f4f6'; e.currentTarget.style.transform = 'translateY(-2px)'; }}
                onMouseLeave={e => { e.currentTarget.style.background = '#f9fafb'; e.currentTarget.style.transform = 'translateY(0)'; }}
              >
                <div style={{
                  fontSize: '0.6rem', fontFamily: 'var(--font-mono)', fontWeight: 700,
                  color: step.color, letterSpacing: '0.8px', marginBottom: 7,
                }}>
                  STEP {step.num}
                </div>
                <div style={{ fontSize: '0.82rem', fontWeight: 800, color: '#111827', marginBottom: 5 }}>
                  {step.title}
                </div>
                <div style={{ fontSize: '0.72rem', color: '#9ca3af', lineHeight: 1.55 }}>
                  {step.desc}
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </div>
  );
}
