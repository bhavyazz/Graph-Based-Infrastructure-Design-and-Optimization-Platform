import React, { useEffect, useRef, useMemo, useState } from 'react';
import ReactFlow, {
  Controls, Background, useNodesState, useEdgesState, MarkerType, Handle, Position,
} from 'reactflow';
import dagre from 'dagre';
import {
  AreaChart, Area, BarChart, Bar,
  XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer,
} from 'recharts';
import 'reactflow/dist/style.css';
import useStore from '../store/useStore';

const NODE_COLORS = {
  api_gateway: '#3b82f6', load_balancer: '#8b5cf6',
  backend_service: '#06b6d4', service_replica: '#06b6d4',
  postgresql: '#10b981', redis_cache: '#ef4444',
  message_queue: '#f59e0b', worker_service: '#ec4899', cdn: '#6366f1',
};

const NODE_ICONS = {
  api_gateway: 'GW', load_balancer: 'LB', backend_service: 'SVC',
  service_replica: 'REP', postgresql: 'PG', redis_cache: 'RD',
  message_queue: 'MQ', worker_service: 'WRK', cdn: 'CDN',
};

function AnimatedNode({ data }) {
  const color = NODE_COLORS[data.component_type] || '#6b7280';
  const icon = NODE_ICONS[data.component_type] || '?';
  const isNew = data.isNew;
  const isActive = data.isActive;

  return (
    <div
      className={`arch-node ${data.component_type || ''} ${isNew ? 'node-new' : ''} ${isActive ? 'node-active-pulse' : ''}`}
      style={{
        borderColor: isActive ? color : undefined,
        boxShadow: isActive ? `0 0 20px ${color}40` : isNew ? `0 0 24px ${color}55` : undefined,
        borderWidth: isNew || isActive ? 3 : 2,
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: color, width: 6, height: 6, border: '2px solid #fff' }} />
      <div style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 32, height: 24, borderRadius: 6, background: `${color}18`, color,
        fontSize: 10, fontWeight: 700, fontFamily: 'var(--font-mono)',
      }}>{icon}</div>
      <div className="node-label">{data.label}</div>
      <div className="node-type">{(data.component_type || '').replace(/_/g, ' ')}</div>
      {data.metadata && (
        <div className="node-metrics">
          {data.metadata.latency_ms?.toFixed(0)}ms · {data.metadata.replicas || 1}x
        </div>
      )}
      {isNew && <div style={{ position: 'absolute', top: -8, right: -8, background: '#10b981', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 6 }}>NEW</div>}
      <Handle type="source" position={Position.Bottom} style={{ background: color, width: 6, height: 6, border: '2px solid #fff' }} />
    </div>
  );
}

const nodeTypes = { animatedNode: AnimatedNode };

function layoutGraph(rawNodes, rawEdges) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 80, ranksep: 100, marginx: 40, marginy: 40 });
  rawNodes.forEach((n) => g.setNode(n.id, { width: 170, height: 100 }));
  rawEdges.forEach((e) => {
    // Only add edge if both nodes exist
    if (rawNodes.find(n => n.id === e.source) && rawNodes.find(n => n.id === e.target)) {
      g.setEdge(e.source, e.target);
    }
  });
  dagre.layout(g);
  return rawNodes.map((n) => {
    const pos = g.node(n.id);
    if (!pos) return { ...n, position: { x: 0, y: 0 } };
    return { ...n, position: { x: pos.x - 85, y: pos.y - 50 } };
  });
}

const EDGE_COLORS = {
  sync_http: '#94a3b8', async_queue: '#f59e0b', replication: '#10b981',
  cache_read: '#ef4444', cache_write: '#ef4444',
};

const EDGE_LABELS = {
  sync_http: 'HTTP', async_queue: 'Queue', replication: 'Replica',
  cache_read: 'Cache', cache_write: 'Cache',
};

function MiniTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '6px 10px', fontSize: 11, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      {payload.map((e, i) => (
        <div key={i} style={{ color: e.color || '#111' }}>{e.name}: <b>{typeof e.value === 'number' ? e.value.toFixed(3) : e.value}</b></div>
      ))}
    </div>
  );
}

export default function LiveRLOptimizer() {
  const rlStatus = useStore((s) => s.rlStatus);
  const rlEpisodes = useStore((s) => s.rlEpisodes);
  const rlJobId = useStore((s) => s.rlJobId);
  const startRL = useStore((s) => s.startRL);
  const advanceStage = useStore((s) => s.advanceStage);
  const candidates = useStore((s) => s.candidates);
  const selectedCandidateIdx = useStore((s) => s.selectedCandidateIdx);

  // Keep track of base node IDs to detect new ones
  const baseNodeIds = useRef(new Set());

  useEffect(() => {
    const arch = candidates[selectedCandidateIdx ?? 0];
    if (arch?.nodes) {
      baseNodeIds.current = new Set(arch.nodes.map(n => n.id));
    }
  }, [candidates, selectedCandidateIdx]);

  // Auto-start RL
  useEffect(() => {
    if (!rlJobId && candidates.length > 0) {
      startRL();
    }
  }, []);

  const currentEp = rlStatus?.currentEpisode || rlEpisodes[rlEpisodes.length - 1] || null;
  const currentGraph = currentEp?.graph_json || (candidates[selectedCandidateIdx ?? 0] || null);
  const isRunning = rlStatus?.status === 'running' || rlStatus?.status === 'starting';
  const isCompleted = rlStatus?.status === 'completed';

  // Build flow nodes/edges
  const { flowNodes, flowEdges } = useMemo(() => {
    if (!currentGraph?.nodes) return { flowNodes: [], flowEdges: [] };

    const rawNodes = currentGraph.nodes.map((node) => ({
      id: node.id,
      type: 'animatedNode',
      position: { x: 0, y: 0 },
      data: {
        label: node.label,
        component_type: node.component_type,
        metadata: node.metadata,
        isNew: currentEp?.newNodeId === node.id,
        isActive: currentEp?.activeNodeId === node.id && isRunning,
      },
    }));

    const validNodeIds = new Set(rawNodes.map(n => n.id));
    const rawEdgesDagre = (currentGraph.edges || [])
      .filter(e => validNodeIds.has(e.source) && validNodeIds.has(e.target))
      .map(e => ({ source: e.source, target: e.target }));

    const laidOut = layoutGraph(rawNodes, rawEdgesDagre);

    const edges = (currentGraph.edges || [])
      .filter(e => validNodeIds.has(e.source) && validNodeIds.has(e.target))
      .map((edge, idx) => ({
        id: `e-${edge.source}-${edge.target}`,
        source: edge.source,
        target: edge.target,
        animated: isRunning || edge.edge_type === 'async_queue',
        style: {
          stroke: EDGE_COLORS[edge.edge_type] || '#94a3b8',
          strokeWidth: 2,
        },
        markerEnd: {
          type: MarkerType.ArrowClosed,
          color: EDGE_COLORS[edge.edge_type] || '#94a3b8',
          width: 16,
          height: 16,
        },
        label: EDGE_LABELS[edge.edge_type] || '',
        labelStyle: { fill: '#9ca3af', fontSize: 9, fontWeight: 600 },
        labelBgStyle: { fill: '#fff', fillOpacity: 0.9 },
        labelBgPadding: [3, 5],
        labelBgBorderRadius: 4,
      }));

    return { flowNodes: laidOut, flowEdges: edges };
  }, [currentGraph, currentEp, isRunning]);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  useEffect(() => {
    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [flowNodes, flowEdges]);

  // Charts
  const rewardData = rlEpisodes.map((ep) => ({
    ep: ep.episode + 1,
    reward: ep.reward,
  }));

  const actionCounts = {};
  rlEpisodes.forEach((ep) => {
    if (ep.is_graph_change) {
      const a = ep.action_taken || 'unknown';
      actionCounts[a] = (actionCounts[a] || 0) + 1;
    }
  });
  const actionData = Object.entries(actionCounts).map(([name, count]) => ({
    name: name.replace(/_/g, ' ').substring(0, 20), count,
  }));

  const latestMetrics = currentEp?.metrics || {};
  const nodeCount = currentGraph?.nodes?.length || 0;
  const edgeCount = currentGraph?.edges?.length || 0;
  const addedNodes = nodeCount - (candidates[selectedCandidateIdx ?? 0]?.nodes?.length || 0);

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
          <div className="stage-badge">3</div>
          <div>
            <h1>RL Optimization — Live</h1>
            <p>Watch the RL agent add, remove, and reconfigure services in real-time</p>
          </div>
        </div>
      </div>

      {/* Status bar */}
      <div className="card" style={{ marginBottom: 16, padding: '14px 20px' }}>
        <div style={{ display: 'flex', alignItems: 'center', gap: 16 }}>
          <div style={{ flex: 1 }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 6 }}>
              <span style={{ fontSize: 13, fontWeight: 600, display: 'flex', alignItems: 'center', gap: 8 }}>
                {isRunning && <span className="live-dot" />}
                {isRunning ? 'Optimizing...' : isCompleted ? '✓ Optimization Complete' : 'Starting...'}
              </span>
              <span style={{ fontSize: 13, fontFamily: 'var(--font-mono)', fontWeight: 700 }}>
                {rlStatus?.progress_pct || 0}%
              </span>
            </div>
            <div style={{ background: '#f3f4f6', borderRadius: 4, height: 6 }}>
              <div style={{
                width: `${rlStatus?.progress_pct || 0}%`, height: '100%',
                background: isCompleted ? '#10b981' : '#111827',
                borderRadius: 4, transition: 'width 0.3s',
              }} />
            </div>
          </div>
          <span style={{ fontSize: '0.72rem', fontFamily: 'var(--font-mono)', color: '#6b7280' }}>
            Ep {(currentEp?.episode || 0) + 1}/40
          </span>
          {currentEp?.action_desc && (
            <span className={`tag ${currentEp.is_graph_change ? 'tag-green' : 'tag-blue'}`}
              style={{ animation: isRunning ? 'pulse 1.5s infinite' : 'none' }}>
              {currentEp.is_graph_change ? '◆ ' : ''}{currentEp.action_desc}
            </span>
          )}
          {isCompleted && (
            <button className="btn btn-primary btn-sm" onClick={advanceStage}>
              Test on E-Commerce →
            </button>
          )}
        </div>
        {/* Graph change indicator */}
        {addedNodes !== 0 && (
          <div style={{ marginTop: 8, fontSize: '0.72rem', color: '#059669', fontWeight: 600, display: 'flex', gap: 12 }}>
            <span>● {nodeCount} nodes</span>
            <span>● {edgeCount} edges</span>
            <span>● {addedNodes > 0 ? `+${addedNodes}` : addedNodes} nodes vs baseline</span>
          </div>
        )}
      </div>

      {/* Main: Graph + Metrics */}
      <div className="rl-layout">
        <div className="rl-graph-panel">
          <div className="card" style={{ height: '100%' }}>
            <div className="card-header">
              <h2>Live Architecture Graph</h2>
              <div style={{ display: 'flex', gap: 6 }}>
                <span className="tag tag-blue">{nodeCount} nodes</span>
                <span className="tag tag-purple">{edgeCount} edges</span>
              </div>
            </div>
            <div className="graph-container" style={{ height: 450 }}>
              <ReactFlow
                nodes={nodes}
                edges={edges}
                onNodesChange={onNodesChange}
                onEdgesChange={onEdgesChange}
                nodeTypes={nodeTypes}
                fitView
                fitViewOptions={{ padding: 0.15 }}
                minZoom={0.25}
                maxZoom={2}
                attributionPosition="bottom-left"
                defaultEdgeOptions={{ type: 'smoothstep' }}
              >
                <Background color="#e5e7eb" gap={20} size={1} />
                <Controls />
              </ReactFlow>
            </div>
            {/* Legend */}
            <div className="graph-legend" style={{ marginTop: 10 }}>
              {Object.entries(NODE_COLORS).map(([type, color]) => (
                <div key={type} className="legend-item">
                  <div className="legend-dot" style={{ background: color }} />
                  <span>{type.replace(/_/g, ' ')}</span>
                </div>
              ))}
            </div>
          </div>
        </div>

        <div className="rl-metrics-panel">
          {/* Live metrics */}
          <div className="card">
            <div className="card-header"><h2>Live Metrics</h2></div>
            <div className="card-body">
              {[
                { label: 'P99 Latency', value: `${latestMetrics.avg_latency_ms?.toFixed(1) || '--'}ms`, color: '#3b82f6', pct: Math.max(0, 100 - (latestMetrics.avg_latency_ms || 0) / 2) },
                { label: 'Monthly Cost', value: `$${latestMetrics.total_cost_monthly?.toFixed(0) || '--'}`, color: '#f59e0b', pct: Math.max(0, 100 - (latestMetrics.total_cost_monthly || 0) / 100) },
                { label: 'Reliability', value: `${((latestMetrics.reliability || 0) * 100).toFixed(3)}%`, color: '#10b981', pct: (latestMetrics.reliability || 0) * 100 },
                { label: 'Throughput', value: `${latestMetrics.throughput_rps?.toFixed(0) || '--'} RPS`, color: '#8b5cf6', pct: Math.min(100, (latestMetrics.throughput_rps || 0) / 150) },
              ].map((m) => (
                <div key={m.label} style={{ marginBottom: 14 }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                    <span style={{ fontSize: '0.72rem', color: '#6b7280', fontWeight: 500 }}>{m.label}</span>
                    <span style={{ fontSize: '0.75rem', fontFamily: 'var(--font-mono)', fontWeight: 700, color: m.color }}>{m.value}</span>
                  </div>
                  <div style={{ height: 5, background: '#f3f4f6', borderRadius: 99 }}>
                    <div style={{ height: '100%', width: `${Math.min(100, m.pct)}%`, background: m.color, borderRadius: 99, transition: 'width 0.3s' }} />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Reward curve */}
          <div className="card">
            <div className="card-header"><h2>Reward Curve</h2></div>
            <div className="card-body">
              <ResponsiveContainer width="100%" height={160}>
                <AreaChart data={rewardData}>
                  <defs>
                    <linearGradient id="rwdGrad" x1="0" y1="0" x2="0" y2="1">
                      <stop offset="0%" stopColor="#6366f1" stopOpacity={0.3} />
                      <stop offset="100%" stopColor="#6366f1" stopOpacity={0} />
                    </linearGradient>
                  </defs>
                  <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" />
                  <XAxis dataKey="ep" tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" />
                  <YAxis tick={{ fontSize: 9, fill: '#9ca3af' }} stroke="#f3f4f6" domain={['auto', 'auto']} />
                  <Tooltip content={<MiniTooltip />} />
                  <Area type="monotone" dataKey="reward" stroke="#6366f1" fill="url(#rwdGrad)" strokeWidth={2} dot={false} isAnimationActive={false} />
                </AreaChart>
              </ResponsiveContainer>
            </div>
          </div>

          {/* Graph changes log */}
          {actionData.length > 0 && (
            <div className="card">
              <div className="card-header"><h2>Graph Changes</h2></div>
              <div className="card-body">
                <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                  {rlEpisodes.filter(e => e.is_graph_change).map((ep) => (
                    <div key={ep.episode} style={{
                      padding: '8px 12px', background: '#f9fafb', borderRadius: 8,
                      borderLeft: `3px solid ${ep.removedNodeId ? '#ef4444' : '#10b981'}`,
                      fontSize: '0.72rem',
                    }}>
                      <div style={{ fontWeight: 700, color: '#111827' }}>
                        Ep {ep.episode + 1}: {ep.action_desc}
                      </div>
                      <div style={{ color: '#6b7280', marginTop: 2, fontFamily: 'var(--font-mono)', fontSize: '0.65rem' }}>
                        {ep.removedNodeId ? `Removed: ${ep.removedNodeId}` : ep.newNodeId ? `Added: ${ep.newNodeId}` : ''}
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
