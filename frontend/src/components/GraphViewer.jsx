import React, { useCallback, useMemo } from 'react';
import ReactFlow, {
  Controls,
  Background,
  MiniMap,
  useNodesState,
  useEdgesState,
} from 'reactflow';
import 'reactflow/dist/style.css';

const NODE_COLORS = {
  api_gateway: '#3b82f6',
  load_balancer: '#8b5cf6',
  backend_service: '#06b6d4',
  service_replica: '#06b6d4',
  postgresql: '#10b981',
  redis_cache: '#ef4444',
  message_queue: '#f59e0b',
  worker_service: '#ec4899',
  cdn: '#6366f1',
};

const NODE_ICONS = {
  api_gateway: '🌐',
  load_balancer: '⚖️',
  backend_service: '🖥️',
  service_replica: '📋',
  postgresql: '🐘',
  redis_cache: '⚡',
  message_queue: '📨',
  worker_service: '⚙️',
  cdn: '🌍',
};

function ArchitectureNode({ data }) {
  const color = NODE_COLORS[data.component_type] || '#6b7280';
  return (
    <div
      className={`arch-node ${data.component_type}`}
      style={{ borderColor: `${color}66` }}
    >
      <div style={{ fontSize: '1.2rem', marginBottom: '4px' }}>
        {NODE_ICONS[data.component_type] || '📦'}
      </div>
      <div className="node-label">{data.label}</div>
      <div className="node-type">{data.component_type?.replace(/_/g, ' ')}</div>
      {data.metadata && (
        <div className="node-metrics">
          {data.metadata.latency_ms?.toFixed(0)}ms · {data.metadata.replicas}x
        </div>
      )}
    </div>
  );
}

const nodeTypes = { archNode: ArchitectureNode };

export default function GraphViewer({ architecture, onNodeClick }) {
  const flowNodes = useMemo(() => {
    if (!architecture?.nodes) return [];

    return architecture.nodes.map((node, idx) => ({
      id: node.id,
      type: 'archNode',
      position: node.position || { x: 200 + (idx % 4) * 220, y: Math.floor(idx / 4) * 160 },
      data: {
        label: node.label,
        component_type: node.component_type,
        metadata: node.metadata,
      },
    }));
  }, [architecture]);

  const flowEdges = useMemo(() => {
    if (!architecture?.edges) return [];

    return architecture.edges.map((edge, idx) => ({
      id: `edge-${idx}`,
      source: edge.source,
      target: edge.target,
      animated: edge.edge_type === 'async_queue' || edge.edge_type === 'replication',
      style: {
        stroke: edge.edge_type === 'replication' ? '#10b981' :
                edge.edge_type === 'async_queue' ? '#f59e0b' :
                edge.edge_type === 'cache_read' ? '#ef4444' :
                'rgba(99, 115, 171, 0.4)',
        strokeWidth: 2,
      },
      label: edge.edge_type?.replace(/_/g, ' '),
      labelStyle: { fill: '#8b93b0', fontSize: 10 },
      labelBgStyle: { fill: '#1a1f35', fillOpacity: 0.8 },
      labelBgPadding: [4, 4],
    }));
  }, [architecture]);

  const [nodes, setNodes, onNodesChange] = useNodesState(flowNodes);
  const [edges, setEdges, onEdgesChange] = useEdgesState(flowEdges);

  // Update when architecture changes
  React.useEffect(() => {
    setNodes(flowNodes);
    setEdges(flowEdges);
  }, [flowNodes, flowEdges, setNodes, setEdges]);

  if (!architecture) {
    return (
      <div className="card">
        <div className="card-header">
          <h2>🔗 Architecture Graph</h2>
        </div>
        <div className="empty-state">
          <div className="empty-icon">🏗️</div>
          <h3>No Architecture Selected</h3>
          <p>Generate architectures from constraints to visualize the graph topology.</p>
        </div>
      </div>
    );
  }

  return (
    <div className="card">
      <div className="card-header">
        <h2>🔗 {architecture.name || 'Architecture Graph'}</h2>
        <div style={{ display: 'flex', gap: 'var(--space-2)' }}>
          <span className="tag tag-blue">{architecture.nodes?.length || 0} nodes</span>
          <span className="tag tag-purple">{architecture.edges?.length || 0} edges</span>
        </div>
      </div>
      <div className="graph-container">
        <ReactFlow
          nodes={nodes}
          edges={edges}
          onNodesChange={onNodesChange}
          onEdgesChange={onEdgesChange}
          nodeTypes={nodeTypes}
          fitView
          fitViewOptions={{ padding: 0.3 }}
          minZoom={0.3}
          maxZoom={2}
          attributionPosition="bottom-left"
        >
          <Background color="#1e2540" gap={20} size={1} />
          <Controls />
          <MiniMap
            nodeColor={(n) => NODE_COLORS[n.data?.component_type] || '#6b7280'}
            style={{
              backgroundColor: '#1a1f35',
              border: '1px solid rgba(99, 115, 171, 0.2)',
              borderRadius: '10px',
            }}
          />
        </ReactFlow>
      </div>

      {/* Legend */}
      <div className="graph-legend">
        {Object.entries(NODE_COLORS).map(([type, color]) => (
          <div key={type} className="legend-item">
            <div className="legend-dot" style={{ background: color }}></div>
            <span>{type.replace(/_/g, ' ')}</span>
          </div>
        ))}
      </div>
    </div>
  );
}
