import React, { useMemo, useEffect } from 'react';
import ReactFlow, {
  Controls, Background, MiniMap, Handle, Position,
  useNodesState, useEdgesState, MarkerType,
} from 'reactflow';
import dagre from 'dagre';
import 'reactflow/dist/style.css';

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

function ArchNode({ data }) {
  const color = NODE_COLORS[data.component_type] || '#6b7280';
  const icon = NODE_ICONS[data.component_type] || '?';

  return (
    <div className={`arch-node ${data.component_type || ''}`}>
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
      <Handle type="source" position={Position.Bottom} style={{ background: color, width: 6, height: 6, border: '2px solid #fff' }} />
    </div>
  );
}

const nodeTypes = { archNode: ArchNode };

const EDGE_COLORS = {
  sync_http: '#94a3b8', async_queue: '#f59e0b', replication: '#10b981',
  cache_read: '#ef4444', cache_write: '#ef4444',
};

const EDGE_LABELS = {
  sync_http: 'HTTP', async_queue: 'Queue', replication: 'Replica',
  cache_read: 'Cache', cache_write: 'Cache',
};

function layoutGraph(nodes, edges) {
  const g = new dagre.graphlib.Graph();
  g.setDefaultEdgeLabel(() => ({}));
  g.setGraph({ rankdir: 'TB', nodesep: 80, ranksep: 100, marginx: 40, marginy: 40 });

  const nodeIds = new Set(nodes.map(n => n.id));
  nodes.forEach((n) => g.setNode(n.id, { width: 170, height: 100 }));
  edges.forEach((e) => {
    if (nodeIds.has(e.source) && nodeIds.has(e.target)) {
      g.setEdge(e.source, e.target);
    }
  });

  dagre.layout(g);

  return nodes.map((n) => {
    const pos = g.node(n.id);
    if (!pos) return { ...n, position: { x: 0, y: 0 } };
    return { ...n, position: { x: pos.x - 85, y: pos.y - 50 } };
  });
}

export default function GraphViewer({ architecture, onSelect, isSelected = false, compact = false }) {
  const flowNodes = useMemo(() => {
    if (!architecture?.nodes) return [];
    const raw = architecture.nodes.map((node) => ({
      id: node.id,
      type: 'archNode',
      position: { x: 0, y: 0 },
      data: {
        label: node.label,
        component_type: node.component_type,
        metadata: node.metadata,
      },
    }));

    const rawEdges = (architecture.edges || []).map((e) => ({
      source: e.source, target: e.target,
    }));

    return layoutGraph(raw, rawEdges);
  }, [architecture]);

  const flowEdges = useMemo(() => {
    if (!architecture?.edges || !architecture?.nodes) return [];
    const nodeIds = new Set(architecture.nodes.map(n => n.id));
    return architecture.edges
      .filter(e => nodeIds.has(e.source) && nodeIds.has(e.target))
      .map((edge, idx) => ({
        id: `e-${edge.source}-${edge.target}`,
        source: edge.source,
        target: edge.target,
        animated: edge.edge_type === 'async_queue' || edge.edge_type === 'replication',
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
  }, [architecture]);

  const [nodes, setNodes, onNodesChange] = useNodesState([]);
  const [edges, setEdges, onEdgesChange] = useEdgesState([]);

  useEffect(() => {
    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [flowNodes, flowEdges]);

  if (!architecture) {
    return (
      <div className="card">
        <div className="empty-state">
          <h3>No Architecture</h3>
          <p>Generate architectures from constraints.</p>
        </div>
      </div>
    );
  }

  const height = compact ? 360 : 520;

  return (
    <div
      className={`card ${isSelected ? 'card-selected' : ''}`}
      style={{ cursor: onSelect ? 'pointer' : 'default' }}
      onClick={onSelect}
    >
      <div className="card-header">
        <h2>{architecture.name || 'Architecture'}</h2>
        <div style={{ display: 'flex', gap: 6 }}>
          <span className="tag tag-blue">{architecture.nodes?.length || 0} nodes</span>
          <span className="tag tag-purple">{architecture.edges?.length || 0} edges</span>
          {architecture.metadata?.total_monthly_cost != null && (
            <span className="tag tag-green">${architecture.metadata.total_monthly_cost.toFixed(0)}/mo</span>
          )}
        </div>
      </div>
      <div className="graph-container" style={{ height }}>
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
          attributionPosition="bottom-left"
          nodesDraggable={!compact}
          nodesConnectable={false}
          panOnDrag={!compact}
          zoomOnScroll={!compact}
          defaultEdgeOptions={{ type: 'smoothstep' }}
        >
          <Background color="#e5e7eb" gap={20} size={1} />
          {!compact && <Controls />}
          {!compact && (
            <MiniMap
              nodeColor={(n) => NODE_COLORS[n.data?.component_type] || '#6b7280'}
              style={{ backgroundColor: '#fff', border: '1px solid #e5e7eb', borderRadius: 10 }}
            />
          )}
        </ReactFlow>
      </div>

      {!compact && (
        <div className="graph-legend">
          {Object.entries(NODE_COLORS).map(([type, color]) => (
            <div key={type} className="legend-item">
              <div className="legend-dot" style={{ background: color }} />
              <span>{type.replace(/_/g, ' ')}</span>
            </div>
          ))}
        </div>
      )}
    </div>
  );
}
