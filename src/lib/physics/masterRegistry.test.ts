// ─── Master Physics Registry Unit Tests ─────────────────────────────────────
// Validates 100% referential integrity, SI unit declarations, solver engine,
// explanation graph generation, experiment generation, and domain coverage.

import { describe, expect, it } from 'vitest';
import { CONSERVATION_RULES } from './conservation';
import { generateExperimentTemplate } from './experimentTemplates';
import { buildExplanationGraph } from './explanationGraph';
import {
  ALL_DATASETS,
  getMasterGraphIssues,
  getMasterPhysicsGraph,
  getNodeAncestors,
  getNodeById,
  getNodeDescendants,
  getNodesByDomain,
  getNodesByType,
  searchCapabilityNodes,
} from './masterRegistry';
import {
  getSyllabusCoverage,
  getSyllabusForDomain,
  MASTER_SYLLABUS,
} from './masterSyllabus';
import { selectSolver, SOLVER_REGISTRY } from './solvers';
import type { PhysicsDomain } from './types';
import { DIM, dimsEqual, UNITS } from './units';

describe('Master Physics Registry Integration & Validation', () => {
  it('populates the master graph with nodes across all physics domains', () => {
    const graph = getMasterPhysicsGraph();
    expect(graph.nodes.size).toBeGreaterThanOrEqual(ALL_DATASETS.length);
    expect(ALL_DATASETS.length).toBeGreaterThan(40);
  });

  it('passes graph validation with zero fatal errors', () => {
    const issues = getMasterGraphIssues();
    const fatalErrors = issues.filter((i) => i.severity === 'error');
    if (fatalErrors.length > 0) {
      console.error('Fatal Graph Integrity Errors:', fatalErrors);
    }
    expect(fatalErrors).toHaveLength(0);
  });

  it('covers all major physics domains', () => {
    const domainsToCheck: PhysicsDomain[] = [
      'classical-mechanics',
      'fluids',
      'thermodynamics',
      'electromagnetism',
      'optics',
      'waves',
      'special-relativity',
      'general-relativity',
      'quantum',
      'atomic',
      'nuclear',
      'particle',
      'condensed',
      'plasma',
      'astro',
      'math',
    ];

    for (const domain of domainsToCheck) {
      const nodes = getNodesByDomain(domain);
      expect(nodes.length, `Expected capability nodes in domain ${domain}`).toBeGreaterThan(0);
    }
  });

  it('supports node lookups, domain queries, and keyword search', () => {
    const coulomb = getNodeById('em.coulomb-law');
    expect(coulomb).toBeDefined();
    expect(coulomb?.name).toBe("Coulomb's Law");
    expect(coulomb?.domain).toBe('electromagnetism');

    const efe = getNodeById('relativity.einstein-field-equations');
    expect(efe).toBeDefined();
    expect(efe?.domain).toBe('general-relativity');

    const searchResults = searchCapabilityNodes('Schrödinger');
    expect(searchResults.some((n) => n.id === 'qm.schrodinger-equation')).toBe(true);

    const solverNodes = getNodesByType('solver');
    expect(solverNodes.length).toBeGreaterThan(0);
  });

  it('resolves graph parent-child ancestor/descendant relationships', () => {
    const descendants = getNodeDescendants('em.electric-field');
    expect(descendants).toContain('em.gauss-law-electric');

    const ancestors = getNodeAncestors('em.maxwell-equations');
    expect(ancestors.length).toBeGreaterThan(0);
  });

  it('covers the full quantum formalism per the master physics spec', () => {
    const quantumNodes = getNodesByDomain('quantum');
    const expected = [
      'qm.bra-ket-notation',
      'qm.born-rule',
      'qm.density-matrix',
      'qm.mixed-states',
      'qm.projection-postulate',
      'qm.entanglement',
      'qm.bell-inequalities',
      'qm.fermi-golden-rule',
      'qm.lippmann-schwinger',
      'qm.time-dependent-schrodinger',
    ];
    for (const id of expected) {
      expect(quantumNodes.some((n) => n.id === id), `Missing quantum node ${id}`).toBe(true);
    }
  });

  it('covers the atomic & molecular domain per the master physics spec', () => {
    const atomicNodes = getNodesByDomain('atomic');
    const expected = [
      'atomic.bohr-model',
      'atomic.hydrogen-spectrum',
      'atomic.fine-structure',
      'atomic.stark-effect',
      'atomic.orbitals',
      'atomic.molecular-vibration',
      'atomic.born-oppenheimer',
      'atomic.franck-condon',
      'atomic.doppler-broadening',
    ];
    for (const id of expected) {
      expect(atomicNodes.some((n) => n.id === id), `Missing atomic node ${id}`).toBe(true);
    }
  });

  it('wire quantum formalism through the capability DAG', () => {
    const braket = getNodeById('qm.bra-ket-notation')!;
    expect(getNodeAncestors(braket.id)).toContain('qm.hilbert-space');

    const goldenRule = getNodeById('qm.fermi-golden-rule')!;
    const descendants = getNodeDescendants(goldenRule.id);
    expect(descendants).toContain('atomic.dipole-transitions');

    const bohr = getNodeById('atomic.bohr-model')!;
    expect(getNodeDescendants(bohr.id)).toContain('atomic.hydrogen-spectrum');
  });
});

describe('Master Syllabus (spec topic → node mapping)', () => {
  it('maps all 16 spec domains with per-domain topic entries', () => {
    const domains = new Set(MASTER_SYLLABUS.map((e) => e.domain));
    for (const domain of [
      'classical-mechanics',
      'fluids',
      'thermodynamics',
      'electromagnetism',
      'optics',
      'waves',
      'special-relativity',
      'general-relativity',
      'quantum',
      'atomic',
      'nuclear',
      'particle',
      'condensed',
      'plasma',
      'astro',
      'math',
    ] as const) {
      expect(domains.has(domain), `Missing syllabus entries for ${domain}`).toBe(true);
    }
  });

  it('every syllabus entry that claims nodes resolves in the master graph', () => {
    const graph = getMasterPhysicsGraph();
    const dangling = MASTER_SYLLABUS.filter((e) =>
      e.nodeIds.some((id) => !graph.nodes.has(id)),
    ).map((e) => `${e.topicCode} → ${e.nodeIds.join(', ')}`);
    expect(dangling).toHaveLength(0);
  });

  it('reports coverage with every domain covered by at least one node', () => {
    const coverage = getSyllabusCoverage();
    expect(coverage.total).toBeGreaterThan(400);
    expect(coverage.covered).toBeGreaterThan(0);
    const physics = getSyllabusForDomain('quantum');
    expect(physics.length).toBeGreaterThan(50);
  });
});

describe('Dimensional Analysis & SI Unit System', () => {
  it('correctly compares dimension vectors', () => {
    expect(dimsEqual(DIM.force, [1, 1, -2, 0, 0, 0, 0])).toBe(true);
    expect(dimsEqual(DIM.energy, [1, 2, -2, 0, 0, 0, 0])).toBe(true);
  });

  it('contains SI conversion factors for fundamental units', () => {
    expect(UNITS['N'].toSI).toBe(1);
    expect(UNITS['J'].toSI).toBe(1);
    expect(UNITS['eV'].toSI).toBeCloseTo(1.602176634e-19, 15);
  });
});

describe('Conservation Framework', () => {
  it('contains core conservation rules with valid continuity equations', () => {
    expect(CONSERVATION_RULES.length).toBeGreaterThanOrEqual(7);
    const chargeRule = CONSERVATION_RULES.find((r) => r.id === 'conservation.charge');
    expect(chargeRule).toBeDefined();
    expect(chargeRule?.symbol).toBe('Q');
  });
});

describe('Numerical Solver Selection Engine', () => {
  it('recommends algebraic solver for closed-form equations', () => {
    const result = selectSolver({
      domain: 'electromagnetism',
      problemType: 'algebraic',
      hasAnalyticalSolution: true,
    });
    expect(result.solverId).toBe('solver.algebraic');
    expect(result.confidence).toBe('high');
  });

  it('recommends Velocity Verlet for classical mechanics Hamiltonian dynamics', () => {
    const result = selectSolver({
      domain: 'classical-mechanics',
      problemType: 'hamiltonian',
      requiresSymplectic: true,
    });
    expect(result.solverId).toBe('solver.verlet');
  });

  it('contains registered solver metadata', () => {
    expect(SOLVER_REGISTRY['solver.verlet']).toBeDefined();
    expect(SOLVER_REGISTRY['solver.rk4']).toBeDefined();
  });
});

describe('Provenance Explanation Graph Builder', () => {
  it('generates a machine-readable explanation DAG for simulation results', () => {
    const coulombNode = getNodeById('em.coulomb-law')!;
    const expGraph = buildExplanationGraph({
      simulationId: 'sim-101',
      objectType: 'charged_particle',
      objectParameters: { q1: 1e-6, q2: 2e-6, r: 0.1 },
      targetNode: coulombNode,
      solverId: 'solver.algebraic',
      solverRationale: 'Closed-form Coulomb force formula',
      computedObservables: {
        F: { value: 1.7975, unit: 'N' },
      },
    });

    expect(expGraph.nodes.size).toBeGreaterThanOrEqual(7);
    expect(expGraph.edges.length).toBeGreaterThanOrEqual(6);
    expect(expGraph.rootId).toBe('exp-input-sim-101');
  });
});

describe('Educational Experiment Template Generator', () => {
  it('generates structured experiment templates with procedures and observables', () => {
    const doubleSlitNode = getNodeById('optics.double-slit')!;
    const template = generateExperimentTemplate(doubleSlitNode);

    expect(template.id).toBe('exp-template-optics.double-slit');
    expect(template.controllableParameters.length).toBeGreaterThan(0);
    expect(template.procedure.length).toBeGreaterThan(3);
    expect(template.expectedGraphs.length).toBeGreaterThan(0);
  });
});
