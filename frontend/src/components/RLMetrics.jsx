import React from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Area, AreaChart
} from 'recharts';

const CHART_COLORS = {
  blue:   '#3b82f6',
  purple: '#8b5cf6',
  cyan:   '#06b6d4',
  green:  '#10b981',
  orange: '#f59e0b',
};

const ChartTooltip = ({ active, payload, label }) => {
  if (!active || !payload) return null;
  return (
    <div style={{
      background: '#ffffff',
      border: '1px solid rgba(15,23,42,0.10)',
      borderRadius: 8,
      padding: '10px 14px',
      fontSize: 12,
      boxShadow: '0 4px 12px rgba(15,23,42,0.10)',
    }}>
      <p style={{ color: '#94a3b8', marginBottom: 6 }}>{label}</p>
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
          <h2>RL Training Metrics</h2>
        </div>
        <div className="empty-state">
          <div className="empty-icon" style={{ fontSize: 0 }}>
            <svg width="48" height="48" viewBox="0 0 24 24" fill="none" stroke="#8b5cf6" strokeWidth="1.4" strokeLinecap="round" strokeLinejoin="round" style={{ opacity: 0.45 }}>
              <path d="M12 2v4M12 18v4M4.93 4.93l2.83 2.83M16.24 16.24l2.83 2.83M2 12h4M18 12h4M4.93 19.07l2.83-2.83M16.24 7.76l2.83-2.83"/>
            </svg>
          </div>
          <h3>No Training Data</h3>
          <p>Run RL optimization to see training metrics and convergence.</p>
        </div>
      </div>
    );
  }

  const rewardData = (episodeRewards || []).map((reward, i) => ({ episode: i + 1, reward }));

  const stepData = (trainingData || []).map((step, i) => ({
    step:         step.step || i + 1,
    reward:       step.reward || 0,
    total_reward: step.total_reward || 0,
    epsilon:      step.epsilon || 0,
  }));

  const actionCounts = {};
  (trainingData || []).forEach((step) => {
    const action = step.action || 'unknown';
    actionCounts[action] = (actionCounts[action] || 0) + 1;
  });
  const actionData = Object.entries(actionCounts).map(([name, count]) => ({
    name: name.replace(/_/g, ' '),
    count,
  }));

  const axisStyle = { fill: '#94a3b8', fontSize: 11 };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
      <div className="card">
        <div className="card-header">
          <h2>Episode Rewards</h2>
          <span className="tag tag-green">{rewardData.length} episodes</span>
        </div>
        <div className="card-body">
          <ResponsiveContainer width="100%" height={280}>
            <AreaChart data={rewardData}>
              <defs>
                <linearGradient id="rewardGrad" x1="0" y1="0" x2="0" y2="1">
                  <stop offset="0%" stopColor={CHART_COLORS.blue} stopOpacity={0.25} />
                  <stop offset="100%" stopColor={CHART_COLORS.blue} stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" />
              <XAxis dataKey="episode" tick={axisStyle} stroke="rgba(15,23,42,0.10)" />
              <YAxis tick={axisStyle} stroke="rgba(15,23,42,0.10)" />
              <Tooltip content={<ChartTooltip />} />
              <Area type="monotone" dataKey="reward" stroke={CHART_COLORS.blue} fill="url(#rewardGrad)" strokeWidth={2} dot={false} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header">
            <h2>Step Rewards</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={stepData.slice(-100)}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" />
                <XAxis dataKey="step" tick={{ ...axisStyle, fontSize: 10 }} stroke="rgba(15,23,42,0.10)" />
                <YAxis tick={{ ...axisStyle, fontSize: 10 }} stroke="rgba(15,23,42,0.10)" />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="reward" stroke={CHART_COLORS.cyan} strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header">
            <h2>Action Distribution</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={actionData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" />
                <XAxis type="number" tick={{ ...axisStyle, fontSize: 10 }} stroke="rgba(15,23,42,0.10)" />
                <YAxis type="category" dataKey="name" tick={{ ...axisStyle, fontSize: 9 }} stroke="rgba(15,23,42,0.10)" width={100} />
                <Tooltip content={<ChartTooltip />} />
                <Bar dataKey="count" fill={CHART_COLORS.purple} radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {stepData.length > 0 && stepData[0].epsilon !== undefined && (
        <div className="card">
          <div className="card-header">
            <h2>Exploration Rate (epsilon)</h2>
          </div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={stepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="rgba(15,23,42,0.07)" />
                <XAxis dataKey="step" tick={{ ...axisStyle, fontSize: 10 }} stroke="rgba(15,23,42,0.10)" />
                <YAxis tick={{ ...axisStyle, fontSize: 10 }} stroke="rgba(15,23,42,0.10)" domain={[0, 1]} />
                <Tooltip content={<ChartTooltip />} />
                <Line type="monotone" dataKey="epsilon" stroke={CHART_COLORS.orange} strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
