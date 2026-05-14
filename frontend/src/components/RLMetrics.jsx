import React from 'react';
import {
  LineChart, Line, BarChart, Bar, XAxis, YAxis, CartesianGrid,
  Tooltip, ResponsiveContainer, Area, AreaChart
} from 'recharts';

const CustomTooltip = ({ active, payload, label }) => {
  if (!active || !payload) return null;
  return (
    <div style={{
      background: '#fff', border: '1px solid #e5e7eb', borderRadius: '10px',
      padding: '10px 14px', fontSize: '12px', boxShadow: '0 4px 12px rgba(0,0,0,0.06)',
    }}>
      <p style={{ color: '#9ca3af', marginBottom: '4px', fontWeight: 600 }}>{label}</p>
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
        <div className="card-header"><h2>RL Training Metrics</h2></div>
        <div className="empty-state">
          <div className="empty-icon" style={{ fontSize: '2rem', opacity: 0.15, fontWeight: 900 }}>RL</div>
          <h3>No Training Data</h3>
          <p>Run RL optimization to see training metrics and convergence.</p>
        </div>
      </div>
    );
  }

  const rewardData = (episodeRewards || []).map((reward, i) => ({ episode: i + 1, reward }));
  const stepData = (trainingData || []).map((step, i) => ({
    step: step.step || i + 1, reward: step.reward || 0, epsilon: step.epsilon || 0,
  }));

  const actionCounts = {};
  (trainingData || []).forEach((step) => {
    const action = step.action || 'unknown';
    actionCounts[action] = (actionCounts[action] || 0) + 1;
  });
  const actionData = Object.entries(actionCounts).map(([name, count]) => ({
    name: name.replace(/_/g, ' '), count,
  }));

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '16px' }}>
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
                  <stop offset="0%" stopColor="#111827" stopOpacity={0.08} />
                  <stop offset="100%" stopColor="#111827" stopOpacity={0} />
                </linearGradient>
              </defs>
              <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
              <XAxis dataKey="episode" stroke="#d1d5db" fontSize={11} />
              <YAxis stroke="#d1d5db" fontSize={11} />
              <Tooltip content={<CustomTooltip />} />
              <Area type="monotone" dataKey="reward" stroke="#111827" fill="url(#rewardGrad)" strokeWidth={2} />
            </AreaChart>
          </ResponsiveContainer>
        </div>
      </div>

      <div className="grid-2">
        <div className="card">
          <div className="card-header"><h2>Step Rewards</h2></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <LineChart data={stepData.slice(-100)}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="step" stroke="#d1d5db" fontSize={10} />
                <YAxis stroke="#d1d5db" fontSize={10} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="reward" stroke="#6366f1" strokeWidth={1.5} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>

        <div className="card">
          <div className="card-header"><h2>Action Distribution</h2></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={200}>
              <BarChart data={actionData} layout="vertical">
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis type="number" stroke="#d1d5db" fontSize={10} />
                <YAxis type="category" dataKey="name" stroke="#d1d5db" fontSize={9} width={100} />
                <Tooltip content={<CustomTooltip />} />
                <Bar dataKey="count" fill="#111827" radius={[0, 4, 4, 0]} />
              </BarChart>
            </ResponsiveContainer>
          </div>
        </div>
      </div>

      {stepData.length > 0 && stepData[0].epsilon !== undefined && (
        <div className="card">
          <div className="card-header"><h2>Exploration Rate</h2></div>
          <div className="card-body">
            <ResponsiveContainer width="100%" height={150}>
              <LineChart data={stepData}>
                <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                <XAxis dataKey="step" stroke="#d1d5db" fontSize={10} />
                <YAxis stroke="#d1d5db" fontSize={10} domain={[0, 1]} />
                <Tooltip content={<CustomTooltip />} />
                <Line type="monotone" dataKey="epsilon" stroke="#f59e0b" strokeWidth={2} dot={false} />
              </LineChart>
            </ResponsiveContainer>
          </div>
        </div>
      )}
    </div>
  );
}
