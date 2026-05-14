import React, { useMemo } from 'react';
import GraphViewer from './GraphViewer';
import useStore from '../store/useStore';

const SCORE_DIMS = [
  { key: 'latency', label: 'Latency', color: '#f59e0b' },
  { key: 'throughput', label: 'Throughput', color: '#3b82f6' },
  { key: 'cost', label: 'Cost Efficiency', color: '#10b981' },
  { key: 'reliability', label: 'Reliability', color: '#8b5cf6' },
  { key: 'scalability', label: 'Scalability', color: '#ef4444' },
];

function ScoreBar({ label, value, color }) {
  return (
    <div style={{ marginBottom: 8 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 3 }}>
        <span style={{ fontSize: '0.65rem', fontWeight: 600, color: '#6b7280' }}>{label}</span>
        <span style={{ fontSize: '0.65rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color }}>{(value * 100).toFixed(0)}%</span>
      </div>
      <div style={{ height: 5, background: '#f3f4f6', borderRadius: 3, overflow: 'hidden' }}>
        <div style={{ height: '100%', width: `${value * 100}%`, background: color, borderRadius: 3, transition: 'width 300ms' }} />
      </div>
    </div>
  );
}

export default function CandidateSelector() {
  const candidates = useStore((s) => s.candidates);
  const selectedCandidateIdx = useStore((s) => s.selectedCandidateIdx);
  const selectCandidate = useStore((s) => s.selectCandidate);
  const advanceStage = useStore((s) => s.advanceStage);
  const constraints = useStore((s) => s.constraints);

  // Generate mock scores for each candidate
  const candidateScores = useMemo(() => {
    return candidates.map((arch, idx) => {
      const seed = idx * 17 + 7;
      const r = (offset) => (((seed + offset) * 9301 + 49297) % 233280) / 233280;
      const tier = arch.metadata?.complexity_tier || 'standard';
      const base = tier === 'basic' ? 0.55 : tier === 'standard' ? 0.72 : 0.88;
      return {
        latency: Math.min(0.98, base + r(1) * 0.15),
        throughput: Math.min(0.98, base + r(2) * 0.12),
        cost: Math.min(0.98, tier === 'basic' ? 0.85 : tier === 'standard' ? 0.70 : 0.55),
        reliability: Math.min(0.99, base + r(4) * 0.1),
        scalability: Math.min(0.98, base - 0.05 + r(5) * 0.2),
        overall: 0,
      };
    }).map(s => ({ ...s, overall: (s.latency + s.throughput + s.cost + s.reliability + s.scalability) / 5 }));
  }, [candidates]);

  const selected = selectedCandidateIdx !== null ? candidates[selectedCandidateIdx] : null;
  const selectedScores = selectedCandidateIdx !== null ? candidateScores[selectedCandidateIdx] : null;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
          <div className="stage-badge">2</div>
          <div>
            <h1>Generated Candidate Architectures</h1>
            <p>The GNN generated {candidates.length} architectures ranked by multi-objective scoring. Select one to optimize with RL.</p>
          </div>
        </div>
      </div>

      {candidates.length === 0 ? (
        <div className="card">
          <div className="empty-state">
            <h3>No Candidates Generated</h3>
            <p>Go back to Stage 1 to define constraints and generate architectures.</p>
          </div>
        </div>
      ) : (
        <>
          {/* Candidate Cards - side by side comparison */}
          <div style={{ display: 'grid', gridTemplateColumns: `repeat(${Math.min(candidates.length, 3)}, 1fr)`, gap: 12, marginBottom: 16 }}>
            {candidates.map((arch, idx) => {
              const scores = candidateScores[idx];
              const isSelected = selectedCandidateIdx === idx;
              const tier = arch.metadata?.complexity_tier || 'standard';
              const tierColors = { basic: '#10b981', standard: '#3b82f6', advanced: '#8b5cf6' };
              const tierLabels = { basic: 'Basic', standard: 'Standard', advanced: 'Advanced' };

              return (
                <div key={arch.id || idx}
                  onClick={() => selectCandidate(idx)}
                  style={{
                    background: '#fff', borderRadius: 14, cursor: 'pointer',
                    border: isSelected ? '2px solid #111827' : '1px solid #e5e7eb',
                    boxShadow: isSelected ? '0 4px 16px rgba(0,0,0,0.08)' : 'none',
                    transition: 'all 200ms', overflow: 'hidden',
                  }}
                >
                  {/* Header */}
                  <div style={{
                    padding: '14px 16px', borderBottom: '1px solid #f3f4f6',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center',
                  }}>
                    <div>
                      <div style={{ fontSize: '0.85rem', fontWeight: 800, color: '#111827' }}>
                        {arch.name || `Architecture ${idx + 1}`}
                      </div>
                      <div style={{ fontSize: '0.6rem', color: '#9ca3af', marginTop: 2 }}>
                        {arch.nodes?.length} nodes · {arch.edges?.length} edges
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <span style={{
                        fontSize: '0.58rem', fontWeight: 700, padding: '2px 8px',
                        borderRadius: 6, background: `${tierColors[tier]}15`, color: tierColors[tier],
                      }}>
                        {tierLabels[tier]}
                      </span>
                      {isSelected && (
                        <div style={{ fontSize: '0.55rem', color: '#111827', fontWeight: 700, marginTop: 4 }}>✓ SELECTED</div>
                      )}
                    </div>
                  </div>

                  {/* Overall Score */}
                  <div style={{ padding: '10px 16px', borderBottom: '1px solid #f3f4f6' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
                      <span style={{ fontSize: '0.62rem', color: '#9ca3af', fontWeight: 600, textTransform: 'uppercase' }}>Overall Score</span>
                      <span style={{ fontSize: '1.1rem', fontWeight: 900, fontFamily: 'var(--font-mono)', color: '#111827' }}>
                        {(scores.overall * 100).toFixed(0)}
                      </span>
                    </div>
                    <div style={{ height: 6, background: '#f3f4f6', borderRadius: 3 }}>
                      <div style={{
                        height: '100%', borderRadius: 3, transition: 'width 300ms',
                        width: `${scores.overall * 100}%`,
                        background: scores.overall > 0.8 ? '#10b981' : scores.overall > 0.6 ? '#f59e0b' : '#ef4444',
                      }} />
                    </div>
                  </div>

                  {/* Dimension scores */}
                  <div style={{ padding: '12px 16px' }}>
                    {SCORE_DIMS.map(d => (
                      <ScoreBar key={d.key} label={d.label} value={scores[d.key]} color={d.color} />
                    ))}
                  </div>

                  {/* Cost + Node list */}
                  <div style={{ padding: '10px 16px', borderTop: '1px solid #f3f4f6' }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
                      <span style={{ fontSize: '0.62rem', color: '#9ca3af' }}>Est. Monthly Cost</span>
                      <span style={{ fontSize: '0.78rem', fontWeight: 800, fontFamily: 'var(--font-mono)', color: '#111827' }}>
                        ${arch.metadata?.total_monthly_cost?.toFixed(0) || '--'}
                      </span>
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: 4 }}>
                      {arch.nodes?.slice(0, 8).map(n => (
                        <span key={n.id} style={{
                          fontSize: '0.55rem', padding: '2px 6px', borderRadius: 4,
                          background: '#f3f4f6', color: '#6b7280', fontWeight: 500,
                        }}>{n.label}</span>
                      ))}
                      {(arch.nodes?.length || 0) > 8 && (
                        <span style={{ fontSize: '0.55rem', color: '#9ca3af' }}>+{arch.nodes.length - 8} more</span>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Selected architecture graph */}
          {selected && (
            <div className="fade-in-up">
              <GraphViewer architecture={selected} compact={false} />

              <div className="card" style={{ marginTop: 16 }}>
                <div className="card-header">
                  <h2>Architecture Topology</h2>
                  <span className="tag tag-purple">{selected.metadata?.complexity_tier || 'standard'}</span>
                </div>
                <div className="card-body">
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                    {selected.nodes?.map((node) => {
                      const colors = {
                        postgresql: '#059669', redis_cache: '#ef4444', load_balancer: '#6366f1',
                        message_queue: '#f59e0b', api_gateway: '#3b82f6', cdn: '#8b5cf6',
                        worker_service: '#06b6d4', backend_service: '#10b981',
                      };
                      return (
                        <span key={node.id} style={{
                          fontSize: '0.65rem', padding: '4px 10px', borderRadius: 6,
                          background: `${colors[node.component_type] || '#6b7280'}12`,
                          color: colors[node.component_type] || '#6b7280',
                          fontWeight: 600, border: `1px solid ${colors[node.component_type] || '#6b7280'}30`,
                        }}>
                          {node.label}
                        </span>
                      );
                    })}
                  </div>
                </div>
              </div>

              <button
                className="btn btn-primary"
                onClick={advanceStage}
                style={{ width: '100%', marginTop: 16, padding: '14px 24px', fontSize: '0.9rem' }}
              >
                Run RL Optimization on This Architecture →
              </button>
            </div>
          )}

          {/* No selection prompt */}
          {selectedCandidateIdx === null && (
            <div style={{ textAlign: 'center', padding: '24px 0', color: '#9ca3af', fontSize: '0.82rem' }}>
              ↑ Click a candidate above to view its architecture graph and proceed to RL optimization.
            </div>
          )}
        </>
      )}
    </div>
  );
}
