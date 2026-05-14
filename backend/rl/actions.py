"""
RL Action Space Definition.
Defines the discrete actions the RL agent can take to modify architectures.
"""
import random
import uuid
from typing import Optional, List, Tuple
from copy import deepcopy

from backend.models.schemas import (
    ArchitectureGraph, ArchNode, ArchEdge, ActionType,
    ComponentType, EdgeType, NodeMetadata, RLAction
)
from backend.graph_generator.components import COMPONENT_DEFAULTS, CONNECTION_RULES

import logging

logger = logging.getLogger(__name__)


# All possible action types
ACTION_TYPES = list(ActionType)
NUM_ACTIONS = len(ACTION_TYPES)


def get_valid_actions(architecture: ArchitectureGraph) -> List[int]:
    """Get indices of valid actions for the current architecture state."""
    valid = []
    nodes = architecture.nodes

    for i, action_type in enumerate(ACTION_TYPES):
        if _is_action_valid(action_type, architecture):
            valid.append(i)

    return valid if valid else [0]  # Always have at least one option


def _is_action_valid(action_type: ActionType, arch: ArchitectureGraph) -> bool:
    """Check if an action is valid for the current architecture."""
    node_types = {n.component_type for n in arch.nodes}

    if action_type == ActionType.ADD_CACHE:
        return ComponentType.REDIS_CACHE not in node_types or len([
            n for n in arch.nodes if n.component_type == ComponentType.REDIS_CACHE
        ]) < 3

    elif action_type == ActionType.REMOVE_CACHE:
        return ComponentType.REDIS_CACHE in node_types

    elif action_type == ActionType.REPLICATE_DB:
        db_nodes = [n for n in arch.nodes if n.component_type == ComponentType.POSTGRESQL]
        return len(db_nodes) < 5

    elif action_type == ActionType.SPLIT_SERVICE:
        svc_nodes = [n for n in arch.nodes if n.component_type == ComponentType.BACKEND_SERVICE]
        return len(svc_nodes) >= 1 and len(svc_nodes) < 8

    elif action_type == ActionType.MERGE_SERVICES:
        svc_nodes = [n for n in arch.nodes if n.component_type == ComponentType.BACKEND_SERVICE]
        return len(svc_nodes) >= 2

    elif action_type == ActionType.ADD_QUEUE:
        return ComponentType.MESSAGE_QUEUE not in node_types or len([
            n for n in arch.nodes if n.component_type == ComponentType.MESSAGE_QUEUE
        ]) < 2

    elif action_type == ActionType.INCREASE_REPLICAS:
        return any(n.metadata.replicas < 5 for n in arch.nodes
                   if n.component_type in {ComponentType.BACKEND_SERVICE, ComponentType.SERVICE_REPLICA})

    elif action_type == ActionType.REDUCE_REPLICAS:
        return any(n.metadata.replicas > 1 for n in arch.nodes
                   if n.component_type in {ComponentType.BACKEND_SERVICE, ComponentType.SERVICE_REPLICA})

    elif action_type == ActionType.ADD_LOAD_BALANCER:
        return ComponentType.LOAD_BALANCER not in node_types

    elif action_type == ActionType.REMOVE_COMPONENT:
        # Can remove non-essential components
        removable = {ComponentType.CDN, ComponentType.WORKER_SERVICE, ComponentType.SERVICE_REPLICA}
        return bool(node_types & removable)

    return True


def apply_action(
    architecture: ArchitectureGraph, action_idx: int
) -> Tuple[ArchitectureGraph, str]:
    """
    Apply an action to the architecture and return the modified version.
    Returns (new_architecture, explanation_string).
    """
    arch = deepcopy(architecture)
    action_type = ACTION_TYPES[action_idx % NUM_ACTIONS]
    explanation = ""

    if action_type == ActionType.ADD_CACHE:
        explanation = _add_cache(arch)

    elif action_type == ActionType.REMOVE_CACHE:
        explanation = _remove_cache(arch)

    elif action_type == ActionType.REPLICATE_DB:
        explanation = _replicate_db(arch)

    elif action_type == ActionType.SPLIT_SERVICE:
        explanation = _split_service(arch)

    elif action_type == ActionType.MERGE_SERVICES:
        explanation = _merge_services(arch)

    elif action_type == ActionType.ADD_QUEUE:
        explanation = _add_queue(arch)

    elif action_type == ActionType.INCREASE_REPLICAS:
        explanation = _increase_replicas(arch)

    elif action_type == ActionType.REDUCE_REPLICAS:
        explanation = _reduce_replicas(arch)

    elif action_type == ActionType.ADD_LOAD_BALANCER:
        explanation = _add_load_balancer(arch)

    elif action_type == ActionType.REMOVE_COMPONENT:
        explanation = _remove_component(arch)

    # Update metadata
    arch.metadata["last_action"] = action_type.value
    arch.metadata["num_nodes"] = len(arch.nodes)
    arch.metadata["num_edges"] = len(arch.edges)

    return arch, explanation


def _add_cache(arch: ArchitectureGraph) -> str:
    """Add a Redis cache node connected to backend services."""
    cache_count = len([n for n in arch.nodes if n.component_type == ComponentType.REDIS_CACHE])
    cache_node = ArchNode(
        id=f"redis_cache_{cache_count + 1:03d}",
        label=f"Redis Cache {cache_count + 1}",
        component_type=ComponentType.REDIS_CACHE,
        metadata=deepcopy(COMPONENT_DEFAULTS[ComponentType.REDIS_CACHE]),
    )
    arch.nodes.append(cache_node)

    # Connect backend services to cache
    for node in arch.nodes:
        if node.component_type == ComponentType.BACKEND_SERVICE:
            arch.edges.append(ArchEdge(
                source=node.id,
                target=cache_node.id,
                edge_type=EdgeType.CACHE_READ,
            ))
            break  # Connect to first service for now

    return "Redis cache added to reduce database load and improve response times"


def _remove_cache(arch: ArchitectureGraph) -> str:
    """Remove a Redis cache node."""
    cache_nodes = [n for n in arch.nodes if n.component_type == ComponentType.REDIS_CACHE]
    if cache_nodes:
        remove_node = cache_nodes[-1]
        arch.nodes = [n for n in arch.nodes if n.id != remove_node.id]
        arch.edges = [e for e in arch.edges
                      if e.source != remove_node.id and e.target != remove_node.id]
        return f"Removed cache {remove_node.label} to reduce cost"
    return "No cache to remove"


def _replicate_db(arch: ArchitectureGraph) -> str:
    """Add a database replica."""
    db_nodes = [n for n in arch.nodes if n.component_type == ComponentType.POSTGRESQL]
    if db_nodes:
        primary = db_nodes[0]
        replica_count = len(db_nodes)
        replica = ArchNode(
            id=f"postgresql_{replica_count:03d}",
            label=f"PostgreSQL Replica-{replica_count}",
            component_type=ComponentType.POSTGRESQL,
            metadata=deepcopy(COMPONENT_DEFAULTS[ComponentType.POSTGRESQL]),
        )
        arch.nodes.append(replica)
        arch.edges.append(ArchEdge(
            source=primary.id,
            target=replica.id,
            edge_type=EdgeType.REPLICATION,
        ))
        return "Database replica added for improved read performance and fault tolerance"
    return "No database found to replicate"


def _split_service(arch: ArchitectureGraph) -> str:
    """Split a backend service into two services."""
    svc_nodes = [n for n in arch.nodes if n.component_type == ComponentType.BACKEND_SERVICE]
    if svc_nodes:
        target = max(svc_nodes, key=lambda n: n.metadata.throughput_rps)
        new_svc = ArchNode(
            id=f"backend_service_{len(arch.nodes):03d}",
            label=f"Split-{target.label}",
            component_type=ComponentType.BACKEND_SERVICE,
            metadata=deepcopy(target.metadata),
        )
        # Halve throughput requirements
        target.metadata.throughput_rps *= 0.6
        new_svc.metadata.throughput_rps *= 0.6

        arch.nodes.append(new_svc)

        # Copy connections from target
        for edge in list(arch.edges):
            if edge.target == target.id:
                arch.edges.append(ArchEdge(
                    source=edge.source, target=new_svc.id,
                    edge_type=edge.edge_type,
                ))
            elif edge.source == target.id:
                arch.edges.append(ArchEdge(
                    source=new_svc.id, target=edge.target,
                    edge_type=edge.edge_type,
                ))

        return f"Service {target.label} split to reduce load and improve isolation"
    return "No service to split"


def _merge_services(arch: ArchitectureGraph) -> str:
    """Merge two backend services into one."""
    svc_nodes = [n for n in arch.nodes if n.component_type == ComponentType.BACKEND_SERVICE]
    if len(svc_nodes) >= 2:
        merge_target = svc_nodes[-1]
        keep_target = svc_nodes[0]

        # Transfer connections
        for edge in list(arch.edges):
            if edge.source == merge_target.id:
                edge.source = keep_target.id
            if edge.target == merge_target.id:
                edge.target = keep_target.id

        # Remove merged service
        arch.nodes = [n for n in arch.nodes if n.id != merge_target.id]

        # Combine throughput
        keep_target.metadata.throughput_rps += merge_target.metadata.throughput_rps * 0.7

        return f"Merged {merge_target.label} into {keep_target.label} to reduce overhead"
    return "Not enough services to merge"


def _add_queue(arch: ArchitectureGraph) -> str:
    """Add a message queue for async processing."""
    queue_count = len([n for n in arch.nodes if n.component_type == ComponentType.MESSAGE_QUEUE])
    queue_node = ArchNode(
        id=f"message_queue_{queue_count:03d}",
        label=f"Message Queue {queue_count + 1}",
        component_type=ComponentType.MESSAGE_QUEUE,
        metadata=deepcopy(COMPONENT_DEFAULTS[ComponentType.MESSAGE_QUEUE]),
    )
    arch.nodes.append(queue_node)

    # Connect a backend service to queue
    for node in arch.nodes:
        if node.component_type == ComponentType.BACKEND_SERVICE:
            arch.edges.append(ArchEdge(
                source=node.id, target=queue_node.id,
                edge_type=EdgeType.ASYNC_QUEUE,
            ))
            break

    # Add a worker
    worker = ArchNode(
        id=f"worker_service_{len(arch.nodes):03d}",
        label=f"Worker {queue_count + 1}",
        component_type=ComponentType.WORKER_SERVICE,
        metadata=deepcopy(COMPONENT_DEFAULTS[ComponentType.WORKER_SERVICE]),
    )
    arch.nodes.append(worker)
    arch.edges.append(ArchEdge(
        source=queue_node.id, target=worker.id,
        edge_type=EdgeType.ASYNC_QUEUE,
    ))

    return "Message queue added to decouple synchronous processing and improve scalability"


def _increase_replicas(arch: ArchitectureGraph) -> str:
    """Increase replica count for a service."""
    candidates = [n for n in arch.nodes
                  if n.component_type in {ComponentType.BACKEND_SERVICE, ComponentType.SERVICE_REPLICA}
                  and n.metadata.replicas < 5]
    if candidates:
        target = random.choice(candidates)
        target.metadata.replicas += 1
        return f"Increased replicas for {target.label} to {target.metadata.replicas} for better throughput"
    return "No services can be further replicated"


def _reduce_replicas(arch: ArchitectureGraph) -> str:
    """Reduce replica count for a service."""
    candidates = [n for n in arch.nodes
                  if n.component_type in {ComponentType.BACKEND_SERVICE, ComponentType.SERVICE_REPLICA}
                  and n.metadata.replicas > 1]
    if candidates:
        target = random.choice(candidates)
        target.metadata.replicas -= 1
        return f"Reduced replicas for {target.label} to {target.metadata.replicas} to cut costs"
    return "No services have extra replicas to remove"


def _add_load_balancer(arch: ArchitectureGraph) -> str:
    """Add a load balancer."""
    lb_node = ArchNode(
        id=f"load_balancer_{len(arch.nodes):03d}",
        label="Load Balancer",
        component_type=ComponentType.LOAD_BALANCER,
        metadata=deepcopy(COMPONENT_DEFAULTS[ComponentType.LOAD_BALANCER]),
    )

    # Insert between gateway and services
    gw_nodes = [n for n in arch.nodes if n.component_type == ComponentType.API_GATEWAY]
    svc_nodes = [n for n in arch.nodes if n.component_type == ComponentType.BACKEND_SERVICE]

    arch.nodes.append(lb_node)

    if gw_nodes:
        # Redirect gateway -> service edges through LB
        gw_id = gw_nodes[0].id
        for edge in list(arch.edges):
            if edge.source == gw_id and any(s.id == edge.target for s in svc_nodes):
                edge.source = lb_node.id
        arch.edges.append(ArchEdge(source=gw_id, target=lb_node.id, edge_type=EdgeType.HTTP))

    return "Load balancer added to distribute traffic across backend services"


def _remove_component(arch: ArchitectureGraph) -> str:
    """Remove a non-essential component."""
    removable_types = {ComponentType.CDN, ComponentType.WORKER_SERVICE, ComponentType.SERVICE_REPLICA}
    candidates = [n for n in arch.nodes if n.component_type in removable_types]
    if candidates:
        target = candidates[-1]
        arch.nodes = [n for n in arch.nodes if n.id != target.id]
        arch.edges = [e for e in arch.edges
                      if e.source != target.id and e.target != target.id]
        return f"Removed {target.label} ({target.component_type.value}) to reduce cost"
    return "No removable components found"
