/**
 * R1 Physics Lab — core types for the PhET-backed simulation registry.
 *
 * The R1 application layer describes simulations declaratively. PhET physics
 * (models, equations, numerical behavior) lives entirely inside the built
 * simulation files served under /phet/sims/<id>/. Nothing in this file
 * re-implements physics.
 */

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
  | 'mathematics';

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

export interface SimulationDefinition {
  /** Registry key — also the route segment: /lab/sim/<id>. */
  id: string;
  title: string;
  category: SimulationCategoryId;
  subjects: string[];
  description: string;
  /** 1 = introductory, 2 = intermediate, 3 = advanced. */
  difficulty: SimulationDifficulty;
  /** Educational band, e.g. "High school / Introductory university". */
  educationalLevel: string;
  objectives: string[];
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
  /** Provenance of the runtime. Defaults to 'phet'. */
  origin?: SimulationOrigin;
}

export interface RecentExperiment {
  simId: string;
  title: string;
  lastLaunchedAt: number;
  launches: number;
}