import React, { useState, useCallback } from 'react';
import Sidebar from './components/Sidebar';
import Dashboard from './components/Dashboard';
import ConstraintPanel from './components/ConstraintPanel';
import GraphViewer from './components/GraphViewer';
import RLMetrics from './components/RLMetrics';
import SimulatorPanel from './components/SimulatorPanel';
import ArchitectureComparison from './components/ArchitectureComparison';
import ExplainabilityPanel from './components/ExplainabilityPanel';
import DeploymentStatus from './components/DeploymentStatus';
import * as api from './api';

function App() {
  const [activePanel, setActivePanel] = useState('dashboard');
  const [architectures, setArchitectures] = useState([]);
  const [selectedArch, setSelectedArch] = useState(null);
  const [simResults, setSimResults] = useState({});
  const [trainingSession, setTrainingSession] = useState(null);
  const [trainingData, setTrainingData] = useState(null);
  const [episodeRewards, setEpisodeRewards] = useState(null);
  const [explanations, setExplanations] = useState([]);
  const [improvements, setImprovements] = useState(null);
  const [optimizedArch, setOptimizedArch] = useState(null);
  const [loading, setLoading] = useState(false);
  const [constraints, setConstraints] = useState(null);

  // Generate architectures
  const handleGenerate = useCallback(async (newConstraints, numCandidates) => {
    setLoading(true);
    setConstraints(newConstraints);
    try {
      const result = await api.generateArchitectures(newConstraints, numCandidates);
      setArchitectures(result.architectures);
      if (result.architectures.length > 0) {
        setSelectedArch(result.architectures[0]);
        // Auto-simulate first architecture
        const simResult = await api.simulateArchitecture(result.architectures[0].id);
        setSimResults({ [result.architectures[0].id]: simResult });
      }
      setActivePanel('architectures');
    } catch (err) {
      console.error('Generate failed:', err);
      alert('Failed to generate architectures. Is the backend running on port 8000?');
    } finally {
      setLoading(false);
    }
  }, []);

  // Run simulation
  const handleSimulation = useCallback(async (archId, scenario) => {
    try {
      const result = await api.runSimulation(archId, scenario);
      setSimResults((prev) => ({ ...prev, [archId]: result }));
      return result;
    } catch (err) {
      console.error('Simulation failed:', err);
    }
  }, []);

  // Run RL optimization
  const handleOptimize = useCallback(async () => {
    if (!selectedArch || !constraints) {
      alert('Please generate architectures first');
      return;
    }
    setLoading(true);
    try {
      const result = await api.optimizeArchitecture(selectedArch.id, constraints, 30);
      setTrainingSession(result);
      setEpisodeRewards(result.episode_rewards);

      // Get full session details
      const session = await api.getSession(result.session_id);
      setTrainingData(session.training_history);
      setExplanations(session.explanations);
      setImprovements(session.improvements);

      // Get optimized architecture
      const optArch = await api.getArchitecture(result.optimized_architecture_id);
      setOptimizedArch(optArch);
      setArchitectures((prev) => [...prev, optArch]);

      // Simulate optimized
      const optSim = await api.simulateArchitecture(result.optimized_architecture_id);
      setSimResults((prev) => ({ ...prev, [result.optimized_architecture_id]: optSim }));

      setActivePanel('training');
    } catch (err) {
      console.error('Optimization failed:', err);
      alert('Optimization failed. Check backend console for errors.');
    } finally {
      setLoading(false);
    }
  }, [selectedArch, constraints]);

  // Simulate canary deployment
  const handleSimulateCanary = useCallback(async (archId) => {
    try {
      return await api.simulateCanary(archId);
    } catch (err) {
      console.error('Canary simulation failed:', err);
    }
  }, []);

  // Render active panel
  const renderPanel = () => {
    switch (activePanel) {
      case 'dashboard':
        return (
          <Dashboard
            architectures={architectures}
            simResults={simResults}
            trainingSession={trainingSession}
          />
        );

      case 'constraints':
        return (
          <div>
            <div className="page-header">
              <h1>Infrastructure Constraints</h1>
              <p>Define requirements to generate optimized architecture candidates</p>
            </div>
            <ConstraintPanel onGenerate={handleGenerate} loading={loading} />
          </div>
        );

      case 'architectures':
        return (
          <div>
            <div className="page-header">
              <h1>Generated Architectures</h1>
              <p>Select an architecture to view, simulate, or optimize</p>
            </div>

            {architectures.length === 0 ? (
              <div className="card">
                <div className="empty-state">
                  <div className="empty-icon">🏗️</div>
                  <h3>No Architectures Generated</h3>
                  <p>Go to Constraints panel to define requirements and generate architectures.</p>
                  <button className="btn btn-primary" onClick={() => setActivePanel('constraints')}>
                    ⚙️ Set Constraints
                  </button>
                </div>
              </div>
            ) : (
              <div>
                <div style={{ display: 'flex', gap: 'var(--space-3)', marginBottom: 'var(--space-6)', flexWrap: 'wrap' }}>
                  {architectures.map((arch) => (
                    <button
                      key={arch.id}
                      className={`btn ${selectedArch?.id === arch.id ? 'btn-primary' : 'btn-secondary'}`}
                      onClick={() => {
                        setSelectedArch(arch);
                        if (!simResults[arch.id]) {
                          handleSimulation(arch.id, 'normal');
                        }
                      }}
                    >
                      {arch.name} ({arch.nodes?.length} nodes)
                    </button>
                  ))}
                </div>

                {selectedArch && (
                  <div style={{ display: 'flex', gap: 'var(--space-3)', marginBottom: 'var(--space-6)' }}>
                    <button
                      className="btn btn-success"
                      onClick={handleOptimize}
                      disabled={loading}
                    >
                      {loading ? (
                        <span className="loading-spinner"><span className="spinner"></span> Optimizing...</span>
                      ) : '🧠 Run RL Optimization'}
                    </button>
                  </div>
                )}

                {/* Architecture details */}
                {selectedArch && (
                  <div className="card" style={{ marginBottom: 'var(--space-6)' }}>
                    <div className="card-header">
                      <h2>📋 {selectedArch.name}</h2>
                      <span className="tag tag-purple">
                        {selectedArch.metadata?.complexity_tier || 'standard'}
                      </span>
                    </div>
                    <div className="card-body">
                      <div className="stats-grid">
                        <div className="stat-card">
                          <div className="stat-icon blue">🔗</div>
                          <div className="stat-value">{selectedArch.nodes?.length}</div>
                          <div className="stat-label">Nodes</div>
                        </div>
                        <div className="stat-card">
                          <div className="stat-icon purple">📡</div>
                          <div className="stat-value">{selectedArch.edges?.length}</div>
                          <div className="stat-label">Edges</div>
                        </div>
                        <div className="stat-card">
                          <div className="stat-icon orange">💰</div>
                          <div className="stat-value">
                            ${selectedArch.metadata?.total_monthly_cost?.toFixed(0) || '—'}
                          </div>
                          <div className="stat-label">Monthly Cost</div>
                        </div>
                      </div>

                      {/* Component list */}
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: 'var(--space-2)', marginTop: 'var(--space-4)' }}>
                        {selectedArch.nodes?.map((node) => (
                          <span key={node.id} className={`tag tag-${
                            node.component_type === 'postgresql' ? 'green' :
                            node.component_type === 'redis_cache' ? 'red' :
                            node.component_type === 'load_balancer' ? 'purple' :
                            node.component_type === 'message_queue' ? 'orange' :
                            node.component_type === 'api_gateway' ? 'blue' : 'cyan'
                          }`}>
                            {node.label}
                          </span>
                        ))}
                      </div>
                    </div>
                  </div>
                )}
              </div>
            )}
          </div>
        );

      case 'graph':
        return (
          <div>
            <div className="page-header">
              <h1>Architecture Graph</h1>
              <p>Interactive topology visualization of the selected architecture</p>
            </div>
            {architectures.length > 1 && (
              <div style={{ display: 'flex', gap: 'var(--space-2)', marginBottom: 'var(--space-4)', flexWrap: 'wrap' }}>
                {architectures.map((arch) => (
                  <button
                    key={arch.id}
                    className={`btn btn-sm ${selectedArch?.id === arch.id ? 'btn-primary' : 'btn-secondary'}`}
                    onClick={() => setSelectedArch(arch)}
                  >
                    {arch.name}
                  </button>
                ))}
              </div>
            )}
            <GraphViewer architecture={selectedArch} />
          </div>
        );

      case 'training':
        return (
          <div>
            <div className="page-header">
              <h1>RL Training Metrics</h1>
              <p>Reinforcement Learning optimization progress and convergence</p>
            </div>
            {!trainingSession && selectedArch && (
              <div style={{ marginBottom: 'var(--space-6)' }}>
                <button className="btn btn-primary" onClick={handleOptimize} disabled={loading}>
                  {loading ? (
                    <span className="loading-spinner"><span className="spinner"></span> Training...</span>
                  ) : '🧠 Start RL Training'}
                </button>
              </div>
            )}
            <RLMetrics trainingData={trainingData} episodeRewards={episodeRewards} />
          </div>
        );

      case 'simulator':
        return (
          <div>
            <div className="page-header">
              <h1>Infrastructure Simulator</h1>
              <p>Test architectures under various traffic and failure scenarios</p>
            </div>
            <SimulatorPanel
              architecture={selectedArch}
              simResult={selectedArch ? simResults[selectedArch.id] : null}
              onRunSimulation={handleSimulation}
            />
          </div>
        );

      case 'comparison':
        return (
          <div>
            <div className="page-header">
              <h1>Architecture Comparison</h1>
              <p>Compare performance metrics across architecture candidates</p>
            </div>
            <ArchitectureComparison architectures={architectures} simResults={simResults} />
          </div>
        );

      case 'deployment':
        return (
          <div>
            <div className="page-header">
              <h1>Deployment Management</h1>
              <p>Canary deployment with staged rollout and auto-rollback</p>
            </div>
            <DeploymentStatus
              architecture={optimizedArch || selectedArch}
              onSimulateCanary={handleSimulateCanary}
            />
          </div>
        );

      case 'monitoring':
        return (
          <div>
            <div className="page-header">
              <h1>Monitoring Pipeline</h1>
              <p>Real-time infrastructure metrics and simulator calibration</p>
            </div>
            <div className="grid-2">
              <div className="card">
                <div className="card-header"><h2>📡 Prometheus</h2></div>
                <div className="card-body">
                  <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', marginBottom: 'var(--space-4)' }}>
                    Scrapes metrics from NGINX, backend services, and containers.
                    Monitors latency, throughput, error rates, and resource usage.
                  </p>
                  <a href="http://localhost:9090" target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                    🔍 Open Prometheus
                  </a>
                </div>
              </div>
              <div className="card">
                <div className="card-header"><h2>📊 Grafana</h2></div>
                <div className="card-body">
                  <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', marginBottom: 'var(--space-4)' }}>
                    Real-time dashboards for infrastructure monitoring.
                    Visualizes all Prometheus metrics with customizable panels.
                  </p>
                  <a href="http://localhost:3001" target="_blank" rel="noopener noreferrer" className="btn btn-secondary">
                    📊 Open Grafana
                  </a>
                </div>
              </div>
            </div>
            <div className="card" style={{ marginTop: 'var(--space-6)' }}>
              <div className="card-header"><h2>🔄 Simulator Calibration</h2></div>
              <div className="card-body">
                <p style={{ color: 'var(--color-text-secondary)', fontSize: 'var(--font-size-sm)', marginBottom: 'var(--space-4)' }}>
                  The calibration loop compares simulator predictions with real-world metrics,
                  detects mismatches, and updates simulator parameters for improved accuracy.
                </p>
                <button
                  className="btn btn-primary"
                  onClick={async () => {
                    try {
                      const result = await api.calibrateSimulator();
                      alert(`Calibration complete: ${result.calibration_results?.length || 0} parameters updated`);
                    } catch (err) {
                      alert('Calibration failed: ' + err.message);
                    }
                  }}
                >
                  🔄 Run Calibration
                </button>
              </div>
            </div>
          </div>
        );

      case 'explainability':
        return (
          <div>
            <div className="page-header">
              <h1>Explainability Layer</h1>
              <p>Understanding why architectural decisions were made</p>
            </div>
            <ExplainabilityPanel explanations={explanations} improvements={improvements} />
          </div>
        );

      default:
        return <Dashboard architectures={architectures} simResults={simResults} trainingSession={trainingSession} />;
    }
  };

  return (
    <div className="app-layout">
      <Sidebar activePanel={activePanel} onPanelChange={setActivePanel} />
      <main className="main-content">
        {renderPanel()}
      </main>
    </div>
  );
}

export default App;
