import React, { useEffect, useMemo, useState } from 'react';
import ReactFlow, { Background, Controls, MarkerType, Handle, Position, useNodesState, useEdgesState } from 'reactflow';
import dagre from 'dagre';
import { AreaChart, Area, XAxis, YAxis, Tooltip as RechartsTooltip, ResponsiveContainer, CartesianGrid } from 'recharts';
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
  const isFailed = data.status === 'failed';
  const isOverloaded = data.status === 'overloaded';
  const isNew = data.isNew;
  const isHealing = data.isHealing;

  const color = isFailed ? '#ef4444' : isOverloaded ? '#f59e0b' : (NODE_COLORS[data.component_type] || '#6b7280');
  const icon = NODE_ICONS[data.component_type] || '?';

  return (
    <div
      className={`arch-node ${data.component_type || ''} ${isNew ? 'node-new' : ''}`}
      style={{
        borderColor: isFailed || isOverloaded ? color : undefined,
        boxShadow: isFailed ? `0 0 20px ${color}60` : isOverloaded ? `0 0 20px ${color}40` : undefined,
        borderWidth: isFailed || isOverloaded || isHealing ? 3 : 2,
        background: isFailed ? '#fee2e2' : '#ffffff'
      }}
    >
      <Handle type="target" position={Position.Top} style={{ background: color, width: 6, height: 6, border: '2px solid #fff' }} />
      <div style={{
        display: 'inline-flex', alignItems: 'center', justifyContent: 'center',
        width: 32, height: 24, borderRadius: 6, background: `${color}18`, color,
        fontSize: 10, fontWeight: 700, fontFamily: 'var(--font-mono)',
      }}>{icon}</div>
      <div className="node-label" style={{ color: isFailed ? '#ef4444' : '#111827' }}>{data.label}</div>
      <div className="node-type">{(data.component_type || '').replace(/_/g, ' ')}</div>
      {data.metadata && (
        <div className="node-metrics" style={{ color: isFailed ? '#ef4444' : '#6b7280' }}>
          {data.latency_ms?.toFixed(0)}ms · {data.error_rate > 0 ? `${data.error_rate.toFixed(1)}% err` : `${data.metadata.replicas || 1}x`}
        </div>
      )}
      {isFailed && <div style={{ position: 'absolute', top: -8, right: -8, background: '#ef4444', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 6 }}>FAILED</div>}
      {isHealing && <div style={{ position: 'absolute', top: -8, left: -8, background: '#10b981', color: '#fff', fontSize: 9, fontWeight: 700, padding: '2px 6px', borderRadius: 6 }}>HEALING</div>}
      <Handle type="source" position={Position.Bottom} style={{ background: color, width: 6, height: 6, border: '2px solid #fff' }} />
    </div>
  );
}

const nodeTypes = { animatedNode: AnimatedNode };

function layoutGraph(rawNodes, rawEdges) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 90, ranksep: 110, marginx: 40, marginy: 40 });
  rawNodes.forEach((n) => g.setNode(n.id, { width: 170, height: 100 }));
  rawEdges.forEach((e) => {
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

function MiniTooltip({ active, payload }) {
  if (!active || !payload?.length) return null;
  return (
    <div style={{ background: '#fff', border: '1px solid #e5e7eb', borderRadius: 8, padding: '6px 10px', fontSize: 11, boxShadow: '0 2px 8px rgba(0,0,0,0.06)' }}>
      {payload.map((e, i) => (
        <div key={i} style={{ color: e.color || '#111' }}>{e.name}: <b>{typeof e.value === 'number' ? e.value.toFixed(1) : e.value}</b></div>
      ))}
    </div>
  );
}

export default function ChaosEngineering() {
  const [chaosActive, setChaosActive] = useState(false);
  const injectChaosEvent = useStore((s) => s.injectChaosEvent);
  const advanceStage = useStore((s) => s.advanceStage);
  const chaosState = useStore((s) => s.chaosState);
  
  const { currentGraph, metrics, events, activeEvent } = chaosState;

  const { flowNodes, flowEdges } = useMemo(() => {
    if (!currentGraph?.nodes) return { flowNodes: [], flowEdges: [] };

    const rawNodes = currentGraph.nodes.map((node) => ({
      id: node.id,
      type: 'animatedNode',
      position: { x: 0, y: 0 },
      data: {
        label: node.label,
        component_type: node.component_type,
        metadata: node.metadata || {},
        status: node.status || 'healthy',
        isNew: node.isNew,
        isHealing: node.isHealing,
        latency_ms: node.metrics?.latency_ms || 5,
        error_rate: node.metrics?.error_rate || 0,
      },
    }));

    const validNodeIds = new Set(rawNodes.map(n => n.id));
    const rawEdgesDagre = (currentGraph.edges || [])
      .filter(e => validNodeIds.has(e.source) && validNodeIds.has(e.target))
      .map(e => ({ source: e.source, target: e.target }));

    const laidOut = layoutGraph(rawNodes, rawEdgesDagre);

    const edges = (currentGraph.edges || [])
      .filter(e => validNodeIds.has(e.source) && validNodeIds.has(e.target))
      .map((edge, idx) => {
        const isFailed = edge.status === 'failed';
        const isOverloaded = edge.status === 'overloaded';
        const isRerouted = edge.isRerouted;

        const color = isFailed ? '#ef4444' : isOverloaded ? '#f59e0b' : isRerouted ? '#10b981' : '#94a3b8';
        
        return {
          id: `e-${edge.source}-${edge.target}-${idx}`,
          source: edge.source,
          target: edge.target,
          animated: !isFailed,
          style: {
            stroke: color,
            strokeWidth: isOverloaded ? 3 : 2,
            strokeDasharray: isFailed ? '5,5' : 'none',
            opacity: isFailed ? 0.3 : 1
          },
          markerEnd: {
            type: MarkerType.ArrowClosed,
            color: color,
            width: 16,
            height: 16,
          },
        };
      });

    return { flowNodes: laidOut, flowEdges: edges };
  }, [currentGraph]);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  useEffect(() => {
    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [flowNodes, flowEdges]);

  const handleChaosEvent = (eventName) => {
    setChaosActive(true);
    injectChaosEvent(eventName);
  };

  const CHAOS_ACTIONS = [
    { id: 'KILL_DB', label: 'Kill Database', desc: 'Simulate PostgreSQL crash', icon: '🔥', color: '#ef4444' },
    { id: 'TRAFFIC_SPIKE', label: 'Traffic Spike', desc: 'Simulate Black Friday surge', icon: '📈', color: '#f59e0b' },
    { id: 'REDIS_FAILURE', label: 'Redis Failure', desc: 'Simulate cache outage', icon: '💥', color: '#ec4899' },
    { id: 'BACKEND_FAILURE', label: 'Replica Failure', desc: 'Kill one backend instance', icon: '⚡', color: '#8b5cf6' },
    { id: 'NETWORK_LATENCY', label: 'Network Latency', desc: 'Increase inter-service latency', icon: '⏳', color: '#06b6d4' },
    { id: 'BLACK_FRIDAY', label: 'Black Friday Mode', desc: 'Massive surge + cascading failures', icon: '🛍️', color: '#10b981' },
  ];

  return (
    <div>
      <div className="page-header">
        <div style={{ display: 'flex', alignItems: 'center', gap: 12 }}>
          <div className="stage-badge" style={{ background: '#ef4444', color: 'white', border: 'none' }}>⚡</div>
          <div>
            <h1>Chaos Engineering</h1>
            <p>Inject failures into the infrastructure and observe autonomous AI self-healing in real-time.</p>
          </div>
        </div>
      </div>

      <div style={{ display: 'grid', gridTemplateColumns: '260px 1fr 300px', gap: 'var(--space-6)', height: 600, marginBottom: 24 }}>
        
        {/* LEFT: Chaos Controls */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
              <h2>Chaos Controls</h2>
            </div>
            <div className="card-body" style={{ display: 'flex', flexDirection: 'column', gap: 10, overflowY: 'auto', flex: 1 }}>
              {CHAOS_ACTIONS.map(action => (
                <div
                  key={action.id}
                  style={{
                    padding: '12px', background: '#f9fafb', borderRadius: 8, cursor: chaosActive ? 'default' : 'pointer',
                    border: '1px solid #e5e7eb', borderLeft: `3px solid ${action.color}`,
                    opacity: chaosActive ? 0.6 : 1, transition: 'all 0.2s'
                  }}
                  onClick={() => !chaosActive && handleChaosEvent(action.id)}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: 10, marginBottom: 4 }}>
                    <span style={{ fontSize: '1.2rem' }}>{action.icon}</span>
                    <strong style={{ fontSize: '0.85rem', color: '#111827' }}>{action.label}</strong>
                  </div>
                  <div style={{ fontSize: '0.7rem', color: '#6b7280', paddingLeft: 34 }}>{action.desc}</div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* CENTER: Main Graph */}
        <div className="card" style={{ display: 'flex', flexDirection: 'column' }}>
          <div className="card-header" style={{ justifyContent: 'space-between' }}>
            <h2>Live Infrastructure Topology</h2>
            {activeEvent && (
              <span className="tag tag-red">{activeEvent}</span>
            )}
          </div>
          <div className="graph-container" style={{ flex: 1, background: '#f9fafb', borderRadius: '0 0 var(--radius-lg) var(--radius-lg)' }}>
            <ReactFlow
              nodes={nodes}
              edges={edges}
              onNodesChange={onNodesChange}
              onEdgesChange={onEdgesChange}
              nodeTypes={nodeTypes}
              fitView
              fitViewOptions={{ padding: 0.2 }}
              minZoom={0.25}
              maxZoom={2}
              proOptions={{ hideAttribution: true }}
            >
              <Background color="#e5e7eb" gap={20} size={1} />
              <Controls />
            </ReactFlow>
          </div>
        </div>

        {/* RIGHT: Metrics & Explainability */}
        <div style={{ display: 'flex', flexDirection: 'column', gap: 'var(--space-6)' }}>
          {/* Live Metrics */}
          <div className="card" style={{ height: '280px', display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
              <h2>Live Metrics</h2>
              {chaosActive && <span className="tag tag-orange">Tracking</span>}
            </div>
            <div className="card-body" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8, marginBottom: 12 }}>
                {[
                  { label: 'Latency', value: `${metrics.latency.toFixed(0)}ms`, color: metrics.latency > 500 ? '#ef4444' : '#3b82f6' },
                  { label: 'Throughput', value: `${metrics.throughput.toFixed(0)} rps`, color: metrics.throughput < 1000 ? '#f59e0b' : '#10b981' },
                  { label: 'Error Rate', value: `${metrics.errorRate.toFixed(2)}%`, color: metrics.errorRate > 5 ? '#ef4444' : '#10b981' },
                  { label: 'Users', value: metrics.users, color: '#8b5cf6' },
                ].map(m => (
                  <div key={m.label} style={{ background: '#f9fafb', padding: '8px', borderRadius: 6, border: '1px solid #e5e7eb' }}>
                    <div style={{ fontSize: '0.65rem', color: '#6b7280', fontWeight: 600 }}>{m.label}</div>
                    <div style={{ fontSize: '0.85rem', fontWeight: 800, color: m.color, fontFamily: 'var(--font-mono)' }}>{m.value}</div>
                  </div>
                ))}
              </div>
              <div style={{ flex: 1, minHeight: 0 }}>
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={metrics.history} margin={{ top: 5, right: 0, bottom: 0, left: 0 }}>
                    <defs>
                      <linearGradient id="colorLat" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#ef4444" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#ef4444" stopOpacity={0}/>
                      </linearGradient>
                      <linearGradient id="colorRps" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#10b981" stopOpacity={0.3}/>
                        <stop offset="95%" stopColor="#10b981" stopOpacity={0}/>
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="#f3f4f6" vertical={false} />
                    <XAxis dataKey="time" hide />
                    <YAxis yAxisId="left" hide domain={[0, 'auto']} />
                    <YAxis yAxisId="right" hide domain={[0, 'auto']} />
                    <RechartsTooltip content={<MiniTooltip />} />
                    <Area yAxisId="left" type="monotone" dataKey="latency" name="Latency" stroke="#ef4444" fillOpacity={1} fill="url(#colorLat)" isAnimationActive={false} />
                    <Area yAxisId="right" type="monotone" dataKey="throughput" name="Throughput" stroke="#10b981" fillOpacity={1} fill="url(#colorRps)" isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </div>
          </div>

          {/* Explainability Stream */}
          <div className="card" style={{ flex: 1, display: 'flex', flexDirection: 'column' }}>
            <div className="card-header">
              <h2>Explainability Stream</h2>
            </div>
            <div className="card-body" style={{ overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: 10 }}>
              {events.length === 0 ? (
                <div style={{ fontSize: '0.8rem', color: '#9ca3af', textAlign: 'center', padding: 20 }}>
                  Waiting for chaos events...
                </div>
              ) : (
                events.map((ev, idx) => (
                  <div key={idx} style={{
                    padding: '10px', background: '#f9fafb', borderRadius: 8, border: '1px solid #e5e7eb',
                    borderLeft: `3px solid ${ev.type === 'alert' ? '#ef4444' : ev.type === 'action' ? '#3b82f6' : '#10b981'}`,
                    fontSize: '0.72rem'
                  }}>
                    <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
                      <span style={{ fontWeight: 700, color: '#111827' }}>T+{ev.time}s</span>
                      <span style={{ fontSize: '0.65rem', fontWeight: 700, color: ev.type === 'alert' ? '#ef4444' : ev.type === 'action' ? '#3b82f6' : '#10b981' }}>{ev.badge}</span>
                    </div>
                    <div style={{ color: '#4b5563', marginBottom: ev.action ? 4 : 0 }}>{ev.message}</div>
                    {ev.action && <div style={{ fontWeight: 600, color: '#111827' }}>Action: {ev.action}</div>}
                    {ev.impact && <div style={{ color: '#6b7280', fontSize: '0.65rem' }}>{ev.impact}</div>}
                  </div>
                ))
              )}
            </div>
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', justifyContent: 'center', marginTop: 12, paddingBottom: 32 }}>
        <button 
          className="btn btn-primary" 
          style={{ padding: '16px 32px', fontSize: '1.1rem', background: '#10b981', borderColor: '#10b981' }} 
          onClick={advanceStage}
        >
          Finish Validation ✓
        </button>
      </div>
    </div>
  );
}
