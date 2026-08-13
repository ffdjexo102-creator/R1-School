// ─── R1 Physics Capability Registry — core types ─────────────────────────────
// The single source of truth for physics capability definitions consumed by the
// R1 Lab. Each node is machine-readable and fully self-describing:
// equations with declared symbols + SI units, assumptions, validity regime,
// dependencies, conservation links, solver requirements and observables.

export type PhysicsDomain =
  | 'classical-mechanics'
  | 'fluids'
  | 'elasticity'
  | 'thermodynamics'
  | 'electromagnetism'
  | 'optics'
  | 'waves'
  | 'special-relativity'
  | 'general-relativity'
  | 'quantum'
  | 'atomic'
  | 'nuclear'
  | 'particle'
  | 'condensed'
  | 'plasma'
  | 'astro'
  | 'math';

export type NodeStatus = 'supported' | 'partial' | 'planned';

export type EducationalLevel = 'high' | 'undergraduate' | 'graduate';

export type NodeType =
  | 'law'
  | 'definition'
  | 'principle'
  | 'theorem'
  | 'postulate'
  | 'constitutive_relation'
  | 'empirical_relation'
  | 'approximation'
  | 'model'
  | 'conservation_law'
  | 'symmetry'
  | 'equation'
  | 'derived_equation'
  | 'identity'
  | 'boundary_condition'
  | 'initial_condition'
  | 'constraint'
  | 'constant'
  | 'observable'
  | 'solver'
  | 'experiment'
  | 'visualization'
  | 'material_model'
  | 'particle_model'
  | 'field_model'
  | 'statistical_model';

/** Every symbol used in an equation must be declared with a unit (or dimensionless). */
export interface EquationSymbolDef {
  symbol: string;
  name: string;
  unit: string;
}

export interface PhysicsEquation {
  id: string;
  /** Human-readable / LaTeX-ish rendering of the equation. */
  text: string;
  symbols: EquationSymbolDef[];
  /** Equation ids this one was derived from. */
  derivedFrom?: string[];
  /** Whether the inverse operation is unique, multi-valued, numerical, or impossible. */
  inverseKind?: 'unique' | 'multi-valued' | 'numerical' | 'impossible';
}

export interface SymmetryLink {
  symmetry: string;
  invariant: string;
}

export interface CrossDomainLink {
  target: string;
  relation: string;
}

export interface ConstantSpec {
  symbol: string;
  name: string;
  value: string;
  unit: string;
}

export interface PhysicsNode {
  id: string;
  name: string;
  aliases: string[];
  domain: PhysicsDomain;
  subdomain: string;
  type: NodeType;
  statement: string;
  equations: PhysicsEquation[];
  /** Declared physical constants appearing in the node (CODATA where applicable). */
  constants: ConstantSpec[];
  /** Optional user‑configurable parameters for the node (e.g. mass, gravity, spring constant). */
  inputParameters?: { symbol: string; name: string; unit: string; defaultValue?: number; range?: [number, number]; description?: string }[];
  /** Optional output observables produced by the node. */
  outputParameters?: { symbol: string; name: string; unit: string; derivedFrom?: string[]; expectedRange?: string }[];
  assumptions: string[];
  validity: string;
  /** Node ids this node requires to be usable. */
  dependencies: string[];
  /** Node ids this node directly produces / specializes into. */
  derivedNodes: string[];
  /** Conservation‑rule ids (see conservation.ts) this node participates in. */
  conservationLaws: string[];
  symmetries: SymmetryLink[];
  /** Solver ids (see solvers.ts) suitable for this node. */
  numericalMethods: string[];
  observableOutputs: string[];
  educationalLevel: EducationalLevel;
  difficulty: number;
  status: NodeStatus;
  inverseRelations: string[];
  tags: string[];
  crossDomainLinks: CrossDomainLink[];
  references: string[];
}

export interface GraphEdge {
  from: string;
  to: string;
  type:
    | 'derives'
    | 'depends_on'
    | 'specializes'
    | 'generalizes'
    | 'inverse'
    | 'conserves'
    | 'symmetry_of'
    | 'approximates'
    | 'solves'
    | 'visualizes'
    | 'experiments_on'
    | 'cross_domain';
  description?: string;
}

export interface PhysicsGraph {
  nodes: Map<string, PhysicsNode>;
  edges: GraphEdge[];
  adjacency: Map<string, Set<string>>;
  reverseAdjacency: Map<string, Set<string>>;
}

// ─── Conservation layer ──────────────────────────────────────────────────────

export interface ConservationRule {
  id: string;
  name: string;
  conservedQuantity: string;
  symbol: string;
  unit: string;
  statement: string;
  continuityEquation?: string;
  noetherSymmetry?: string;
  domain: PhysicsDomain;
  applicableRegimes: string[];
  /** Known model domains where the rule fails. */
  violations: string[];
}

// ─── Solver layer ────────────────────────────────────────────────────────────

export type SolverProblemType =
  | 'algebraic'
  | 'linear_system'
  | 'nonlinear_root'
  | 'ode'
  | 'pde'
  | 'eigenvalue'
  | 'optimization'
  | 'monte_carlo'
  | 'constrained_dynamics'
  | 'stiff_ode'
  | 'hamiltonian'
  | 'particle_field'
  | 'circuit'
  | 'thermal'
  | 'wave'
  | 'diffusion'
  | 'fluid';

export interface SolverEntry {
  id: string;
  name: string;
  category: string;
  problemTypes: SolverProblemType[];
  algorithm: string;
  stabilityProperties: string[];
  accuracyOrder: number;
  complexity: string;
  parameters: Record<string, { default: number; description: string }>;
  applicableDomains: PhysicsDomain[];
  limitations: string[];
  references: string[];
}

export interface SolverSelection {
  solverId: string;
  rationale: string;
  confidence: 'high' | 'medium' | 'low';
}

// ─── Explanation layer ───────────────────────────────────────────────────────

export type ExplanationNodeType =
  | 'input'
  | 'physical_object'
  | 'selected_model'
  | 'governing_law'
  | 'substituted_parameters'
  | 'intermediate_quantity'
  | 'numerical_solver'
  | 'final_observable';

export interface ExplanationNodeSpec {
  id: string;
  type: ExplanationNodeType;
  label: string;
  description: string;
  data?: Record<string, unknown>;
}

export interface ExplanationGraph {
  nodes: Map<string, ExplanationNodeSpec>;
  edges: Array<{ from: string; to: string; relation: string }>;
  rootId: string;
}

// ─── Experiment generation ───────────────────────────────────────────────────

export interface ExperimentTemplate {
  id: string;
  title: string;
  objective: string;
  nodeIds: string[];
  controllableParameters: Array<{ symbol: string; unit: string; typicalRange: string; description: string }>;
  measuredVariables: Array<{ symbol: string; unit: string; description: string }>;
  predictedVariables: Array<{ symbol: string; unit: string; derivedFrom: string[]; expectedRange?: string; description?: string }>;
  procedure: string[];
  expectedGraphs: Array<{ xAxis: string; yAxis: string; expectedShape: string; keyFeatures?: string[] }>;
  expectedInvariants: Array<{ name: string; expression: string; conservationLawId?: string }>;
  uncertaintySources: string[];
  failureModes: string[];
  interpretation: string;
  extensionExperiments: string[];
  educationalLevel: EducationalLevel;
  estimatedTimeMinutes: number;
}

export const DOMAIN_LABELS: Record<PhysicsDomain, string> = {
  'classical-mechanics': 'Classical Mechanics',
  fluids: 'Fluids & Continuum Mechanics',
  elasticity: 'Elasticity & Solid Mechanics',
  thermodynamics: 'Thermodynamics & Statistical Physics',
  electromagnetism: 'Electromagnetism',
  optics: 'Optics',
  waves: 'Waves & Acoustics',
  'special-relativity': 'Special Relativity',
  'general-relativity': 'General Relativity',
  quantum: 'Quantum Mechanics',
  atomic: 'Atomic & Molecular Physics',
  nuclear: 'Nuclear Physics',
  particle: 'Particle Physics & Field Theory',
  condensed: 'Condensed Matter & Solid State',
  plasma: 'Plasma Physics',
  astro: 'Astrophysics & Cosmology',
  math: 'Mathematical Physics & Numerical Methods',
};

export const NODE_TYPE_LABELS: Record<NodeType, string> = {
  law: 'Physical Law',
  definition: 'Definition',
  principle: 'Principle',
  theorem: 'Theorem',
  postulate: 'Postulate',
  constitutive_relation: 'Constitutive Relation',
  empirical_relation: 'Empirical Relation',
  approximation: 'Approximation',
  model: 'Model',
  conservation_law: 'Conservation Law',
  symmetry: 'Symmetry',
  equation: 'Equation',
  derived_equation: 'Derived Equation',
  identity: 'Identity',
  boundary_condition: 'Boundary Condition',
  initial_condition: 'Initial Condition',
  constraint: 'Constraint',
  constant: 'Constant',
  observable: 'Observable',
  solver: 'Numerical Solver',
  experiment: 'Experiment',
  visualization: 'Visualization',
  material_model: 'Material Model',
  particle_model: 'Particle Model',
  field_model: 'Field Model',
  statistical_model: 'Statistical Model',
};
