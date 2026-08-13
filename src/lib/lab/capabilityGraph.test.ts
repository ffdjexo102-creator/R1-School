import { describe, it, expect, beforeEach } from 'vitest';
import { PHYSICS_CAPABILITIES } from './capabilityRegistry';
import {
  loadLegacyCapabilities,
  getGraph,
  getNode,
  getSupportedNodeIds,
  getParents,
} from './capabilityGraph';

// Ensure a fresh graph before each test suite.
beforeEach(() => {
  loadLegacyCapabilities(PHYSICS_CAPABILITIES);
});

describe('capability graph loading', () => {
  it('loads one node per legacy capability', () => {
    const graph = getGraph();
    expect(graph.nodes.size).toBe(PHYSICS_CAPABILITIES.length);
  });

  it('maps legacy status to graph status', () => {
    const gravity = getNode('gravity');
    expect(gravity.statement).toBe('Uniform downward acceleration applied to all dynamic bodies.');
    // Legacy "supported" -> graph "exact"
    expect(gravity.status).toBe('exact');
    const buoyancy = getNode('buoyancy');
    expect(buoyancy.status).toBe('model'); // legacy "planned" maps to "model"
  });

  it('creates dependency edges to gravity for all other nodes', () => {
    const parents = getParents('gravity');
    // all nodes except gravity should have an edge to gravity (as a dependent)
    const expected = PHYSICS_CAPABILITIES.filter((c) => c.id !== 'gravity').map((c) => c.id);
    expect(parents.sort()).toEqual(expected.sort());
  });

  it('retrieves supported node ids correctly', () => {
    const supportedIds = getSupportedNodeIds();
    const expected = PHYSICS_CAPABILITIES.filter((c) => c.status === 'supported').map((c) => c.id);
    expect(supportedIds.sort()).toEqual(expected.sort());
  });
});
