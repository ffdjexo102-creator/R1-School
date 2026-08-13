// ─── Nuclear Physics Dataset ─────────────────────────────────────────────────
// Radioactivity, decay laws, binding energy, and Q-values. Expansion of the
// full 23-topic nuclear domain (mass defect, semi-empirical mass formula,
// shell model, fission/fusion, criticality, cross sections, ...) is ongoing.

import type { PhysicsNode } from '../capabilityGraph';
import { dset, eq, sym } from './helpers';

const N_NU = dset('nuclear');

export const NUCLEAR_DATASET: PhysicsNode[] = [
  N_NU({
    id: 'nuclear.decay-law',
    name: 'Radioactive Decay Law',
    subdomain: 'radioactivity',
    type: 'law',
    statement: 'The rate at which an unstable radioactive nucleus decays is proportional to the number of undecayed radioactive nuclei remaining.',
    equations: [
      eq('decay.law', 'N(t) = N_0 · e^(- λ · t)', [
        sym('N(t)', 'remaining radioactive nuclei count', 'dimensionless'),
        sym('N_0', 'initial number of nuclei', 'dimensionless'),
        sym('λ', 'decay constant', '1/s'),
        sym('t', 'elapsed time', 's'),
      ], { inverseKind: 'unique' }),
      eq('decay.half-life', 't_half = ln(2) / λ', [
        sym('t_half', 'radioactive half-life', 's'),
        sym('λ', 'decay constant', '1/s'),
      ], { inverseKind: 'unique' }),
    ],
    assumptions: ['Independent uncorrelated nuclear decays (Poisson process).', 'Large N_0.'],
    validity: 'Universally valid across alpha, beta, and gamma radioactive decay channels.',
    dependencies: ['math.differential-equations'],
    derivedNodes: ['nuclear.binding-energy'],
    conservationLaws: ['conservation.mass', 'conservation.charge'],
    symmetries: [],
    numericalMethods: ['solver.algebraic', 'solver.monte_carlo'],
    observableOutputs: ['activity A = λN', 'half-life'],
    educationalLevel: 'high',
    difficulty: 2,
    status: 'supported',
  }),

  N_NU({
    id: 'nuclear.binding-energy',
    name: 'Nuclear Binding Energy & Q-Value',
    subdomain: 'nuclear structure',
    type: 'derived_equation',
    statement: 'The energy required to disassemble a nucleus into its constituent free protons and neutrons, calculated via mass defect.',
    equations: [
      eq('binding-energy.def', 'E_b = [ (Z · m_p + N · m_n) - m_nucleus ] · c²', [
        sym('E_b', 'total nuclear binding energy', 'J'),
        sym('Z', 'atomic number (proton count)', 'dimensionless'),
        sym('m_p', 'free proton mass', 'kg'),
        sym('N', 'neutron count (A - Z)', 'dimensionless'),
        sym('m_n', 'free neutron mass', 'kg'),
        sym('m_nucleus', 'actual bound nucleus mass', 'kg'),
        sym('c', 'speed of light', 'm/s'),
      ], { derivedFrom: ['energy-momentum.invariant'], inverseKind: 'unique' }),
      eq('q-value.eq', 'Q = [ ∑ m_reactants - ∑ m_products ] · c²', [
        sym('Q', 'reaction energy released', 'J'),
        sym('m_reactants', 'initial rest masses', 'kg'),
        sym('m_products', 'final rest masses', 'kg'),
        sym('c', 'speed of light', 'm/s'),
      ]),
    ],
    constants: [
      { symbol: 'm_p', name: 'proton mass', value: '1.67262192369e-27', unit: 'kg' },
      { symbol: 'm_n', name: 'neutron mass', value: '1.67492749804e-27', unit: 'kg' },
    ],
    assumptions: ['Isolated nuclear reactions.'],
    validity: 'Governs nuclear power, stellar nucleosynthesis, fission, and fusion reactors.',
    dependencies: ['relativity.energy-momentum', 'nuclear.decay-law'],
    derivedNodes: [],
    conservationLaws: ['conservation.energy', 'conservation.charge'],
    symmetries: [],
    numericalMethods: ['solver.algebraic'],
    observableOutputs: ['binding energy per nucleon E_b/A', 'reaction Q-value'],
    educationalLevel: 'high',
    difficulty: 2,
    status: 'supported',
  }),
];