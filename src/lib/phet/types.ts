/**
 * R1 Physics Lab — core types for the PhET-backed simulation registry.
 *
 * The R1 application layer describes simulations declaratively. PhET physics
 * (models, equations, numerical behavior) lives entirely inside the built
 * simulation files served under /phet/sims/<id>/. Nothing in this file
 * re-implements physics.
 */

export type PhysicsDomain =
  | 'mechanics'
  | 'electricity-magnetism'
  | 'waves-optics'
  | 'thermodynamics'
  | 'modern-physics';

export type Discipline =
  | 'physics'
  | 'chemistry'
  | 'biology'
  | 'earth-space'
  | 'mathematics'
  | 'interdisciplinary';

export type BiologySubcategory = 'general-biology' | 'genetics' | 'evolution' | 'neuro' | 'ecology';
export type EarthSpaceSubcategory = 'earth-systems' | 'astronomy' | 'climate' | 'geology';
export type ChemistrySubcategory = 'general-chemistry' | 'physical-chemistry' | 'solutions' | 'reactions';
export type MathematicsSubcategory = 'algebra' | 'geometry' | 'probability' | 'statistics' | 'calculus';

export type SimulationCategoryId =
  | 'mechanics'
  | 'electricity'
  | 'magnetism'
  | 'waves'
  | 'optics'
  | 'energy'
  | 'thermodynamics'
  | 'modern-physics'
  | 'gravity'
  | 'electrostatics'
  | 'nuclear'
  | 'fluids'
  | 'chemistry'
  | 'mathematics'
  | 'biology'
  | 'earth-space'
  | 'biology-genetics'
  | 'biology-evolution'
  | 'biology-neuro'
  | 'earth-climate'
  | 'earth-astronomy'
  | 'math-algebra'
  | 'math-geometry'
  | 'math-probability'
  | 'math-statistics'
  | 'interdisciplinary';

export type SimulationDifficulty = 1 | 2 | 3;

export interface SimulationCategory {
  id: SimulationCategoryId;
  label: string;
  description: string;
  subjects: string[];
}

export interface SimulationEquation {
  /** LaTeX expression, rendered with KaTeX in the R1 UI. */
  latex: string;
  /** Plain-text description of what the equation represents. */
  description: string;
}

export interface SimulationVariable {
  symbol: string;
  name: string;
  unit: string;
}

/** Where the experiment's runtime comes from. */
export type SimulationOrigin = 'phet' | 'r1';

export type EducationalLevel =
  | 'Middle school'
  | 'Middle school / High school'
  | 'High school'
  | 'High school / Introductory university'
  | 'High school / University'
  | 'University'
  | 'Introductory university';

export interface SimulationDefinition {
  /** Registry key — also the route segment: /lab/sim/<id>. */
  id: string;
  title: string;
  category: SimulationCategoryId;
  /** Clean physics domain grouping for top-level filtering. */
  physicsDomain?: PhysicsDomain;
  /** Primary academic discipline — used for subject filters and library sections. */
  discipline: Discipline;
  /** Optional finer subcategory within discipline. */
  subcategory?: string;
  subjects: string[];
  subdomain?: string;
  description: string;
  shortDescription?: string;
  /** 1 = introductory, 2 = intermediate, 3 = advanced. */
  difficulty: SimulationDifficulty;
  /** Educational band, e.g. "High school / Introductory university". */
  educationalLevel: EducationalLevel | string;
  gradeLevel?: string;
  objectives: string[];
  learningObjectives?: string[];
  keyConcepts?: string[];
  variables: SimulationVariable[];
  equations: SimulationEquation[];
  /** Screens exposed by the built simulation (informational). */
  screens: string[];
  /** Source version of the simulation that produced the build. */
  version: string;
  /**
   * Built single-file HTML asset. PhET builds live under
   * /phet/sims/<id>/, R1 originals under /r1sims/<id>/.
   */
  file: string;
  keywords: string[];
  tags?: string[];
  /** Provenance of the runtime. Defaults to 'phet'. */
  origin?: SimulationOrigin;
  /** Verification metadata */
  verified?: boolean;
  phetUrl?: string;
  launchUrl?: string;
  isInteractive?: boolean;
  isAvailable?: boolean;
  concepts?: string[];
  /** Thumbnail/preview URL where permitted */
  thumbnailUrl?: string;
  /** Language availability */
  languages?: string[];
  /** Official PhET status */
  status?: 'published' | 'prototype' | 'legacy';
  /** Related R1 lessons/projects etc. */
  relatedLessons?: string[];
  /** Attribution */
  attribution?: string;
}

export type ActivityKind =
  | 'exploration'
  | 'guided'
  | 'challenge'
  | 'investigation'
  | 'questions'
  | 'conclusion';

export interface LabActivity {
  id: string;
  simId: string;
  kind: ActivityKind;
  title: string;
  description: string;
  instructions: string[];
  tasks: string[];
  questions?: string[];
  challenges?: string[];
  expectedObservations?: string[];
  reflectionPrompts?: string[];
  variables?: string[];
  estimatedMinutes: number;
  difficulty: SimulationDifficulty;
}

export interface LabExperience {
  simId: string;
  activities: LabActivity[];
  totalActivities: number;
  estimatedTotalMinutes: number;
}

export interface SimulationProgress {
  simId: string;
  completedActivities: string[];
  notes: string;
  observations: string;
  lastVisitedAt: number;
  completionPercent: number;
}

export interface RecentExperiment {
  simId: string;
  title: string;
  lastLaunchedAt: number;
  launches: number;
}