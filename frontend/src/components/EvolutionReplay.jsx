import { useState, useEffect, useRef, useCallback } from 'react';
import {
  LineChart, Line, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer
} from 'recharts';

export default function EvolutionReplay({ trace = [], designId = null }) {
  const [playhead, setPlayhead] = useState(0);
  const [playing, setPlaying] = useState(false);
  const [speed, setSpeed] = useState(200);
  const rafRef = useRef(null);
  const lastTickRef = useRef(0);

  const steps = trace || [];
  const maxStep = steps.length - 1;

  // Parse metrics from each step
  const chartData = steps.map((s, i) => {
    let m = {};
    try { m = typeof s.metrics === 'string' ? JSON.parse(s.metrics) : (s.metrics || {}); } catch {}
    return {
      step: i,
      episode: s.episode,
      reward: typeof s.reward === 'number' ? s.reward : 0,
      latency: m.avg_latency_ms ?? null,
      cost: m.total_cost_monthly ?? null,
      reliability: m.reliability ?? null,
    };
  });

  const tick = useCallback((ts) => {
    if (ts - lastTickRef.current >= speed) {
      lastTickRef.current = ts;
      setPlayhead((prev) => {
        if (prev >= maxStep) {
          setPlaying(false);
          return prev;
        }
        return prev + 1;
      });
    }
    if (playing) rafRef.current = requestAnimationFrame(tick);
  }, [playing, maxStep, speed]);

  useEffect(() => {
    if (playing) {
      rafRef.current = requestAnimationFrame(tick);
    } else {
      if (rafRef.current) cancelAnimationFrame(rafRef.current);
    }
    return () => { if (rafRef.current) cancelAnimationFrame(rafRef.current); };
  }, [playing, tick]);

  const currentStep = steps[playhead] || null;
  let currentGraph = null;
  if (currentStep?.graph_json) {
    try {
      currentGraph = typeof currentStep.graph_json === 'string'
        ? JSON.parse(currentStep.graph_json)
        : currentStep.graph_json;
    } catch {}
  }

  if (!steps.length) {
    return (
      <div className="card">
        <div className="card-header"><h2>Evolution Replay</h2></div>
        <div className="empty-state">
          <div className="empty-icon">
            <svg width="28" height="28" viewBox="0 0 24 24" fill="none" stroke="#9ca3af" strokeWidth="1.6" strokeLinecap="round" strokeLinejoin="round">
              <polygon points="5 3 19 12 5 21 5 3"/>
            </svg>
          </div>
          <h3>No Evolution Trace</h3>
          <p>Submit a design to start optimization and watch the evolution replay.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>Evolution Replay</h2>
        <span className="tag tag-blue">{steps.length} steps</span>
      </div>
      <div className="card-body">
        {/* Controls */}
        <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 16 }}>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => { setPlayhead(0); setPlaying(false); }}
          >|◀</button>
          <button
            className="btn btn-primary btn-sm"
            onClick={() => setPlaying((p) => !p)}
          >{playing ? 'Pause' : 'Play'}</button>
          <button
            className="btn btn-secondary btn-sm"
            onClick={() => { setPlayhead(maxStep); setPlaying(false); }}
          >▶|</button>

          <input
            type="range"
            min={0}
            max={maxStep}
            value={playhead}
            onChange={(e) => { setPlaying(false); setPlayhead(Number(e.target.value)); }}
            style={{
              flex: 1,
              accentColor: '#111827',
            }}
          />

          <span style={{ fontSize: '0.72rem', color: '#9ca3af', whiteSpace: 'nowrap', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>
            {playhead + 1}/{steps.length}
          </span>

          <select
            value={speed}
            onChange={(e) => setSpeed(Number(e.target.value))}
            style={{
              background: '#fff', color: '#111827', border: '1px solid #e5e7eb',
              borderRadius: 8, padding: '5px 10px', fontSize: '0.72rem', fontFamily: 'var(--font-family)',
              outline: 'none', cursor: 'pointer',
            }}
          >
            <option value={500}>0.5×</option>
            <option value={200}>1×</option>
            <option value={100}>2×</option>
            <option value={50}>4×</option>
          </select>
        </div>

        {/* Current step info */}
        {currentStep && (
          <div style={{ display: 'flex', gap: 10, marginBottom: 16, flexWrap: 'wrap' }}>
            <div className="stat-card" style={{ minWidth: 90, padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.1rem' }}>{currentStep.episode ?? '--'}</div>
              <div className="stat-label">Episode</div>
            </div>
            <div className="stat-card" style={{ minWidth: 90, padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '1.1rem' }}>{typeof currentStep.reward === 'number' ? currentStep.reward.toFixed(3) : '--'}</div>
              <div className="stat-label">Reward</div>
            </div>
            <div className="stat-card" style={{ minWidth: 110, padding: 14 }}>
              <div className="stat-value" style={{ fontSize: '0.72rem' }}>{currentStep.action_taken || '--'}</div>
              <div className="stat-label">Action</div>
            </div>
            {currentGraph && (
              <div className="stat-card" style={{ minWidth: 90, padding: 14 }}>
                <div className="stat-value" style={{ fontSize: '1.1rem' }}>{currentGraph.nodes?.length ?? '--'}</div>
                <div className="stat-label">Nodes</div>
              </div>
            )}
          </div>
        )}

        {/* Reward chart with playhead */}
        <ResponsiveContainer width="100%" height={200}>
          <LineChart data={chartData} margin={{ top: 5, right: 20, bottom: 5, left: 0 }}>
            <CartesianGrid strokeDasharray="3 3" stroke="#e5e7eb" />
            <XAxis dataKey="step" tick={{ fontSize: 11, fill: '#9ca3af' }} stroke="#e5e7eb" />
            <YAxis tick={{ fontSize: 11, fill: '#9ca3af' }} stroke="#e5e7eb" />
            <Tooltip
              contentStyle={{ background: '#ffffff', border: '1px solid #e5e7eb', fontSize: 12, borderRadius: 10, boxShadow: '0 4px 12px rgba(0,0,0,0.06)' }}
              labelStyle={{ color: '#111827' }}
            />
            <Legend wrapperStyle={{ fontSize: 12, color: '#6b7280' }} />
            <Line
              type="monotone"
              dataKey="reward"
              stroke="#6366f1"
              strokeWidth={2}
              dot={false}
              name="Reward"
              isAnimationActive={false}
            />
            <Line
              dataKey={(d) => d.step === playhead ? d.reward : null}
              stroke="#10b981"
              strokeWidth={0}
              dot={{ r: 6, fill: '#10b981' }}
              name="Current"
              isAnimationActive={false}
            />
          </LineChart>
        </ResponsiveContainer>

        {/* Mini graph snapshot */}
        {currentGraph?.nodes && (
          <div style={{ marginTop: 16 }}>
            <div style={{ fontSize: '0.72rem', color: '#9ca3af', marginBottom: 8, fontWeight: 600 }}>
              Architecture at step {playhead + 1}
            </div>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
              {currentGraph.nodes.slice(0, 12).map((n) => (
                <span key={n.id} className={`tag tag-${
                  n.type === 'postgresql' ? 'green' :
                  n.type === 'redis_cache' ? 'red' :
                  n.type === 'load_balancer' ? 'purple' :
                  n.type === 'api_gateway' ? 'blue' : 'cyan'
                }`} style={{ fontSize: '0.68rem' }}>{n.label || n.type}</span>
              ))}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
