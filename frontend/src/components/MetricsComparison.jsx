import React, { useEffect, useState, useRef } from 'react';
import {
  BarChart, Bar, XAxis, YAxis, CartesianGrid, Tooltip,
  Legend, ResponsiveContainer, RadarChart, Radar, PolarGrid,
  PolarAngleAxis, PolarRadiusAxis,
} from 'recharts';
import useStore from '../store/useStore';

const METRIC_CONFIG = [
  { key: 'latency', label: 'P99 Latency (ms)', simKey: 'avg_latency_ms', unit: 'ms', lower: true, icon: 'LAT' },
  { key: 'throughput', label: 'Throughput (RPS)', simKey: 'throughput_rps', unit: 'RPS', lower: false, icon: 'RPS' },
  { key: 'reliability', label: 'Reliability (%)', simKey: 'reliability', unit: '%', lower: false, icon: 'REL', pct: true },
  { key: 'cost', label: 'Monthly Cost ($)', simKey: 'total_cost_monthly', unit: '$', lower: true, icon: 'CST' },
];

const READINESS_CHECKS = [
  { id: 'perf', label: 'Performance within SLA', desc: 'Latency and throughput meet constraints', category: 'Performance' },
  { id: 'reliability', label: 'Reliability target met', desc: 'Error rate below threshold', category: 'Performance' },
  { id: 'cost', label: 'Cost within budget', desc: 'Monthly cost within allocation', category: 'Cost' },
  { id: 'scale', label: 'Auto-scaling configured', desc: 'Replicas scale on CPU/memory', category: 'Infrastructure' },
  { id: 'monitor', label: 'Monitoring active', desc: 'Prometheus scraping, Grafana ready', category: 'Observability' },
  { id: 'alerts', label: 'Alert rules defined', desc: 'PagerDuty/Slack for spikes', category: 'Observability' },
  { id: 'backup', label: 'Database backups', desc: 'PostgreSQL WAL + point-in-time', category: 'Data' },
  { id: 'cache', label: 'Cache layer validated', desc: 'Redis hit rate above 80%', category: 'Infrastructure' },
  { id: 'lb', label: 'Load balancer health checks', desc: 'NGINX upstream failover', category: 'Infrastructure' },
  { id: 'ci', label: 'CI/CD pipeline ready', desc: 'Docker images via GitHub Actions', category: 'DevOps' },
];

export default function MetricsComparison() {
  const rlEpisodes = useStore((s) => s.rlEpisodes);
  const loadTestMetrics = useStore((s) => s.loadTestMetrics);
  const comparisonResult = useStore((s) => s.comparisonResult);
  const computeComparison = useStore((s) => s.computeComparison);
  const goToStage = useStore((s) => s.goToStage);
  const advanceStage = useStore((s) => s.advanceStage);
  const candidates = useStore((s) => s.candidates);
  const selectedCandidateIdx = useStore((s) => s.selectedCandidateIdx);

  const [checkedItems, setCheckedItems] = useState(new Set(['monitor', 'cache', 'lb']));
  const [showExport, setShowExport] = useState(false);
  const reportRef = useRef(null);

  useEffect(() => { computeComparison(); }, []);

  const comp = comparisonResult;
  const baseArch = candidates[selectedCandidateIdx ?? 0];
  const finalArch = rlEpisodes.length > 0 ? rlEpisodes[rlEpisodes.length - 1]?.graph_json : null;

  const toggleCheck = (id) => {
    const next = new Set(checkedItems);
    next.has(id) ? next.delete(id) : next.add(id);
    setCheckedItems(next);
  };

  const openPDFReport = () => {
    const baseNodeCount = baseArch?.nodes?.length || 0;
    const finalNodeCount = finalArch?.nodes?.length || 0;
    const readinessScore = Math.round((checkedItems.size / READINESS_CHECKS.length) * 100);
    const matchCount = METRIC_CONFIG.filter((m) => comp[m.key]?.match).length;
    const now = new Date();

    const html = `<!DOCTYPE html>
<html><head>
<meta charset="UTF-8">
<title>Infrastructure Validation Report — ${now.toISOString().split('T')[0]}</title>
<style>
  @import url('https://fonts.googleapis.com/css2?family=Inter:wght@400;600;700;800&family=JetBrains+Mono:wght@400;600&display=swap');
  * { margin: 0; padding: 0; box-sizing: border-box; }
  body { font-family: 'Inter', sans-serif; color: #111827; padding: 48px; max-width: 800px; margin: 0 auto; line-height: 1.6; }
  h1 { font-size: 24px; font-weight: 800; margin-bottom: 4px; }
  h2 { font-size: 16px; font-weight: 700; color: #111827; margin: 32px 0 12px; padding-bottom: 8px; border-bottom: 1px solid #e5e7eb; }
  h3 { font-size: 13px; font-weight: 700; color: #6b7280; margin: 20px 0 8px; text-transform: uppercase; letter-spacing: 0.5px; }
  .subtitle { font-size: 13px; color: #6b7280; margin-bottom: 24px; }
  .meta { display: flex; gap: 24px; margin: 16px 0 32px; padding: 16px 20px; background: #f9fafb; border-radius: 8px; border: 1px solid #e5e7eb; }
  .meta-item { font-size: 12px; }
  .meta-item .label { color: #9ca3af; font-weight: 600; text-transform: uppercase; font-size: 10px; letter-spacing: 0.5px; }
  .meta-item .value { font-family: 'JetBrains Mono', monospace; font-weight: 700; font-size: 14px; margin-top: 2px; }
  table { width: 100%; border-collapse: collapse; margin: 8px 0 24px; }
  th { text-align: left; font-size: 11px; font-weight: 700; color: #6b7280; text-transform: uppercase; letter-spacing: 0.5px; padding: 8px 12px; border-bottom: 2px solid #e5e7eb; }
  td { padding: 10px 12px; border-bottom: 1px solid #f3f4f6; font-size: 13px; }
  td.mono { font-family: 'JetBrains Mono', monospace; font-weight: 600; }
  .pass { color: #059669; font-weight: 700; }
  .fail { color: #dc2626; font-weight: 700; }
  .verdict { padding: 16px 20px; border-radius: 8px; margin: 24px 0; font-weight: 700; font-size: 14px; }
  .verdict.pass-v { background: #f0fdf4; border: 1px solid #10b981; color: #059669; }
  .verdict.fail-v { background: #fef2f2; border: 1px solid #ef4444; color: #dc2626; }
  .checklist { margin: 8px 0; }
  .check-item { display: flex; align-items: center; gap: 8px; padding: 4px 0; font-size: 12px; }
  .check-box { width: 14px; height: 14px; border: 1.5px solid #d1d5db; border-radius: 3px; display: inline-flex; align-items: center; justify-content: center; font-size: 10px; }
  .check-box.checked { background: #111827; border-color: #111827; color: #fff; }
  .footer { margin-top: 48px; padding-top: 16px; border-top: 1px solid #e5e7eb; font-size: 11px; color: #9ca3af; text-align: center; }
  @media print { body { padding: 24px; } }
</style>
</head><body>
<h1>Infrastructure Validation Report</h1>
<div class="subtitle">Generated by InfraOptimizer — Graph-Based Infrastructure Design & Optimization Platform</div>

<div class="meta">
  <div class="meta-item"><div class="label">Date</div><div class="value">${now.toLocaleDateString('en-US', { year: 'numeric', month: 'long', day: 'numeric' })}</div></div>
  <div class="meta-item"><div class="label">Architecture</div><div class="value">${baseArch?.name || 'Standard Architecture'}</div></div>
  <div class="meta-item"><div class="label">RL Episodes</div><div class="value">${rlEpisodes.length}</div></div>
  <div class="meta-item"><div class="label">Data Source</div><div class="value">${loadTestMetrics?.source === 'real' ? 'Real (Locust + Prometheus)' : 'Simulated'}</div></div>
</div>

<div class="verdict ${comp.allMatch ? 'pass-v' : 'fail-v'}">
  Verdict: ${comp.allMatch ? 'ALL METRICS MATCH — Architecture Validated' : 'METRICS MISMATCH DETECTED — Re-optimization Recommended'}
  — ${matchCount}/${METRIC_CONFIG.length} metrics within 15% threshold
</div>

<h2>Architecture Evolution</h2>
<div class="meta">
  <div class="meta-item"><div class="label">Base Nodes</div><div class="value">${baseNodeCount}</div></div>
  <div class="meta-item"><div class="label">Final Nodes</div><div class="value">${finalNodeCount}</div></div>
  <div class="meta-item"><div class="label">Nodes Added by RL</div><div class="value">+${finalNodeCount - baseNodeCount}</div></div>
  <div class="meta-item"><div class="label">Optimization Tier</div><div class="value">${baseArch?.metadata?.complexity_tier || 'Standard'}</div></div>
</div>

<h2>Metrics Comparison</h2>
<table>
  <thead><tr><th>Metric</th><th>RL Simulation</th><th>Actual Test</th><th>Delta</th><th>Status</th></tr></thead>
  <tbody>
${METRIC_CONFIG.map(m => {
  const c = comp[m.key] || {};
  const simVal = m.pct ? ((c.sim || 0) * 100).toFixed(3) + '%' : (c.sim?.toFixed(1) || '--');
  const realVal = m.pct ? ((c.real || 0) * 100).toFixed(3) + '%' : (c.real?.toFixed(1) || '--');
  const deltaStr = c.pct ? `${c.pct > 0 ? '+' : ''}${c.pct}%` : '--';
  return `    <tr>
      <td>${m.label}</td>
      <td class="mono">${m.key === 'cost' ? '$' : ''}${simVal}</td>
      <td class="mono">${m.key === 'cost' ? '$' : ''}${realVal}</td>
      <td class="mono ${c.match ? 'pass' : 'fail'}">${deltaStr}</td>
      <td class="${c.match ? 'pass' : 'fail'}">${c.match ? 'PASS' : 'FAIL'}</td>
    </tr>`;
}).join('\n')}
  </tbody>
</table>

<h2>Deployment Readiness (${readinessScore}%)</h2>
<div class="checklist">
${READINESS_CHECKS.map(c => `  <div class="check-item">
    <span class="check-box ${checkedItems.has(c.id) ? 'checked' : ''}">${checkedItems.has(c.id) ? '✓' : ''}</span>
    <span><strong>${c.label}</strong> — ${c.desc}</span>
  </div>`).join('\n')}
</div>

<div class="footer">
  InfraOptimizer — Graph-Based Infrastructure Design & Optimization Platform<br>
  Report generated at ${now.toISOString()}
</div>
</body></html>`;

    const w = window.open('', '_blank');
    w.document.write(html);
    w.document.close();
  };

  if (!comp) {
    return (
      <div>
        <div className="page-header">
          <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
            <div className="stage-badge">5</div>
            <div><h1>Validate — Simulation vs Reality</h1><p>Comparing optimized simulation metrics against real load test results</p></div>
          </div>
        </div>
        <div className="card">
          <div className="empty-state"><h3>Computing comparison...</h3><p>Analyzing simulation predictions vs real metrics</p></div>
        </div>
      </div>
    );
  }

  const chartData = METRIC_CONFIG.map((m) => {
    const c = comp[m.key] || {};
    return { metric: m.label.split('(')[0].trim(), Simulation: m.pct ? (c.sim || 0) * 100 : (c.sim || 0), Real: m.pct ? (c.real || 0) * 100 : (c.real || 0) };
  });

  const radarData = METRIC_CONFIG.map(m => {
    const c = comp[m.key] || {};
    const maxVal = m.key === 'latency' ? 500 : m.key === 'throughput' ? 20000 : m.key === 'reliability' ? 1 : 10000;
    return { metric: m.label.split('(')[0].trim(), Simulation: Math.min(100, m.pct ? (c.sim || 0) * 100 : ((c.sim || 0) / maxVal) * 100), Real: Math.min(100, m.pct ? (c.real || 0) * 100 : ((c.real || 0) / maxVal) * 100) };
  });

  const matchCount = METRIC_CONFIG.filter((m) => comp[m.key]?.match).length;
  const allMatch = comp.allMatch;
  const readinessScore = Math.round((checkedItems.size / READINESS_CHECKS.length) * 100);
  const baseNodeCount = baseArch?.nodes?.length || 0;
  const finalNodeCount = finalArch?.nodes?.length || 0;

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="stage-badge">5</div>
          <div style={{ flex: 1 }}>
            <h1>Validate & Deploy</h1>
            <p>Compare simulation predictions with real load test data. Review deployment readiness.</p>
          </div>
        </div>
      </div>

      {/* Verdict */}
      <div className="card" style={{ marginBottom: 24, borderLeft: `4px solid ${allMatch ? '#10b981' : '#f59e0b'}` }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 20, padding: '4px 0' }}>
          <div style={{
            width: 52, height: 52, borderRadius: 12,
            background: allMatch ? 'rgba(16,185,129,0.08)' : 'rgba(245,158,11,0.08)',
            display: 'flex', alignItems: 'center', justifyContent: 'center', fontSize: '0.85rem', fontWeight: 900,
            color: allMatch ? '#059669' : '#d97706',
          }}>
            {allMatch ? 'PASS' : 'WARN'}
          </div>
          <div style={{ flex: 1 }}>
            <div style={{ fontSize: '1.1rem', fontWeight: 800, color: '#111827' }}>
              {allMatch ? 'All Metrics Match — Architecture Validated' : 'Metrics Mismatch Detected'}
            </div>
            <div style={{ fontSize: '0.78rem', color: '#6b7280', marginTop: 4 }}>
              {matchCount}/{METRIC_CONFIG.length} metrics within 15% threshold.
              {loadTestMetrics?.source === 'real' ? ' Data from real Locust + Prometheus.' : ' Using simulated data.'}
            </div>
          </div>
          <div style={{ display: 'flex', gap: 10 }}>
            {!allMatch && <button className="btn btn-primary" onClick={() => goToStage(2)}>Re-optimize</button>}
            <button className="btn btn-secondary" onClick={openPDFReport}>Export Report</button>
          </div>
        </div>
      </div>

      {/* Comparison Table + Radar */}
      <div className="grid-2" style={{ gap: 24, marginBottom: 24 }}>
        <div className="card">
          <div className="card-header">
            <h2>Detailed Comparison</h2>
            <span className={`tag ${allMatch ? 'tag-green' : 'tag-orange'}`}>{matchCount}/{METRIC_CONFIG.length} pass</span>
          </div>
          <div className="card-body">
            <table>
              <thead><tr><th>Metric</th><th>RL Sim</th><th>Real</th><th>Delta</th><th></th></tr></thead>
              <tbody>
                {METRIC_CONFIG.map((m) => {
                  const c = comp[m.key] || {};
                  const simVal = m.pct ? ((c.sim || 0) * 100).toFixed(3) + '%' : (c.sim?.toFixed(1) || '--');
                  const realVal = m.pct ? ((c.real || 0) * 100).toFixed(3) + '%' : (c.real?.toFixed(1) || '--');
                  const deltaStr = c.pct ? `${c.pct > 0 ? '+' : ''}${c.pct}%` : '--';
                  return (
                    <tr key={m.key}>
                      <td style={{ fontWeight: 600 }}>{m.label}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.key === 'cost' ? '$' : ''}{simVal}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{m.key === 'cost' ? '$' : ''}{realVal}</td>
                      <td style={{ fontFamily: 'var(--font-mono)', fontWeight: 700, color: c.match ? '#059669' : '#dc2626' }}>{deltaStr}</td>
                      <td><span className={`tag ${c.match ? 'tag-green' : 'tag-red'}`}>{c.match ? 'Pass' : 'Fail'}</span></td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h2>Performance Radar</h2></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={260}>
              <RadarChart data={radarData}>
                <PolarGrid stroke="#f3f4f6" />
                <PolarAngleAxis dataKey="metric" tick={{ fontSize: 10, fill: '#6b7280' }} />
                <PolarRadiusAxis tick={{ fontSize: 8, fill: '#9ca3af' }} domain={[0, 100]} />
                <Radar name="Simulation" dataKey="Simulation" stroke="#6366f1" fill="#6366f1" fillOpacity={0.12} strokeWidth={2} />
                <Radar name="Real" dataKey="Real" stroke="#10b981" fill="#10b981" fillOpacity={0.12} strokeWidth={2} />
                <Legend wrapperStyle={{ fontSize: 11 }} />
              </RadarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Bar Chart */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header"><h2>Visual Comparison</h2></div>
        <div className="card-body">
          <ResponsiveContainer width="100%" height={260}>
            <BarChart data={chartData} margin={{ top: 10, right: 30, bottom: 10, left: 10 }}>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
              <XAxis dataKey="metric" tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#f3f4f6" />
              <YAxis tick={{ fontSize: 11, fill: '#6b7280' }} stroke="#f3f4f6" />
              <Tooltip contentStyle={{ fontSize: 11, borderRadius: 8, border: '1px solid #e5e7eb' }} />
              <Legend wrapperStyle={{ fontSize: 12 }} />
              <Bar dataKey="Simulation" fill="#6366f1" radius={[4, 4, 0, 0]} barSize={30} />
              <Bar dataKey="Real" fill="#10b981" radius={[4, 4, 0, 0]} barSize={30} />
            </BarChart>
          </ResponsiveContainer>
        </div>
      </div>

      {/* Architecture Evolution */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header"><h2>Architecture Evolution</h2></div>
        <div className="card-body">
          <div className="stats-grid">
            {[
              { label: 'Base Nodes', value: baseNodeCount, color: '#3b82f6' },
              { label: 'Final Nodes', value: finalNodeCount, color: '#10b981' },
              { label: 'Nodes Added', value: `+${finalNodeCount - baseNodeCount}`, color: '#8b5cf6' },
              { label: 'RL Episodes', value: rlEpisodes.length, color: '#f59e0b' },
            ].map(s => (
              <div key={s.label} className="stat-card" style={{ borderTop: `3px solid ${s.color}` }}>
                <div style={{ fontSize: '0.6rem', color: '#9ca3af', fontWeight: 600, textTransform: 'uppercase', marginBottom: 6 }}>{s.label}</div>
                <div style={{ fontSize: '1.15rem', fontWeight: 800, fontFamily: 'var(--font-mono)' }}>{s.value}</div>
              </div>
            ))}
          </div>
        </div>
      </div>

      {/* Deployment Readiness */}
      <div className="card" style={{ marginBottom: 24 }}>
        <div className="card-header">
          <h2>Deployment Readiness</h2>
          <span className={`tag ${readinessScore >= 80 ? 'tag-green' : readinessScore >= 50 ? 'tag-orange' : 'tag-red'}`}>
            {readinessScore}% ready
          </span>
        </div>
        <div className="card-body">
          <div style={{ marginBottom: 16 }}>
            <div style={{ height: 8, background: '#f3f4f6', borderRadius: 4, overflow: 'hidden' }}>
              <div style={{
                height: '100%', borderRadius: 4, transition: 'width 300ms',
                width: `${readinessScore}%`,
                background: readinessScore >= 80 ? '#10b981' : readinessScore >= 50 ? '#f59e0b' : '#ef4444',
              }} />
            </div>
          </div>
          {Object.entries(
            READINESS_CHECKS.reduce((acc, c) => ({ ...acc, [c.category]: [...(acc[c.category] || []), c] }), {})
          ).map(([category, checks]) => (
            <div key={category} style={{ marginBottom: 14 }}>
              <div style={{ fontSize: '0.62rem', fontWeight: 700, color: '#9ca3af', textTransform: 'uppercase', letterSpacing: '0.8px', marginBottom: 6 }}>
                {category}
              </div>
              {checks.map(c => (
                <div key={c.id}
                  style={{
                    display: 'flex', alignItems: 'center', gap: 10, padding: '8px 10px',
                    borderRadius: 6, cursor: 'pointer', marginBottom: 4,
                    background: checkedItems.has(c.id) ? '#f0fdf4' : 'transparent',
                  }}
                  onClick={() => toggleCheck(c.id)}
                >
                  <div style={{
                    width: 18, height: 18, borderRadius: 4, flexShrink: 0,
                    border: checkedItems.has(c.id) ? '2px solid #10b981' : '1px solid #d1d5db',
                    background: checkedItems.has(c.id) ? '#10b981' : '#fff',
                    display: 'flex', alignItems: 'center', justifyContent: 'center',
                  }}>
                    {checkedItems.has(c.id) && <span style={{ color: '#fff', fontSize: '0.65rem', fontWeight: 700 }}>✓</span>}
                  </div>
                  <div style={{ flex: 1 }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 600, color: checkedItems.has(c.id) ? '#059669' : '#111827' }}>{c.label}</div>
                    <div style={{ fontSize: '0.6rem', color: '#9ca3af', marginTop: 1 }}>{c.desc}</div>
                  </div>
                </div>
              ))}
            </div>
          ))}
        </div>
      </div>

      {/* Feedback Loop */}
      {!allMatch && (
        <div className="card fade-in-up">
          <div className="card-header"><h2>Feedback Loop</h2></div>
          <div className="card-body">
            <div className="pipeline-steps-mini" style={{ justifyContent: 'center' }}>
              {[
                { label: 'Real Metrics', desc: 'From Locust + Prometheus', active: true },
                { label: 'Update Reward', desc: 'Calibrate RL function' },
                { label: 'Re-optimize', desc: 'Run RL with real data' },
                { label: 'Re-test', desc: 'Validate improvement' },
              ].map((step, i) => (
                <div key={i} className="pipeline-step-mini" style={{ textAlign: 'center' }}>
                  <span className={`step-dot ${step.active ? 'active' : ''}`} />
                  <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#111827', marginTop: 6 }}>{step.label}</div>
                  <div style={{ fontSize: '0.58rem', color: '#9ca3af', marginTop: 2 }}>{step.desc}</div>
                </div>
              ))}
            </div>
            <div style={{ textAlign: 'center', marginTop: 20 }}>
              <button className="btn btn-primary" onClick={() => goToStage(2)}>
                Re-optimize with Real Metrics →
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Proceed to Next Stage */}
      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 32, paddingBottom: 32 }}>
        <button 
          className="btn btn-primary" 
          style={{ padding: '16px 32px', fontSize: '1.1rem', background: '#10b981', borderColor: '#10b981' }} 
          onClick={advanceStage}
        >
          Proceed to Chaos Engineering Phase →
        </button>
      </div>
    </div>
  );
}
