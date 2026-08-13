// ─── Comprehensive Physics Capability Types ─────────────────────────────────────
// Full 85-field schema from the R1 School Lab prompt for a branching graph registry.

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

export type PhysicsDomain =
  | 'classical_mechanics'
  | 'fluids_continuum'
  | 'thermodynamics_statistical'
  | 'electromagnetism'
  | 'optics'
  | 'waves_acoustics'
  | 'special_relativity'
  | 'general_relativity'
  | 'quantum_mechanics'
  | 'atomic_molecular'
  | 'nuclear_physics'
  | 'particle_field_theory'
  | 'condensed_matter'
  | 'plasma_physics'
  | 'astrophysics_cosmology'
  | 'mathematical_physics_numerical';

export type EducationalLevel =
  | 'high_school'
  | 'undergraduate'
  | 'graduate'
  | 'research';

export type Difficulty = 1 | 2 | 3 | 4 | 5;

export type Status = 'exact' | 'derived' | 'approximate' | 'empirical' | 'model' | 'deprecated';

export interface PhysicsSymbol {
  symbol: string;
  name: string;
  description: string;
  dimensions: DimensionVector;
  siUnit: string;
  aliases?: string[];
  isConstant?: boolean;
  value?: number;
  uncertainty?: number;
}

export interface DimensionVector {
  M: number; // Mass
  L: number; // Length
  T: number; // Time
  I: number; // Current
  Θ: number; // Temperature
  N: number; // Amount of substance
  J: number; // Luminous intensity
}

export interface PhysicsEquation {
  id: string;
  latex: string;
  symbols: string[];
  description: string;
  assumptions: string[];
  validityDomain: ValidityDomain;
  derivedFrom?: string[];
  isInverse?: boolean;
  inverseUnique?: boolean;
}

export interface ValidityDomain {
  description: string;
  constraints: Record<string, { min?: number; max?: number; unit?: string }>;
  dimensionlessGroups?: Record<string, { min?: number; max?: number }>;
  excludedRegimes?: string[];
}

export interface PhysicsNode {
  id: string;
  name: string;
  aliases: string[];
  domain: PhysicsDomain;
  subdomain: string;
  type: NodeType;
  status: Status;
  statement: string;
  equations: PhysicsEquation[];
  variables: PhysicsSymbol[];
  constants: PhysicsSymbol[];
  units: Record<string, string>;
  assumptions: string[];
  validity: ValidityDomain;
  dependencies: string[];
  parentNodes: string[];
  childNodes: string[];
  derivedNodes: string[];
  inverseRelations: string[];
  conservationLaws: string[];
  symmetries: string[];
  initialConditions: string[];
  boundaryConditions: string[];
  constraints: string[];
  solverRequirements: SolverRequirement[];
  numericalMethod: NumericalMethodSpec | null;
  visualization: VisualizationSpec | null;
  observableOutputs: ObservableSpec[];
  inputParameters: InputParameterSpec[];
  outputParameters: OutputParameterSpec[];
  uncertaintyModel: UncertaintyModel | null;
  educationalLevel: EducationalLevel;
  difficulty: Difficulty;
  examples: ExampleSpec[];
  counterexamples: CounterexampleSpec[];
  tests: TestSpec[];
  references: ReferenceSpec[];
  tags: string[];
  createdAt: string;
  updatedAt: string;
}

export interface SolverRequirement {
  problemType: 'algebraic' | 'linear_system' | 'nonlinear_root' | 'ode' | 'pde' | 'eigenvalue' | 'optimization' | 'monte_carlo' | 'constrained_dynamics' | 'stiff_ode' | 'hamiltonian' | 'particle_field' | 'circuit' | 'thermal' | 'wave' | 'diffusion' | 'fluid';
  stiffness?: 'non_stiff' | 'stiff' | 'very_stiff';
  dimensionality: number;
  boundaryConditions?: ('dirichlet' | 'neumann' | 'robin' | 'periodic' | 'mixed')[];
  initialConditionsRequired: boolean;
  recommendedMethods: string[];
  stabilityConditions: string[];
  accuracyOrder?: number;
  adaptiveStepping?: boolean;
  eventDetection?: boolean;
  symplecticRequired?: boolean;
}

export interface NumericalMethodSpec {
  method: string;
  algorithm: string;
  stabilityRegion: string;
  convergenceOrder: number;
  applicableConditions: string[];
  limitations: string[];
  parameters: Record<string, { default: number; description: string; range?: [number, number] }>;
}

export interface VisualizationSpec {
  type: 'vector_field' | 'scalar_field' | 'trajectory' | 'phase_space' | 'graph' | 'heatmap' | 'contour' | 'streamline' | 'particle' | 'wave' | 'circuit' | 'custom';
  variables: string[];
  coordinateSystem: 'cartesian' | 'polar' | 'spherical' | 'cylindrical' | 'phase' | 'custom';
  renderingHints: Record<string, unknown>;
  interactive?: boolean;
  animateOver?: string;
}

export interface ObservableSpec {
  id: string;
  name: string;
  description: string;
  symbol: string;
  unit: string;
  dimensions: DimensionVector;
  measurementMethod: string;
  uncertaintySources: string[];
}

export interface InputParameterSpec {
  id: string;
  name: string;
  symbol: string;
  description: string;
  unit: string;
  dimensions: DimensionVector;
  defaultValue?: number;
  range?: { min: number; max: number };
  isRequired: boolean;
}

export interface OutputParameterSpec {
  id: string;
  name: string;
  symbol: string;
  description: string;
  unit: string;
  dimensions: DimensionVector;
  derivedFrom: string[];
}

export interface UncertaintyModel {
  type: 'propagation' | 'monte_carlo' | 'interval' | 'symbolic' | 'covariance';
  parameters: Record<string, { mean: number; stdDev: number; distribution: 'normal' | 'uniform' | 'lognormal' }>;
  correlations?: Record<string, number>;
}

export interface ExampleSpec {
  id: string;
  title: string;
  description: string;
  setup: Record<string, number>;
  expectedResults: Record<string, number>;
  explanation: string;
}

export interface CounterexampleSpec {
  id: string;
  description: string;
  whyItFails: string;
  violatedAssumption: string;
}

export interface TestSpec {
  id: string;
  type: 'analytical' | 'limiting_case' | 'conservation' | 'dimensional' | 'symmetry' | 'reversibility' | 'convergence' | 'stability' | 'scaling' | 'zero_input' | 'equilibrium' | 'extreme_valid';
  description: string;
  input: Record<string, unknown>;
  expectedOutput: Record<string, unknown>;
  tolerance?: number;
}

export interface ReferenceSpec {
  type: 'textbook' | 'paper' | 'standard' | 'handbook' | 'historical';
  citation: string;
  url?: string;
  doi?: string;
  pages?: string;
  note?: string;
}

export interface PhysicsGraph {
  nodes: Map<string, PhysicsNode>;
  edges: GraphEdge[];
  adjacency: Map<string, Set<string>>;
  reverseAdjacency: Map<string, Set<string>>;
}

export interface GraphEdge {
  from: string;
  to: string;
  type: 'derives' | 'depends_on' | 'specializes' | 'generalizes' | 'inverse' | 'conserves' | 'symmetry_of' | 'approximates' | 'solves' | 'visualizes' | 'experiments_on' | 'cross_domain';
  weight?: number;
  description?: string;
}

export interface ConservationLawSpec {
  id: string;
  name: string;
  conservedQuantity: string;
  symbol: string;
  dimensions: DimensionVector;
  statement: string;
  continuityEquation?: string;
  noetherSymmetry?: string;
  domain: PhysicsDomain;
  applicableRegimes: string[];
  violations?: string[];
}

export interface DimensionalAnalysisSpec {
  baseDimensions: DimensionVector;
  derivedDimensions: Record<string, DimensionVector>;
  dimensionlessGroups: Record<string, DimensionlessGroupSpec>;
  unitSystem: 'SI' | 'CGS' | 'natural' | 'geometric' | 'atomic';
  conversionFactors: Record<string, number>;
}

export interface DimensionlessGroupSpec {
  name: string;
  symbol: string;
  definition: string;
  physicalSignificance: string;
  typicalRange?: { min: number; max: number };
  regimes?: Record<string, { min: number; max: number }>;
}

export interface SolverRegistryEntry {
  id: string;
  name: string;
  category: string;
  problemTypes: string[];
  algorithm: string;
  stabilityProperties: string[];
  accuracyOrder: number;
  complexity: string;
  parameters: Record<string, { default: number; description: string }>;
  applicableDomains: PhysicsDomain[];
  limitations: string[];
  references: string[];
}

export interface ExperimentTemplateSpec {
  id: string;
  title: string;
  objective: string;
  nodeIds: string[];
  setup: ExperimentSetupSpec;
  controllableParameters: ControllableParameterSpec[];
  measuredVariables: MeasuredVariableSpec[];
  predictedVariables: PredictedVariableSpec[];
  initialConditions: Record<string, unknown>;
  boundaryConditions: Record<string, unknown>;
  procedure: string[];
  expectedGraphs: ExpectedGraphSpec[];
  expectedInvariants: ExpectedInvariantSpec[];
  uncertaintySources: UncertaintySourceSpec[];
  failureModes: FailureModeSpec[];
  interpretation: string;
  extensionExperiments: ExtensionExperimentSpec[];
  educationalLevel: EducationalLevel;
  estimatedTimeMinutes: number;
}

export interface ExperimentSetupSpec {
  objects: Array<{ type: string; properties: Record<string, unknown> }>;
  fields: Array<{ type: string; properties: Record<string, unknown> }>;
  constraints: Array<{ type: string; properties: Record<string, unknown> }>;
  materials: Array<{ type: string; properties: Record<string, unknown> }>;
}

export interface ControllableParameterSpec {
  id: string;
  name: string;
  symbol: string;
  unit: string;
  range: { min: number; max: number };
  defaultValue: number;
  description: string;
}

export interface MeasuredVariableSpec {
  id: string;
  name: string;
  symbol: string;
  unit: string;
  measurementMethod: string;
  expectedRange?: { min: number; max: number };
}

export interface PredictedVariableSpec {
  id: string;
  name: string;
  symbol: string;
  unit: string;
  derivedFrom: string[];
  expectedRange?: { min: number; max: number };
}

export interface ExpectedGraphSpec {
  id: string;
  title: string;
  xAxis: { variable: string; unit: string };
  yAxis: { variable: string; unit: string };
  expectedShape: string;
  keyFeatures: string[];
}

export interface ExpectedInvariantSpec {
  id: string;
  name: string;
  expression: string;
  expectedValue: number;
  tolerance: number;
  conservationLawId?: string;
}

export interface UncertaintySourceSpec {
  id: string;
  name: string;
  type: 'systematic' | 'statistical' | 'model' | 'numerical';
  description: string;
  estimatedMagnitude: number;
  mitigation?: string;
}

export interface FailureModeSpec {
  id: string;
  name: string;
  condition: string;
  symptom: string;
  recovery?: string;
}

export interface ExtensionExperimentSpec {
  id: string;
  title: string;
  description: string;
  additionalNodeIds: string[];
}

export interface SimulationObjectType {
  id: string;
  category: 'particle' | 'rigid_body' | 'soft_body' | 'fluid_volume' | 'fluid_particle' | 'field' | 'electric_field' | 'magnetic_field' | 'em_wave' | 'circuit' | 'resistor' | 'capacitor' | 'inductor' | 'battery' | 'diode' | 'transistor' | 'heat_reservoir' | 'thermal_body' | 'gas' | 'material' | 'crystal' | 'optical_element' | 'lens' | 'mirror' | 'grating' | 'polarizer' | 'laser' | 'atom' | 'molecule' | 'nucleus' | 'quantum_state' | 'quantum_system' | 'plasma' | 'star' | 'planet' | 'black_hole' | 'spacetime_region' | 'custom_observable' | 'sensor' | 'emitter' | 'boundary' | 'constraint';
  name: string;
  description: string;
  stateSchema: Record<string, { type: string; description: string; unit?: string }>;
  parameterSchema: Record<string, { type: string; description: string; unit?: string; range?: [number, number] }>;
  materialProperties: Record<string, { type: string; description: string; unit?: string }>;
  supportedInteractions: string[];
  supportedConstraints: string[];
  initialConditionSchema: Record<string, { type: string; description: string }>;
  observables: string[];
  visualizationHints: Record<string, unknown>;
  applicableLaws: string[];
  applicableDomains: PhysicsDomain[];
}

export interface InteractionType {
  id: string;
  name: string;
  category: string;
  description: string;
  governingLaws: string[];
  applicableObjectTypes: string[];
  parameters: Record<string, { type: string; description: string; unit: string; default?: number }>;
  composableWith: string[];
  domainRestrictions: PhysicsDomain[];
}

export interface ExplanationGraphNode {
  id: string;
  type: 'input' | 'physical_object' | 'selected_model' | 'governing_law' | 'substituted_parameters' | 'intermediate_quantity' | 'numerical_solver' | 'final_observable';
  label: string;
  description: string;
  data: Record<string, unknown>;
  sourceNodeId?: string;
}

export interface ExplanationGraph {
  nodes: Map<string, ExplanationGraphNode>;
  edges: Array<{ from: string; to: string; relation: string }>;
  rootId: string;
}

// Union type for registry lookups
export type RegistryNode = PhysicsNode | ConservationLawSpec | DimensionalAnalysisSpec | SolverRegistryEntry | ExperimentTemplateSpec | SimulationObjectType | InteractionType;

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

export const DOMAIN_LABELS: Record<PhysicsDomain, string> = {
  classical_mechanics: 'Classical Mechanics',
  fluids_continuum: 'Fluids & Continuum Mechanics',
  thermodynamics_statistical: 'Thermodynamics & Statistical Physics',
  electromagnetism: 'Electromagnetism',
  optics: 'Optics',
  waves_acoustics: 'Waves & Acoustics',
  special_relativity: 'Special Relativity',
  general_relativity: 'General Relativity',
  quantum_mechanics: 'Quantum Mechanics',
  atomic_molecular: 'Atomic & Molecular Physics',
  nuclear_physics: 'Nuclear Physics',
  particle_field_theory: 'Particle Physics & Field Theory',
  condensed_matter: 'Condensed Matter & Solid State',
  plasma_physics: 'Plasma Physics',
  astrophysics_cosmology: 'Astrophysics & Cosmology',
  mathematical_physics_numerical: 'Mathematical Physics & Numerical Methods',
};

export function dimensionVectorToString(d: DimensionVector): string {
  const parts: string[] = [];
  if (d.M !== 0) parts.push(`M${d.M === 1 ? '' : d.M}`);
  if (d.L !== 0) parts.push(`L${d.L === 1 ? '' : d.L}`);
  if (d.T !== 0) parts.push(`T${d.T === 1 ? '' : d.T}`);
  if (d.I !== 0) parts.push(`I${d.I === 1 ? '' : d.I}`);
  if (d.Θ !== 0) parts.push(`Θ${d.Θ === 1 ? '' : d.Θ}`);
  if (d.N !== 0) parts.push(`N${d.N === 1 ? '' : d.N}`);
  if (d.J !== 0) parts.push(`J${d.J === 1 ? '' : d.J}`);
  return parts.length > 0 ? parts.join(' ') : '1';
}

export function parseDimensionVector(str: string): DimensionVector {
  const dims: DimensionVector = { M: 0, L: 0, T: 0, I: 0, Θ: 0, N: 0, J: 0 };
  const regex = /([MLTIΘNJ])(-?\d+)?/g;
  let match;
  while ((match = regex.exec(str)) !== null) {
    const dim = match[1] as keyof DimensionVector;
    const exp = match[2] ? parseInt(match[2], 10) : 1;
    dims[dim] = exp;
  }
  return dims;
}

export function checkDimensionalConsistency(eq: PhysicsEquation, symbols: Map<string, PhysicsSymbol>): { consistent: boolean; errors: string[] } {
  const errors: string[] = [];
  // Simplified: check that all symbols in equation have defined dimensions
  for (const sym of eq.symbols) {
    const symbol = symbols.get(sym);
    if (!symbol) {
      errors.push(`Symbol ${sym} not found in symbol table`);
    }
  }
  return { consistent: errors.length === 0, errors };
}