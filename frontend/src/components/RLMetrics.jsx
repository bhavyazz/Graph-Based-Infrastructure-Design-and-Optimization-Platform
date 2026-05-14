import React from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Legend, Area, AreaChart
} from 'recharts';

const CHART_COLORS = {
  blue: '#3b82f6',
  purple: '#8b5cf6',
  cyan: '#06b6d4',
  green: '#10b981',
  orange: '#f59e0b',
  red: '#ef4444',
  pink: '#ec4899',
};

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload) return null;
  return (
    <div style={{
      background: '#1a1f35',
      border: '1px solid rgba(99, 115, 171, 0.3)',
      borderRadius: '8px',
      padding: '10px 14px',
      fontSize: '12px',
      boxShadow: '0 4px 12px rgba(0,0,0,0.4)',
    }}>
      <p style={{ color: '#8b93b0', marginBottom: '6px' }}>{label}</p>
      {payload.map((entry, i) => (
        <p key={i} style={{ color: entry.color, margin: '2px 0' }}>
          {entry.name}: <strong>{typeof entry.value === 'number' ? entry.value.toFixed(3) : entry.value}</strong>
        </p>
      ))}
    </div>
  );
};

export default function RLMetrics({ trainingData, episodeRewards }) {
  if (!trainingData && !episodeRewards) {
    return (
      <div className="card">
        <div className="card-header">
          <h2>🧠 RL Training Metrics</h2>
        </div>
        <div className="empty-state">
          <div className="empty-icon">🎯</div>
          <h3>No Training Data</h3>
          <p>Run RL optimization to see training metrics and convergence.</p>
        </div>
      </div>
    );
  }

  // Prepare episode reward data
  const rewardData = (episodeRewards || []).map((reward, i) => ({
    episode: i + 1,
    reward: reward,
  }));

  // Prepare step metrics
  const stepData = (trainingData || []).map((step, i) => ({
    step: step.step || i + 1,
    reward: step.reward || 0,
    total_reward: step.total_reward || 0,
    epsilon: step.epsilon || 0,
  }));

  // Action distribution
  const actionCounts = {};
  (trainingData || []).forEach((step) => {
    const action = step.action || 'unknown';
    actionCounts[action] = (actionCounts[action] || 0) + 1;
  });
  const actionData = Object.entries(actionCounts).map(([name, count]) => ({
    name: name.replace(/_/g, ' '),
    count,
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      {/* Episode Rewards */}
      <div className="card">
        <div className="card-header">
          <h2>🧠 Episode Rewards</h2>
          <span className="tag tag-green">{rewardData.length} episodes</span>
        </div>
        <div className="card-body">
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={rewardData}>
              <defs>
                <linearGradient id="rewardGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_COLORS.blue} stopOpacity={0.3} />
                  <stop offset="100%" stopColor={CHART_COLORS.blue} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,115,171,0.1)" />
              <XAxis dataKey="episode" stroke="#5a6380" fontSize={11} />
              <YAxis stroke="#5a6380" fontSize={11} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="reward" stroke={CHART_COLORS.blue} fill="url(#rewardGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid-2">
        {/* Step Rewards */}
        <div className="card">
          <div className="card-header">
            <h2>📉 Step Rewards</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={stepData.slice(-100)}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,115,171,0.1)" />
                <XAxis dataKey="step" stroke="#5a6380" fontSize={10} />
                <YAxis stroke="#5a6380" fontSize={10} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="reward" stroke={CHART_COLORS.cyan} strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        {/* Action Distribution */}
        <div className="card">
          <div className="card-header">
            <h2>🎯 Action Distribution</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={actionData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,115,171,0.1)" />
                <XAxis type="number" stroke="#5a6380" fontSize={10} />
                <YAxis type="category" dataKey="name" stroke="#5a6380" fontSize={9} width={100} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" fill={CHART_COLORS.purple} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {/* Exploration Rate */}
      {stepData.length > 0 && stepData[0].epsilon !== undefined && (
        <div className="card">
          <div className="card-header">
            <h2>🔍 Exploration Rate (ε)</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={stepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(99,115,171,0.1)" />
                <XAxis dataKey="step" stroke="#5a6380" fontSize={10} />
                <YAxis stroke="#5a6380" fontSize={10} domain={[0, 1]} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="epsilon" stroke={CHART_COLORS.orange} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
