// ─── Engine Readiness Layer Tests ────────────────────────────────────────────
// Proves coverage (syllabus → node) is independent from engine readiness
// (node → can the LabEngine execute it), and that the readiness classification
// is deterministic and honest: only genuinely executed capabilities are marked
// engine-ready, and syllabus mappings were NOT modified to inflate coverage.

import { describe, expect, it } from 'vitest';
import {
  getNodeById,
  getMasterPhysicsGraph,
  getSyllabusCoverage,
  MASTER_SYLLABUS,
} from './masterRegistry';
import {
  ENGINE_EXECUTED_NODES,
  ENGINE_PARTIAL_NODES,
  getEngineExecutedNodeIds,
  getSyllabusReadinessReport,
  getSyllabusTopicReadiness,
  readinessOfNode,
} from './engineReadiness';

describe('Engine Readiness — node classification', () => {
  const graph = getMasterPhysicsGraph();

  it('every engine-executed node id resolves in the master graph', () => {
    const dangling = Object.keys(ENGINE_EXECUTED_NODES).filter((id) => !graph.nodes.has(id));
    expect(dangling).toHaveLength(0);
  });

  it('every engine-partial node id resolves in the master graph', () => {
    const dangling = Object.keys(ENGINE_PARTIAL_NODES).filter((id) => !graph.nodes.has(id));
    expect(dangling).toHaveLength(0);
  });

  it('marks genuinely executed capabilities as engine-ready', () => {
    for (const id of [
      'mech.projectile-motion',
      'mech.newton2',
      'mech.Newton-laws',
      'elastic.hooke',
      'mech.small-oscillations',
      'mech.kinetic-energy',
      'mech.friction',
      'conservation.energy',
      'conservation.linear-momentum',
    ]) {
      expect(readinessOfNode(graph.nodes.get(id)!).readiness, id).toBe('engine-ready');
    }
  });

  it('marks only-approximated capabilities as partial, never engine-ready', () => {
    for (const id of [
      'mech.gravitation', // engine executes only the uniform-g limit
      'mech.drag',
      'mech.terminal-velocity',
      'mech.angular-momentum',
      'mech.rotational-dynamics',
    ]) {
      expect(readinessOfNode(graph.nodes.get(id)!).readiness, id).toBe('partial');
    }
  });

  it('keeps descriptive/unsupported capabilities as knowledge-only', () => {
    for (const id of [
      'qm.schrodinger-equation',
      'em.maxwell-equations',
      'optics.ray-tracing',
      'thermo.entropy',
      'mech.lagrangian',
      'conservation.charge',
    ]) {
      expect(readinessOfNode(graph.nodes.get(id)!).readiness, id).toBe('knowledge-only');
    }
  });

  it('is deterministic — repeated classification is identical', () => {
    const a = getEngineExecutedNodeIds();
    const b = getEngineExecutedNodeIds();
    expect(a).toEqual(b);
  });
});

describe('Engine Readiness — syllabus layer', () => {
  it('classifies all 596 topics into exactly one readiness bucket', () => {
    const topics = getSyllabusTopicReadiness();
    expect(topics).toHaveLength(MASTER_SYLLABUS.length);
    const report = getSyllabusReadinessReport();
    expect(report.totalTopics).toBe(MASTER_SYLLABUS.length);
    expect(report.engineReady + report.partial + report.knowledgeOnly + report.missing).toBe(
      report.totalTopics
    );
  });

  it('coverage is unchanged — readiness never edits syllabus mappings', () => {
    const coverage = getSyllabusCoverage();
    const report = getSyllabusReadinessReport();
    expect(report.covered).toBe(coverage.covered);
    expect(report.missing).toBe(coverage.uncoveredTopics.length);
    expect(report.covered).toBeGreaterThan(400);
  });

  it('projectile motion (mech-024) is engine-ready via mech.projectile-motion', () => {
    const topics = getSyllabusTopicReadiness();
    const entry = topics.find((t) => t.topicCode === 'classical-mechanics-024');
    expect(entry).toBeDefined();
    expect(entry!.readiness).toBe('engine-ready');
    expect(entry!.nodeIds).toContain('mech.projectile-motion');
  });

  it('a quantum topic mapped only to knowledge nodes is knowledge-only', () => {
    const topics = getSyllabusTopicReadiness();
    const qmTopic = topics.find((t) => t.domain === 'quantum' && t.nodeIds.length > 0);
    expect(qmTopic).toBeDefined();
    expect(qmTopic!.readiness).toBe('knowledge-only');
  });

  it('reports per-domain readiness deterministically', () => {
    const report = getSyllabusReadinessReport();
    const mech = report.byDomain['classical-mechanics'];
    expect(mech.total).toBeGreaterThan(50);
    expect(mech.engineReady).toBeGreaterThan(0);
    // engine-ready is a strict subset: some mechanics topics stay knowledge-only
    expect(mech.knowledgeOnly + mech.partial).toBeGreaterThan(0);
  });
});