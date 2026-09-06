/**
 * R1 Physics Lab — AI Integration Layer.
 *
 * Builds the simulation context handed to the R1 AI Tutor so it can answer
 * questions about the currently running simulation. The context is purely
 * declarative (registry metadata) — it never fabricates live measurement
 * data or state that is not technically accessible.
 */

import type { SimulationDefinition } from './types';
import { categoryLabel, difficultyLabel } from './registry';

export interface SimulationAiContext {
  simulationId: string;
  title: string;
  category: string;
  difficulty: string;
  educationalLevel: string;
  subjects: string[];
  variables: string[];
  equations: string[];
  objectives: string[];
  /** Markdown block injected into the AI conversation as grounding context. */
  systemBlock: string;
}

export function buildSimulationAiContext(sim: SimulationDefinition): SimulationAiContext {
  const variables = sim.variables.map((v) => `${v.symbol} — ${v.name} (${v.unit})`);
  const equations = sim.equations.map((e) => `${e.latex}  —  ${e.description}`);

  const disciplineNote =
    sim.discipline === 'chemistry' ? ' Chemistry focus: use molecular models, reaction stoichiometry, concentration, and conservation reasoning. '
    : sim.discipline === 'biology' ? ' Biology focus: use systems, populations, genetics, and cellular relationships; emphasize observations over equations. '
    : sim.discipline === 'earth-space' ? ' Earth & Space focus: use planetary systems, geological processes, and climate feedbacks; emphasize systems thinking. '
    : sim.discipline === 'mathematics' ? ' Mathematics focus: use calculations, graphs, patterns, functions, and statistical reasoning; show steps and visual justification. '
    : sim.discipline === 'physics' ? ' Physics focus: use measurements, predictions, equations, variables, and quantitative experiments. '
    : ' Interdisciplinary focus: connect concepts across domains. ';

  const systemBlock = [
    `The student is currently using the R1 University Simulation Library simulation "${sim.title}" (${categoryLabel(sim.category)} · ${sim.discipline}, ${difficultyLabel(sim.difficulty)} difficulty, ${sim.educationalLevel}).`,
    disciplineNote,
    '',
    '## Topics',
    sim.subjects.map((s) => `- ${s}`).join('\n'),
    '',
    '## Key variables',
    variables.map((v) => `- ${v}`).join('\n'),
    '',
    '## Relevant equations / relationships',
    equations.map((e) => `- ${e}`).join('\n'),
    '',
    '## Suggested learning objectives',
    sim.objectives.map((o) => `- ${o}`).join('\n'),
    '',
    `Answer the student’s question about this ${sim.discipline} simulation. Explain concepts using the ${sim.discipline === 'mathematics' ? 'calculations and graphs' : sim.discipline === 'chemistry' ? 'molecular and concentration reasoning' : sim.discipline === 'biology' ? 'systems and population reasoning' : sim.discipline === 'earth-space' ? 'systems and planetary reasoning' : 'equations and observations'} above when relevant. If the question asks about a feature the simulation does not provide, say so clearly instead of inventing data.`,
    'Distinguish PhET simulation (University of Colorado Boulder) from R1 University educational content (objectives, activities, AI tutor).',
  ].join('\n');

  return {
    simulationId: sim.id,
    title: sim.title,
    category: categoryLabel(sim.category),
    difficulty: difficultyLabel(sim.difficulty),
    educationalLevel: sim.educationalLevel,
    subjects: sim.subjects,
    variables,
    equations,
    objectives: sim.objectives,
    systemBlock,
  };
}