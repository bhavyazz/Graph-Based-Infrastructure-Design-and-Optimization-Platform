import React, { useState } from 'react';

export default function DeploymentStatus({ architecture, onSimulateCanary }) {
  const [canaryResult, setCanaryResult] = useState(null);
  const [loading, setLoading] = useState(false);

  const handleSimulate = async () => {
    if (!architecture || !onSimulateCanary) return;
    setLoading(true);
    try {
      const result = await onSimulateCanary(architecture.id);
      setCanaryResult(result);
    } catch (err) {
      console.error('Canary simulation failed:', err);
    } finally {
      setLoading(false);
    }
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
      <div className="card">
        <div className="card-header"><h2>Canary Deployment</h2></div>
        <div className="card-body">
          <p style={{ color: '#6b7280', fontSize: '0.85rem', marginBottom: '16px', lineHeight: 1.6 }}>
            Simulate a canary deployment of the selected architecture. Traffic is gradually
            shifted in stages (5% → 25% → 50% → 100%) with health checks at each stage.
          </p>
          <button className="btn btn-primary" onClick={handleSimulate} disabled={loading || !architecture}>
            {loading ? (<span className="loading-spinner"><span className="spinner"></span> Simulating Canary...</span>) : 'Simulate Canary Deploy'}
          </button>
        </div>
      </div>

      {canaryResult && (
        <div className="card">
          <div className="card-header">
            <h2>Deployment Result</h2>
            <span className={`tag ${canaryResult.final_status === 'completed' ? 'tag-green' : 'tag-red'}`}>
              {canaryResult.final_status === 'completed' ? 'Success' : 'Rolled Back'}
            </span>
          </div>
          <div className="card-body">
            <div style={{ display: 'flex', flexDirection: 'column', gap: '12px' }}>
              {canaryResult.stages?.map((stage, idx) => (
                <div key={idx} style={{
                  padding: '16px', background: '#f9fafb', borderRadius: '12px',
                  borderLeft: `3px solid ${stage.health?.healthy ? '#059669' : '#dc2626'}`,
                }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px' }}>
                    <span style={{ fontWeight: 700, color: '#111827', fontSize: '0.88rem' }}>
                      Stage {stage.stage}: {stage.percentage}% Traffic
                    </span>
                    <span className={`tag ${stage.health?.healthy ? 'tag-green' : 'tag-red'}`}>
                      {stage.health?.healthy ? 'Healthy' : 'Unhealthy'}
                    </span>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '10px', fontSize: '0.78rem', color: '#6b7280' }}>
                    <div>Error Rate: <span style={{ color: '#111827', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{(stage.metrics?.error_rate * 100).toFixed(2)}%</span></div>
                    <div>P99 Latency: <span style={{ color: '#111827', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{stage.metrics?.latency_p99?.toFixed(0)}ms</span></div>
                    <div>Throughput: <span style={{ color: '#111827', fontFamily: 'var(--font-mono)', fontWeight: 600 }}>{stage.metrics?.throughput_rps?.toFixed(0)} RPS</span></div>
                  </div>
                  {stage.health?.issues?.length > 0 && (
                    <div style={{ marginTop: '8px', fontSize: '0.75rem', color: '#dc2626', fontWeight: 500 }}>
                      Warning: {stage.health.issues.join('; ')}
                    </div>
                  )}
                  <div className="progress-bar" style={{ marginTop: '10px' }}>
                    <div className="progress-bar-fill" style={{
                      width: `${stage.percentage}%`,
                      background: stage.health?.healthy ? '#059669' : '#dc2626',
                    }}></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      <div className="card">
        <div className="card-header"><h2>Monitoring Dashboard</h2></div>
        <div className="card-body">
          <div className="grid-2">
            <a href="http://localhost:3001" target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
              Open Grafana Dashboard
            </a>
            <a href="http://localhost:9090" target="_blank" rel="noopener noreferrer" className="btn btn-secondary" style={{ justifyContent: 'flex-start' }}>
              Open Prometheus
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
