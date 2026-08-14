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

  const systemBlock = [
    `The student is currently using the R1 Physics Lab simulation "${sim.title}" (${categoryLabel(sim.category)}, ${difficultyLabel(sim.difficulty)} difficulty, ${sim.educationalLevel}).`,
    '',
    '## Topics',
    sim.subjects.map((s) => `- ${s}`).join('\n'),
    '',
    '## Key variables',
    variables.map((v) => `- ${v}`).join('\n'),
    '',
    '## Relevant equations',
    equations.map((e) => `- ${e}`).join('\n'),
    '',
    '## Suggested learning objectives',
    sim.objectives.map((o) => `- ${o}`).join('\n'),
    '',
    'Answer the student’s question about this simulation. Explain concepts using the equations above when relevant. If the question asks about a feature the simulation does not provide, say so clearly instead of inventing data.',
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