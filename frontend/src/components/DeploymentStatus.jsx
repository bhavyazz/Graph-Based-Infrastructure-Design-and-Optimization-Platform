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

  const statusColors = {
    completed: 'var(--color-accent-green)',
    rolled_back: 'var(--color-accent-red)',
    in_progress: 'var(--color-accent-blue)',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div className="card">
        <div className="card-header">
          <h2>🚀 Canary Deployment</h2>
        </div>
        <div className="card-body">
          <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', marginBottom: 'var(--space-4)' }}>
            Simulate a canary deployment of the selected architecture. Traffic is gradually
            shifted in stages (5% → 25% → 50% → 100%) with health checks at each stage.
          </p>

          <button
            className="btn btn-primary"
            onClick={handleSimulate}
            disabled={loading || !architecture}
          >
            {loading ? (
              <span className="loading-spinner"><span className="spinner"></span> Simulating Canary...</span>
            ) : '🐤 Simulate Canary Deploy'}
          </button>
        </div>
      </div>

      {canaryResult && (
        <div className="card">
          <div className="card-header">
            <h2>📋 Deployment Result</h2>
            <span
              className="tag"
              style={{
                background: canaryResult.final_status === 'completed'
                  ? 'rgba(16, 185, 129, 0.15)' : 'rgba(239, 68, 68, 0.15)',
                color: canaryResult.final_status === 'completed'
                  ? 'var(--color-accent-green)' : 'var(--color-accent-red)',
              }}
            >
              {canaryResult.final_status === 'completed' ? '✅ Success' : '❌ Rolled Back'}
            </span>
          </div>
          <div className="card-body">
            {/* Deployment stages */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-4)' }}>
              {canaryResult.stages?.map((stage, idx) => (
                <div key={idx} style={{
                  padding: 'var(--space-4)',
                  background: 'var(--color-bg-input)',
                  borderRadius: 'var(--radius-md)',
                  borderLeft: `3px solid ${stage.health?.healthy ? 'var(--color-accent-green)' : 'var(--color-accent-red)'}`,
                }}>
                  <div style={{
                    display: 'flex', justifyContent: 'space-between',
                    alignItems: 'center', marginBottom: 'var(--space-2)',
                  }}>
                    <span style={{ fontWeight: 600, color: 'var(--color-text-primary)' }}>
                      Stage {stage.stage}: {stage.percentage}% Traffic
                    </span>
                    <span className={`tag ${stage.health?.healthy ? 'tag-green' : 'tag-red'}`}>
                      {stage.health?.healthy ? 'Healthy' : 'Unhealthy'}
                    </span>
                  </div>

                  <div style={{
                    display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)',
                    gap: 'var(--space-3)', fontSize: 'var(--font-size-xs)',
                    color: 'var(--color-text-secondary)',
                  }}>
                    <div>
                      Error Rate: <span style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-mono)' }}>
                        {(stage.metrics?.error_rate * 100).toFixed(2)}%
                      </span>
                    </div>
                    <div>
                      P99 Latency: <span style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-mono)' }}>
                        {stage.metrics?.latency_p99?.toFixed(0)}ms
                      </span>
                    </div>
                    <div>
                      Throughput: <span style={{ color: 'var(--color-text-primary)', fontFamily: 'var(--font-mono)' }}>
                        {stage.metrics?.throughput_rps?.toFixed(0)} RPS
                      </span>
                    </div>
                  </div>

                  {stage.health?.issues?.length > 0 && (
                    <div style={{ marginTop: 'var(--space-2)', fontSize: 'var(--font-size-xs)', color: 'var(--color-accent-red)' }}>
                      ⚠️ {stage.health.issues.join('; ')}
                    </div>
                  )}

                  {/* Progress bar */}
                  <div className="progress-bar" style={{ marginTop: 'var(--space-3)' }}>
                    <div
                      className="progress-bar-fill"
                      style={{
                        width: `${stage.percentage}%`,
                        background: stage.health?.healthy ? 'var(--gradient-success)' : 'var(--gradient-warning)',
                      }}
                    ></div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>
      )}

      {/* Monitoring Links */}
      <div className="card">
        <div className="card-header">
          <h2>📡 Monitoring Dashboard</h2>
        </div>
        <div className="card-body">
          <div className="grid-2">
            <a
              href="http://localhost:3001"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ justifyContent: 'flex-start' }}
            >
              📊 Open Grafana Dashboard
            </a>
            <a
              href="http://localhost:9090"
              target="_blank"
              rel="noopener noreferrer"
              className="btn btn-secondary"
              style={{ justifyContent: 'flex-start' }}
            >
              🔍 Open Prometheus
            </a>
          </div>
        </div>
      </div>
    </div>
  );
}
