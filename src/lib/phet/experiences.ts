/**
 * R1 Physics Lab — Experience & Activity System
 *
 * Each PhET simulation becomes a proper R1 Lab experience with 6 structured
 * activities. Adding a new simulation = adding one entry to registry.ts;
 * activities are generated from templates using that simulation's metadata.
 * No manual page creation required.
 *
 * Activities:
 *  1. Exploration — free investigation
 *  2. Guided Experiment — structured procedure
 *  3. Challenge — achieve a target condition
 *  4. Investigation — vary variables and analyze
 *  5. Questions — conceptual & quantitative
 *  6. Conclusion — reflection & synthesis
 */

import type { LabActivity, LabExperience, SimulationDefinition } from './types';
import { getSimulationById } from './registry';

const ACTIVITY_META: Record<
  LabActivity['kind'],
  { label: string; minutes: number; icon: string }
> = {
  exploration: { label: 'Exploration', minutes: 8, icon: 'compass' },
  guided: { label: 'Guided Experiment', minutes: 15, icon: 'flask' },
  challenge: { label: 'Challenge', minutes: 10, icon: 'target' },
  investigation: { label: 'Investigation', minutes: 18, icon: 'microscope' },
  questions: { label: 'Questions', minutes: 12, icon: 'help' },
  conclusion: { label: 'Conclusion', minutes: 7, icon: 'pen' },
};

function explorationFor(sim: SimulationDefinition): LabActivity {
  const vars = sim.variables.slice(0, 3).map((v) => `${v.symbol} (${v.name})`).join(', ');
  return {
    id: `${sim.id}-exploration`,
    simId: sim.id,
    kind: 'exploration',
    title: `Explore ${sim.title}`,
    description: `Freely investigate ${sim.title}. Change controls, observe how ${vars} interact, and build an intuitive feel before measuring.`,
    instructions: [
      `Launch ${sim.title} and spend 2 minutes clicking every control without measuring. Note what moves, what changes color, and what the meters show.`,
      `Identify the main variables: ${vars}. For each, drag the slider to both extremes and observe the effect.`,
      `Try the different screens: ${sim.screens.join(', ')}. What does each view emphasize?`,
      `Pause, step, and reset. Notice how the simulation conserves ${sim.subjects[0] ?? 'energy'} or shows ${sim.subjects[1] ?? 'fields'}.`,
    ],
    tasks: [
      `List 3 controls and what they change in your own words.`,
      `Sketch or describe one surprising behavior you found.`,
      `Predict: what will happen if you set ${sim.variables[0]?.name ?? 'the main variable'} to its maximum? Test and note the result.`,
    ],
    expectedObservations: [
      `Controls map directly to physical variables; extremes produce visibly different regimes.`,
      `Screens are complementary, not duplicate — each isolates a concept.`,
    ],
    reflectionPrompts: [
      `Which variable had the most dramatic visual effect? Why?`,
      `What did you expect that did NOT happen?`,
    ],
    variables: sim.variables.map((v) => v.symbol),
    estimatedMinutes: ACTIVITY_META.exploration.minutes,
    difficulty: sim.difficulty,
  };
}

function guidedFor(sim: SimulationDefinition): LabActivity {
  const eq = sim.equations[0];
  return {
    id: `${sim.id}-guided`,
    simId: sim.id,
    kind: 'guided',
    title: `Guided: ${eq?.description ?? sim.objectives[0] ?? 'Structured procedure'}`,
    description: `Follow a step-by-step procedure to verify ${eq?.description ?? sim.subjects[0]} and record measurements.`,
    instructions: [
      `Reset the simulation. Set ${sim.variables[0]?.name ?? 'variable 1'} to a mid value and ${sim.variables[1]?.name ?? 'variable 2'} to its default.`,
      `Record the initial reading of ${sim.variables[0]?.symbol ?? 'var'} and the meter value.`,
      `Change ${sim.variables[0]?.name ?? 'the control'} in 5 equal steps. At each step, pause and record the dependent variable.`,
      `Use the relation ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to predict the next value before you measure it.`,
      `Compare predicted vs measured. Note systematic deviations (friction, air resistance, quantization).`,
    ],
    tasks: [
      `Create a table: independent variable vs dependent variable (5 rows).`,
      `Plot the points (on paper or in the simulation's graph if available). Is the trend linear, inverse, or quadratic?`,
      `Calculate one predicted value using ${eq?.latex ? `the equation` : 'the objective'} and compare.`,
    ],
    questions: [
      `What controls did you hold constant? Why?`,
      `What is the largest source of uncertainty in this procedure?`,
    ],
    expectedObservations: [
      `Measurements follow ${eq?.description ?? 'the expected relation'} within the sim's idealized precision; small deviations trace to the sim's model limits.`,
    ],
    estimatedMinutes: ACTIVITY_META.guided.minutes,
    difficulty: sim.difficulty,
  };
}

function challengeFor(sim: SimulationDefinition): LabActivity {
  return {
    id: `${sim.id}-challenge`,
    simId: sim.id,
    kind: 'challenge',
    title: `Challenge: Master ${sim.title}`,
    description: `Achieve a precise physical condition. The simulation is your instrument — you decide the settings.`,
    instructions: [
      `Reset. Without looking at the answer readout (cover it if needed), choose settings that should produce the target condition below.`,
      `Run, pause, and reveal. How close were you?`,
      `Refine in at most 3 tries. Record each attempt and what you changed.`,
    ],
    tasks: [
      `Challenge A: Use ${sim.variables.slice(0, 2).map((v) => v.name).join(' and ')} to achieve the maximum ${sim.variables[0]?.name ?? 'value'} without saturating the display.`,
      `Challenge B: Make the system store equal amounts of two energy forms (or balance two forces/fields) and prove it with a screenshot/meter reading.`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a variable'} that produces a visibly different outcome. Report the threshold.`,
    ],
    challenges: [
      `Maximum ${sim.variables[0]?.name ?? 'value'} while keeping the system stable.`,
      `Equal partition of ${sim.subjects.slice(0, 2).join(' / ')}.`,
      `Sensitivity threshold of ${sim.variables[0]?.name ?? 'the control'}.`,
    ],
    expectedObservations: [
      `Success requires understanding the underlying relation, not random dragging; the threshold reveals the sim's resolution.`,
    ],
    estimatedMinutes: ACTIVITY_META.challenge.minutes,
    difficulty: Math.min(3, sim.difficulty + 1) as LabActivity['difficulty'],
  };
}

function investigationFor(sim: SimulationDefinition): LabActivity {
  const v1 = sim.variables[0];
  const v2 = sim.variables[1];
  return {
    id: `${sim.id}-investigation`,
    simId: sim.id,
    kind: 'investigation',
    title: `Investigation: How ${v1?.name ?? 'A'} depends on ${v2?.name ?? 'B'}`,
    description: `Systematically vary one variable, hold others fixed, and infer the functional relationship.`,
    instructions: [
      `Choose an independent variable (${v1?.name ?? 'var A'}) and a dependent variable (${v2?.name ?? 'var B'} or a meter reading).`,
      `Hold all other controls fixed. Vary the independent variable across its full range in 6 steps.`,
      `At each step, pause and record the dependent value. Keep the method identical (same screen, same meter, same pause point).`,
      `Plot dependent vs independent. Try linear, inverse, square, and square-root fits in your head or on paper. Which matches?`,
      `State the relationship in words and as a proportionality (e.g., "F ∝ 1/r²").`,
    ],
    tasks: [
      `Table of 6 (independent, dependent) pairs.`,
      `Graph with labeled axes and best-fit trend description.`,
      `Proportionality statement plus one-sentence physical explanation.`,
    ],
    questions: [
      `What did you control? What could you NOT control in this simulation?`,
      `How does your fitted trend compare to ${sim.equations[0]?.description ?? 'the theory'}?`,
    ],
    expectedObservations: [
      `The data collapse onto ${sim.equations[0]?.description ?? 'a simple trend'}; holding controls fixed is essential for a clean relationship.`,
    ],
    variables: sim.variables.map((v) => v.symbol),
    estimatedMinutes: ACTIVITY_META.investigation.minutes,
    difficulty: sim.difficulty,
  };
}

function questionsFor(sim: SimulationDefinition): LabActivity {
  const eqs = sim.equations.slice(0, 2);
  return {
    id: `${sim.id}-questions`,
    simId: sim.id,
    kind: 'questions',
    title: `Check: Concepts & Calculations`,
    description: `Conceptual and quantitative questions grounded in ${sim.title}. Answer from observation and the equations, not guessing.`,
    instructions: [
      `Answer without the simulation first, then verify with one targeted run per question.`,
      `For calculations, show the equation and substitution.`,
    ],
    tasks: [],
    questions: [
      `Conceptual: In your own words, what does ${sim.subjects[0] ?? 'this phenomenon'} mean at the particle/field level? Use something you saw in the simulation as evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'the first variable'} while holding others fixed, what happens to ${sim.variables[1]?.name ?? 'the second'} according to ${eqs[0]?.description ?? 'the relation'}? Test and explain.`,
      `Quantitative: Given ${sim.variables[0]?.symbol ?? 'A'} = 2× its current value, predict ${sim.variables[1]?.symbol ?? 'B'} using $${eqs[0]?.latex ?? 'relation'}$. Show work and compare to a measured run.`,
      ...(eqs[1]
        ? [`Quantitative: Use $${eqs[1].latex}$ to predict one additional value and verify.`]
        : []),
      `Transfer: Describe a real-world device or natural phenomenon where the same principle appears (e.g., for ${sim.title}).`,
    ],
    expectedObservations: [
      `Conceptual answers reference specific simulation behaviors; quantitative answers are within 10–20% of the sim's idealized meter before accounting for model simplifications.`,
    ],
    estimatedMinutes: ACTIVITY_META.questions.minutes,
    difficulty: sim.difficulty,
  };
}

function conclusionFor(sim: SimulationDefinition): LabActivity {
  return {
    id: `${sim.id}-conclusion`,
    simId: sim.id,
    kind: 'conclusion',
    title: `Conclusion: What did ${sim.title} teach you?`,
    description: `Synthesize your observations into a coherent physical story and note what remains unresolved.`,
    instructions: [
      `Review your notes, tables, and graphs from the previous activities.`,
      `Write 3–5 sentences that would let a peer reproduce your main finding without seeing the simulation.`,
      `State one limitation of the simulation model (what it idealizes or omits).`,
      `Propose one follow-up experiment you would run with a real lab bench.`,
    ],
    tasks: [
      `Main finding in 3–5 sentences (claim + evidence + reasoning).`,
      `One limitation of the model.`,
      `One follow-up question or experiment.`,
    ],
    reflectionPrompts: [
      `What was the most convincing piece of evidence?`,
      `What would make you change your conclusion?`,
      `How does this connect to the previous simulation you studied?`,
    ],
    estimatedMinutes: ACTIVITY_META.conclusion.minutes,
    difficulty: sim.difficulty,
  };
}

const generators: Record<LabActivity['kind'], (s: SimulationDefinition) => LabActivity> = {
  exploration: explorationFor,
  guided: guidedFor,
  challenge: challengeFor,
  investigation: investigationFor,
  questions: questionsFor,
  conclusion: conclusionFor,
};

export function generateActivitiesForSim(sim: SimulationDefinition): LabActivity[] {
  return (Object.keys(generators) as LabActivity['kind'][]).map((kind) => generators[kind](sim));
}

export function getExperienceForSim(simId: string): LabExperience | null {
  const sim = getSimulationById(simId);
  if (!sim) return null;
  const activities = generateActivitiesForSim(sim);
  return {
    simId,
    activities,
    totalActivities: activities.length,
    estimatedTotalMinutes: activities.reduce((sum, a) => sum + a.estimatedMinutes, 0),
  };
}

export function getActivityForSim(simId: string, activityId: string): LabActivity | null {
  const exp = getExperienceForSim(simId);
  return exp?.activities.find((a) => a.id === activityId) ?? null;
}

// Progress tracking (localStorage, mirrors recent.ts pattern)
const PROGRESS_KEY = 'r1_physics_lab_progress';

export interface StoredProgress {
  [simId: string]: {
    completedActivities: string[];
    notes: string;
    updatedAt: number;
  };
}

export function getAllProgress(): StoredProgress {
  if (typeof window === 'undefined') return {};
  try {
    const raw = window.localStorage.getItem(PROGRESS_KEY);
    if (!raw) return {};
    const parsed = JSON.parse(raw);
    return typeof parsed === 'object' && parsed !== null ? parsed : {};
  } catch {
    return {};
  }
}

export function getProgressForSim(simId: string): { completedActivities: string[]; notes: string } {
  const all = getAllProgress();
  return all[simId] ?? { completedActivities: [], notes: '' };
}

export function toggleActivityCompletion(simId: string, activityId: string): StoredProgress {
  const all = getAllProgress();
  const entry = all[simId] ?? { completedActivities: [], notes: '', updatedAt: Date.now() };
  const set = new Set(entry.completedActivities);
  if (set.has(activityId)) set.delete(activityId);
  else set.add(activityId);
  const next = {
    ...all,
    [simId]: { completedActivities: Array.from(set), notes: entry.notes, updatedAt: Date.now() },
  };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    } catch {}
  }
  return next;
}

export function saveNotesForSim(simId: string, notes: string): void {
  const all = getAllProgress();
  const entry = all[simId] ?? { completedActivities: [], notes: '', updatedAt: Date.now() };
  const next = { ...all, [simId]: { ...entry, notes, updatedAt: Date.now() } };
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
    } catch {}
  }
}

export function getCompletionPercent(simId: string): number {
  const exp = getExperienceForSim(simId);
  if (!exp) return 0;
  const prog = getProgressForSim(simId);
  return Math.round((prog.completedActivities.length / exp.totalActivities) * 100);
}

export { ACTIVITY_META };
