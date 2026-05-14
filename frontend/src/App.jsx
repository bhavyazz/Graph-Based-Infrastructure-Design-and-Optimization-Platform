import React from 'react';
import Sidebar from './components/Sidebar';
import ConstraintPanel from './components/ConstraintPanel';
import CandidateSelector from './components/CandidateSelector';
import LiveRLOptimizer from './components/LiveRLOptimizer';
import ECommerceStorefront from './components/ECommerceStorefront';
import MetricsComparison from './components/MetricsComparison';
import ChaosEngineering from './components/ChaosEngineering';
import useStore from './store/useStore';

const STAGE_TITLES = [
  'Define Requirements',
  'Review Candidates',
  'RL Optimization',
  'E-Commerce Test',
  'Validate Results',
  'Chaos Engineering'
];

function PipelineStepper({ stage, stageCompleted }) {
  return (
    <div className="pipeline-stepper">
      {STAGE_TITLES.map((title, i) => {
        const isDone = stageCompleted[i];
        const isActive = stage === i;
        const isPast = i < stage;

        return (
          <React.Fragment key={i}>
            <div className={`stepper-step ${isActive ? 'active' : ''} ${isDone || isPast ? 'done' : ''}`}>
              <div className="stepper-circle">
                {isDone || isPast ? (
                  <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round">
                    <polyline points="20 6 9 17 4 12" />
                  </svg>
                ) : (
                  <span>{i + 1}</span>
                )}
              </div>
              <span className="stepper-label">{title}</span>
            </div>
            {i < STAGE_TITLES.length - 1 && (
              <div className={`stepper-line ${isPast || isDone ? 'done' : ''}`} />
            )}
          </React.Fragment>
        );
      })}
    </div>
  );
}

function App() {
  const stage = useStore((s) => s.stage);
  const stageCompleted = useStore((s) => s.stageCompleted);
  const setStage = useStore((s) => s.setStage);

  const renderStage = () => {
    switch (stage) {
      case 0: return <ConstraintPanel />;
      case 1: return <CandidateSelector />;
      case 2: return <LiveRLOptimizer />;
      case 3: return <ECommerceStorefront />;
      case 4: return <MetricsComparison />;
      case 5: return <ChaosEngineering />;
      default: return <ConstraintPanel />;
    }
  };

  return (
    <div className="app-layout">
      <Sidebar
        stage={stage}
        stageCompleted={stageCompleted}
        onStageChange={setStage}
      />
      <main className="main-content">
        <PipelineStepper stage={stage} stageCompleted={stageCompleted} />
        <div className="stage-content fade-in-up" key={stage}>
          {renderStage()}
        </div>
      </main>
    </div>
  );
}

export default App;
