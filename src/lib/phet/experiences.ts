/**
 * R1 Simulation Library — Experience & Activity System (Discipline-Aware)
 *
 * Each PhET simulation becomes a proper R1 Lab experience with 6 structured
 * activities. Templates are now subject-aware: physics uses measurements and
 * equations, chemistry uses molecular models, math uses calculations/graphs,
 * biology uses systems/populations, earth-space uses planetary/geological models.
 *
 * Adding a new simulation = adding one entry to registry.ts; activities are
 * generated automatically. No manual page creation required.
 *
 * Activities:
 *  1. Exploration — free investigation (discipline-tuned)
 *  2. Guided Experiment — structured procedure
 *  3. Challenge — achieve a target condition
 *  4. Investigation — vary variables and analyze
 *  5. Questions — conceptual & quantitative (discipline-specific)
 *  6. Conclusion — reflection & synthesis
 */

import type { LabActivity, LabExperience, SimulationDefinition, Discipline } from './types';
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

function disciplineLabel(d: Discipline): string {
  switch (d) {
    case 'physics': return 'physics';
    case 'chemistry': return 'chemistry';
    case 'biology': return 'biology';
    case 'earth-space': return 'earth & space';
    case 'mathematics': return 'mathematics';
    case 'interdisciplinary': return 'interdisciplinary';
    default: return d;
  }
}

function explorationFor(sim: SimulationDefinition): LabActivity {
  const vars = sim.variables.slice(0, 3).map((v) => `${v.symbol} (${v.name})`).join(', ');
  const disc = sim.discipline;
  let description = `Freely investigate ${sim.title}. Change controls, observe how ${vars} interact, and build an intuitive feel before measuring.`;
  let instructions: string[] = [];
  let tasks: string[] = [];
  let expected: string[] = [];
  let reflections: string[] = [];

  if (disc === 'chemistry') {
    description = `Explore ${sim.title} at the particle level. Mix, observe, and connect visible changes to atoms, ions and molecular interactions.`;
    instructions = [
      `Launch ${sim.title} and spend 2 minutes changing concentrations, adding reagents, and observing color/precipitate/pH changes without measuring precisely.`,
      `Identify the key chemical variables: ${vars}. Drag each to extremes (e.g., pure solvent vs saturated) and note visual cues.`,
      `Try the screens: ${sim.screens.join(', ')}. Which view shows particles vs macroscopic properties?`,
      `Pause and observe conservation: count atoms/ions on each side. Does the reaction/equilibrium conserve what it should?`,
    ];
    tasks = [
      `List 3 controls and what chemical change each produces.`,
      `Sketch the molecular view at low vs high ${sim.variables[0]?.name ?? 'concentration'}.`,
      `Predict what happens at saturation/equivalence and test.`,
    ];
    expected = [`Controls map to molecular counts and concentrations; extremes show limiting-reagent or saturation regimes.`];
    reflections = [`Which molecular view most helped you understand the macroscopic property?`];
  } else if (disc === 'biology') {
    description = `Explore ${sim.title} as a living system. Manipulate populations, genes or environments and observe how the system responds.`;
    instructions = [
      `Launch ${sim.title} and spend 2 minutes changing environmental pressures, mutation rates or population sizes without recording.`,
      `Identify the biological variables: ${vars}. Push each to extremes and observe population/selection/membrane effects.`,
      `Try the screens: ${sim.screens.join(', ')}. What biological scale does each emphasize (gene, cell, population)?`,
      `Pause and trace a causal chain: e.g., genotype → phenotype → fitness → frequency change.`,
    ];
    tasks = [
      `List 3 controls and the biological process each affects.`,
      `Describe one surprising population or cellular behavior.`,
      `Predict outcome after doubling ${sim.variables[0]?.name ?? 'a biological factor'} and test.`,
    ];
    expected = [`Mutations generate variation; selection amplifies fit traits over generations; membrane/neuron behavior emerges from ion gradients.`];
    reflections = [`Which trait spread fastest and why? What did the model omit (e.g., drift, migration)?`];
  } else if (disc === 'earth-space') {
    description = `Explore ${sim.title} as an Earth or planetary system. Adjust forcings and watch feedbacks over time and space.`;
    instructions = [
      `Launch ${sim.title} and spend 2 minutes changing temperature, CO₂, distance or orbital parameters without measuring.`,
      `Identify system variables: ${vars}. Move each to extremes and observe glacier length, temperature or orbital stability.`,
      `Try the screens: ${sim.screens.join(', ')}. Which shows the forcing, which the response?`,
      `Pause and trace energy/mass flow: e.g., sunlight → absorption → re-radiation → temperature.`,
    ];
    tasks = [
      `List 3 controls and their system-level effect.`,
      `Describe one threshold or tipping-point behavior.`,
      `Predict glacier/orbit/climate after a step change in ${sim.variables[0]?.name ?? 'forcing'} and test.`,
    ];
    expected = [`Forcings produce lagged, sometimes non-linear system responses; thresholds mark regime change.`];
    reflections = [`What feedback amplified or dampened the change? What’s UK missing (e.g., oceans, tectonics)?`];
  } else if (disc === 'mathematics') {
    description = `Explore ${sim.title} mathematically: change numbers, drag points, and watch graphs, counts and geometric relationships respond.`;
    instructions = [
      `Launch ${sim.title} and spend 2 minutes dragging points, entering numbers, and adjusting sliders without calculating.`,
      `Identify the mathematical objects: ${vars}. Move each across its range and observe graphical/numeric changes.`,
      `Try the screens: ${sim.screens.join(', ')}. Which emphasizes algebra, which geometry, which data?`,
      `Pause and look for invariants: what stays constant when you change ${sim.subjects[0] ?? 'a parameter'}?`,
    ];
    tasks = [
      `List 3 controls and the mathematical transformation each performs.`,
      `Sketch one pattern you found (e.g., area vs side length, slope vs intercept).`,
      `Predict the result of doubling ${sim.variables[0]?.name ?? 'a value'} and verify by calculation and simulation.`,
    ];
    expected = [`Visual and numeric views agree; invariants (area, ratio, probability) emerge through systematic variation.`];
    reflections = [`Which representation (graph, number line, area model) helped most? Why?`];
  } else {
    // physics / interdisciplinary default
    instructions = [
      `Launch ${sim.title} and spend 2 minutes clicking every control without measuring. Note what moves, what changes color, and what the meters show.`,
      `Identify the main variables: ${vars}. For each, drag the slider to both extremes and observe the effect.`,
      `Try the different screens: ${sim.screens.join(', ')}. What does each view emphasize?`,
      `Pause, step, and reset. Notice how the simulation conserves ${sim.subjects[0] ?? 'energy'} or shows ${sim.subjects[1] ?? 'fields'}.`,
    ];
    tasks = [
      `List 3 controls and what they change in your own words.`,
      `Sketch or describe one surprising behavior you found.`,
      `Predict: what will happen if you set ${sim.variables[0]?.name ?? 'the main variable'} to its maximum? Test and note the result.`,
    ];
    expected = [
      `Controls map directly to physical variables; extremes produce visibly different regimes.`,
      `Screens are complementary, not duplicate — each isolates a concept.`,
    ];
    reflections = [
      `Which variable had the most dramatic visual effect? Why?`,
      `What did you expect that did NOT happen?`,
    ];
  }

  return {
    id: `${sim.id}-exploration`,
    simId: sim.id,
    kind: 'exploration',
    title: `Explore ${sim.title}`,
    description,
    instructions,
    tasks,
    expectedObservations: expected,
    reflectionPrompts: reflections,
    variables: sim.variables.map((v) => v.symbol),
    estimatedMinutes: ACTIVITY_META.exploration.minutes,
    difficulty: sim.difficulty,
  };
}

function guidedFor(sim: SimulationDefinition): LabActivity {
  const eq = sim.equations[0];
  const disc = sim.discipline;
  let instructions: string[] = [];
  let tasks: string[] = [];
  let questions: string[] | undefined;
  let desc = `Follow a step-by-step procedure to verify ${eq?.description ?? sim.subjects[0]} and record measurements.`;

  if (disc === 'chemistry') {
    desc = `Follow a guided procedure to test ${eq?.description ?? sim.objectives[0]} — measure concentration, atoms or pH while controlling variables.`;
    instructions = [
      `Reset. Set ${sim.variables[0]?.name ?? 'solute amount'} to a mid value and ${sim.variables[1]?.name ?? 'solution volume'} to default.`,
      `Record initial ${sim.variables[0]?.symbol ?? 'c'} from the probe/meter.`,
      `Change ${sim.variables[0]?.name ?? 'the control'} in 5 steps (e.g., add water, add solid, change bond angle). At each step, pause and record the dependent variable (concentration, pH, bond angle).`,
      `Use ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to predict the next value before measuring.`,
      `Check atom/ion balance: does the particle view conserve atoms?`,
    ];
    tasks = [
      `Table: independent (e.g., moles or electronegativity) vs dependent (pH, concentration, bond angle) — 5 rows.`,
      `Plot or describe trend: linear, logarithmic (pH), or non-linear?`,
      `Calculate one predicted value using the relation and compare to observed.`,
    ];
    questions = [`What did you hold constant (temperature, pressure, total atoms)? Why?`, `Where does the model idealize (e.g., ideal solutions)?`];
  } else if (disc === 'biology') {
    desc = `Follow a guided procedure to test ${sim.objectives[0]} — collect population or cellular data across generations.`;
    instructions = [
      `Reset. Set ${sim.variables[0]?.name ?? 'starting population'} to mid and run for a fixed number of generations/trials.`,
      `Record ${sim.variables[0]?.symbol ?? 'variable'} and the outcome (frequency, count, potential) at time 0.`,
      `Change ${sim.variables[0]?.name ?? 'the factor'} in 5 steps (e.g., mutation rate, selection pressure, stimulus). Run the same duration each time and record outcome.`,
      `Use ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to predict next outcome before running.`,
      `Compare predicted vs observed. Note stochastic variation across replicates.`,
    ];
    tasks = [
      `Table: manipulation vs outcome (5 rows) — include at least one replicate per condition to see variance.`,
      `Graph outcome vs manipulated variable. Is change directional and monotonic?`,
      `Predict one additional condition using the relation and test.`,
    ];
    questions = [`What did you control across runs (generation count, environment, initial frequency)?`, `Why do replicates differ even with same settings?`];
  } else if (disc === 'earth-space') {
    desc = `Follow a guided procedure to test ${eq?.description ?? sim.objectives[0]} across climate or orbital conditions.`;
    instructions = [
      `Reset. Set ${sim.variables[0]?.name ?? 'forcing'} to baseline and ${sim.variables[1]?.name ?? 'system parameter'} to default.`,
      `Record baseline state (glacier length, temperature, orbit period).`,
      `Change ${sim.variables[0]?.name ?? 'forcing'} in 5 equal steps. At each step, wait for system to approach equilibrium and record response.`,
      `Use ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to predict next equilibrium before measuring.`,
      `Compare predicted vs observed; note lag and feedback.`,
    ];
    tasks = [
      `Table: forcing vs system response (5 rows) with units.`,
      `Plot response vs forcing. Linear, logarithmic or threshold?`,
      `Calculate one predicted equilibrium using the relation and compare, accounting for lag.`,
    ];
    questions = [`What did you hold constant (e.g., solar constant, orbital distance)?`, `What feedback could your measurements not isolate?`];
  } else if (disc === 'mathematics') {
    desc = `Follow a guided procedure to verify ${eq?.description ?? sim.subjects[0]} — collect numbers, compute, and compare to graphs.`;
    instructions = [
      `Reset. Set ${sim.variables[0]?.name ?? 'parameter'} to a mid value.`,
      `Record initial ${sim.variables[0]?.symbol ?? 'value'} and the displayed result (area, slope, probability).`,
      `Change ${sim.variables[0]?.name ?? 'the parameter'} in 5 equal steps. At each step, pause and record dependent value (area, count, mean, etc.).`,
      `Use ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to compute the next value before observing.`,
      `Compare computed vs displayed. Note rounding and model assumptions.`,
    ];
    tasks = [
      `Table: parameter vs result (5 rows) — include computed prediction.`,
      `Plot result vs parameter. Is trend linear, quadratic, or inverse?`,
      `Compute one predicted value by hand and compare to simulation.`,
    ];
    questions = [`What did you keep fixed (e.g., shape, sample size)?`, `Where does the simulation round or idealize?`];
  } else {
    instructions = [
      `Reset the simulation. Set ${sim.variables[0]?.name ?? 'variable 1'} to a mid value and ${sim.variables[1]?.name ?? 'variable 2'} to its default.`,
      `Record the initial reading of ${sim.variables[0]?.symbol ?? 'var'} and the meter value.`,
      `Change ${sim.variables[0]?.name ?? 'the control'} in 5 equal steps. At each step, pause and record the dependent variable.`,
      `Use the relation ${eq ? `$$${eq.latex}$$ — ${eq.description}` : sim.objectives[0]} to predict the next value before you measure it.`,
      `Compare predicted vs measured. Note systematic deviations (friction, air resistance, quantization).`,
    ];
    tasks = [
      `Create a table: independent variable vs dependent variable (5 rows).`,
      `Plot the points (on paper or in the simulation's graph if available). Is the trend linear, inverse, or quadratic?`,
      `Calculate one predicted value using ${eq?.latex ? `the equation` : 'the objective'} and compare.`,
    ];
    questions = [
      `What controls did you hold constant? Why?`,
      `What is the largest source of uncertainty in this procedure?`,
    ];
  }

  return {
    id: `${sim.id}-guided`,
    simId: sim.id,
    kind: 'guided',
    title: `Guided: ${eq?.description ?? sim.objectives[0] ?? 'Structured procedure'}`,
    description: desc,
    instructions,
    tasks,
    questions,
    expectedObservations: [
      `Measurements follow ${eq?.description ?? 'the expected relation'} within the sim's idealized precision; deviations trace to model limits.`,
    ],
    estimatedMinutes: ACTIVITY_META.guided.minutes,
    difficulty: sim.difficulty,
  };
}

function challengeFor(sim: SimulationDefinition): LabActivity {
  const disc = sim.discipline;
  let desc = `Achieve a precise condition. The simulation is your instrument — you decide the settings.`;
  let tasks: string[] = [];
  let challenges: string[] = [];
  if (disc === 'chemistry') {
    desc = `Achieve a target chemical state (concentration, formula or geometry). Choose the molecular recipe.`;
    tasks = [
      `Challenge A: Prepare a solution of exact target concentration (e.g., 0.50 M) by choosing moles and volume — verify with the meter without overshooting.`,
      `Challenge B: Build the given formula with the correct atom counts and geometry (e.g., match a real molecule’s shape).`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a variable'} that visibly changes ${sim.variables[1]?.name ?? 'the property'} (threshold).`,
    ];
    challenges = [
      `Exact concentration without saturation.`,
      `Correct stoichiometry and bond angle.`,
      `Sensitivity threshold of ${sim.variables[0]?.name ?? 'the control'}.`,
    ];
  } else if (disc === 'biology') {
    desc = `Achieve a target biological outcome (fixation, equilibrium, or signal). Tune the living system.`;
    tasks = [
      `Challenge A: Drive allele frequency to fixation (or 50:50) within a fixed number of generations by tuning ${sim.variables.slice(0,2).map(v=>v.name).join(' and ')}.`,
      `Challenge B: Produce a stable membrane potential or sustained firing pattern and prove it with traces.`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a factor'} that flips the outcome (e.g., survival vs extinction, firing vs silent).`,
    ];
    challenges = [
      `Controlled population outcome within constraints.`,
      `Stable physiological pattern.`,
      `Tipping point of ${sim.variables[0]?.name ?? 'the factor'}.`,
    ];
  } else if (disc === 'earth-space') {
    desc = `Achieve a target system state (stable orbit, glacier equilibrium or climate). You set the forcings.`;
    tasks = [
      `Challenge A: Create a circular or closed orbit with given bodies and prove it stays closed for 2+ periods.`,
      `Challenge B: Stabilize the system at a target temperature/glacier length without overshoot — document the forcing you used.`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a forcing'} that triggers a visibly different regime (e.g., collapse, escape, tipping).`,
    ];
    challenges = [
      `Stable orbital or climate state within tolerances.`,
      `Equilibrium without drift.`,
      `Threshold forcing of ${sim.variables[0]?.name ?? 'the control'}.`,
    ];
  } else if (disc === 'mathematics') {
    desc = `Achieve a target mathematical construction or distribution — choose parameters to hit the mark.`;
    tasks = [
      `Challenge A: Build the exact target shape/number/distribution (e.g., area = 12, fraction = 3/4, mean = 5) in ≤3 moves.`,
      `Challenge B: Construct equivalent representations (e.g., different shapes with same area, different fractions that are equal, same data set with same mean).`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a parameter'} that changes the classification (e.g., flips inequality, crosses threshold).`,
    ];
    challenges = [
      `Exact construction under constraints.`,
      `Equivalence with different appearance.`,
      `Minimal change that changes category.`,
    ];
  } else {
    tasks = [
      `Challenge A: Use ${sim.variables.slice(0, 2).map((v) => v.name).join(' and ')} to achieve the maximum ${sim.variables[0]?.name ?? 'value'} without saturating the display.`,
      `Challenge B: Make the system store equal amounts of two energy forms (or balance two forces/fields) and prove it with a screenshot/meter reading.`,
      `Challenge C: Find the smallest change in ${sim.variables[0]?.name ?? 'a variable'} that produces a visibly different outcome. Report the threshold.`,
    ];
    challenges = [
      `Maximum ${sim.variables[0]?.name ?? 'value'} while keeping the system stable.`,
      `Equal partition of ${sim.subjects.slice(0, 2).join(' / ')}.`,
      `Sensitivity threshold of ${sim.variables[0]?.name ?? 'the control'}.`,
    ];
  }
  return {
    id: `${sim.id}-challenge`,
    simId: sim.id,
    kind: 'challenge',
    title: `Challenge: Master ${sim.title}`,
    description: desc,
    instructions: [
      `Reset. Without looking at the answer readout (cover it if needed), choose settings that should produce the target condition below.`,
      `Run, pause, and reveal. How close were you?`,
      `Refine in at most 3 tries. Record each attempt and what you changed.`,
    ],
    tasks,
    challenges,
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
  const disc = sim.discipline;
  let desc = `Systematically vary one variable, hold others fixed, and infer the functional relationship.`;
  let instructions: string[] = [];
  let tasks: string[] = [];
  let questions: string[] | undefined;

  if (disc === 'chemistry') {
    desc = `Systematically vary a chemical variable and infer how it controls the molecular/macroscopic property.`;
    instructions = [
      `Choose independent (${v1?.name ?? 'var A'}) and dependent (${v2?.name ?? 'var B'} or pH/concentration/geometry) — e.g., moles vs concentration.`,
      `Hold other conditions fixed (temperature, pressure, atom totals where applicable). Vary independent across its full range in 6 steps.`,
      `At each step, pause and record dependent. Keep method identical (same probe, same particle view).`,
      `Plot dependent vs independent. Does trend match ${sim.equations[0]?.description ?? 'Beer–Lambert or pH log trend'}?`,
      `State relationship in words and as a formula/proportionality.`,
    ];
    tasks = [
      `Table of 6 (independent, dependent) pairs with units and particle counts where relevant.`,
      `Graph with labeled axes and trend description (linear, log, inverse, threshold).`,
      `Proportionality/equation statement plus molecular explanation.`,
    ];
    questions = [`What did you control? What could you NOT control (e.g., temperature, solubility limit)?`, `How does your fit compare to ${sim.equations[0]?.description ?? 'theory'}? Where does it deviate near saturation?`];
  } else if (disc === 'biology') {
    desc = `Systematically vary a biological factor and infer how it shapes the living outcome across replicates.`;
    instructions = [
      `Choose independent (${v1?.name ?? 'var A'}) and dependent (frequency, count, potential) — e.g., selection strength vs fixation time.`,
      `Hold other factors fixed (generation count, starting frequency, population size). Vary independent in 6 steps. Run at least 2 replicates per condition if stochastic.`,
      `At each step, pause and record dependent. Keep duration/method identical.`,
      `Plot dependent vs independent (include spread across replicates). What trend emerges?`,
      `State relationship in words and as a proportionality or threshold statement.`,
    ];
    tasks = [
      `Table of 6 conditions × outcome (with replicates).`,
      `Graph with spread; describe trend and variability.`,
      `Statement of relationship plus biological mechanism.`,
    ];
    questions = [`What did you control? What stochastic effects remain?`, `How does your trend compare to ${sim.equations[0]?.description ?? 'theory'}?`];
  } else if (disc === 'earth-space') {
    desc = `Systematically vary a forcing and infer the system’s response function, including lags and thresholds.`;
    instructions = [
      `Choose independent (${v1?.name ?? 'forcing'}) and dependent (${v2?.name ?? 'response'} or glacier length/temperature/orbit period).`,
      `Hold other forcings fixed. Vary independent across its full range in 6 steps, waiting for near-equilibrium each time.`,
      `At each step, pause and record dependent. Keep integration time and measurement method identical.`,
      `Plot dependent vs independent. Is response linear, logarithmic, or threshold-like?`,
      `State relationship as a proportionality and note any tipping point.`,
    ];
    tasks = [
      `Table of 6 (forcing, response) pairs at equilibrium.`,
      `Graph with trend and threshold annotation.`,
      `Proportionality/threshold statement plus physical explanation.`,
    ];
    questions = [`What did you control? What lags or feedbacks complicated measurement?`, `How does trend compare to ${sim.equations[0]?.description ?? 'theory'}?`];
  } else if (disc === 'mathematics') {
    desc = `Systematically vary a parameter and infer the mathematical relationship from the pattern.`;
    instructions = [
      `Choose independent (${v1?.name ?? 'parameter'}) and dependent (${v2?.name ?? 'result'} or area/count/mean).`,
      `Hold other settings fixed. Vary independent in 6 steps across its range.`,
      `At each step, record dependent. Keep representation (graph, number line, area) identical.`,
      `Plot dependent vs independent. Try linear, quadratic, inverse fits mentally; which matches?`,
      `State relationship as an equation or proportionality.`,
    ];
    tasks = [
      `Table of 6 (parameter, result) pairs.`,
      `Graph with labeled axes and fit description.`,
      `Equation/proportionality statement plus visual justification.`,
    ];
    questions = [`What did you fix? What couldn't you control?`, `How does trend compare to ${sim.equations[0]?.description ?? 'expected formula'}?`];
  } else {
    instructions = [
      `Choose an independent variable (${v1?.name ?? 'var A'}) and a dependent variable (${v2?.name ?? 'var B'} or a meter reading).`,
      `Hold all other controls fixed. Vary the independent variable across its full range in 6 steps.`,
      `At each step, pause and record the dependent value. Keep the method identical (same screen, same meter, same pause point).`,
      `Plot dependent vs independent. Try linear, inverse, square, and square-root fits in your head or on paper. Which matches?`,
      `State the relationship in words and as a proportionality (e.g., "F ∝ 1/r²").`,
    ];
    tasks = [
      `Table of 6 (independent, dependent) pairs.`,
      `Graph with labeled axes and best-fit trend description.`,
      `Proportionality statement plus one-sentence physical explanation.`,
    ];
    questions = [
      `What did you control? What could you NOT control in this simulation?`,
      `How does your fitted trend compare to ${sim.equations[0]?.description ?? 'the theory'}?`,
    ];
  }

  return {
    id: `${sim.id}-investigation`,
    simId: sim.id,
    kind: 'investigation',
    title: `Investigation: How ${v1?.name ?? 'A'} depends on ${v2?.name ?? 'B'}`,
    description: desc,
    instructions,
    tasks,
    questions,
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
  const disc = sim.discipline;
  let questions: string[] = [];
  if (disc === 'chemistry') {
    questions = [
      `Conceptual: Explain at the particle level what ${sim.subjects[0] ?? 'this process'} means. Use the molecular view as evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'moles'} while holding ${sim.variables[1]?.name ?? 'volume'} fixed, what happens to ${sim.variables[1]?.name ?? 'concentration'} per $${eqs[0]?.latex ?? 'relation'}$? Test and explain with particles.`,
      `Quantitative: Given ${sim.variables[0]?.symbol ?? 'A'} = 2×, predict ${sim.variables[1]?.symbol ?? 'B'} using $${eqs[0]?.latex ?? 'relation'}$. Show work and compare to a measured run.`,
      ...(eqs[1] ? [`Quantitative: Use $${eqs[1].latex}$ — predict and verify, noting conservation.`] : []),
      `Transfer: Where does this chemistry appear in everyday life (e.g., cooking, cleaning, body)? Describe the parallel.`,
    ];
  } else if (disc === 'biology') {
    questions = [
      `Conceptual: In your own words, what does ${sim.subjects[0] ?? 'selection/expression'} mean at the population/cell level? Cite simulation evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'mutation/selection'} while holding others fixed, what happens to ${sim.variables[1]?.name ?? 'frequency/trait'}? Test and explain biologically.`,
      `Quantitative: Use $${eqs[0]?.latex ?? 'relation'}$ to predict an outcome for a doubled input; show calculation and compare to replicate average. Why does variance matter?`,
      ...(eqs[1] ? [`Quantitative: Use $${eqs[1].latex}$ for a second prediction and test.`] : []),
      `Transfer: Name a real ecosystem, breeding program, or disease where this mechanism matters. Connect.`,
    ];
  } else if (disc === 'earth-space') {
    questions = [
      `Conceptual: Explain ${sim.subjects[0] ?? 'the earth system response'} in terms of energy/mass flow. Use the simulation's flow view as evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'forcing'} while holding others fixed, what does $${eqs[0]?.latex ?? 'relation'}$ predict for ${sim.variables[1]?.name ?? 'response'}? Test and explain feedback.`,
      `Quantitative: Given ${sim.variables[0]?.symbol ?? 'A'} = 2×, predict ${sim.variables[1]?.symbol ?? 'B'} using $${eqs[0]?.latex ?? 'relation'}$. Compare to equilibrium run; discuss lag.`,
      ...(eqs[1] ? [`Quantitative: Use $${eqs[1].latex}$ to predict another value.`] : []),
      `Transfer: Relate to a real place/time (e.g., ice age, modern warming, a planetary system). What’s similar/different?`,
    ];
  } else if (disc === 'mathematics') {
    questions = [
      `Conceptual: What does ${sim.subjects[0] ?? 'the mathematical idea'} mean visually? Use the simulation's representation as evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'input'} while holding others fixed, what happens to ${sim.variables[1]?.name ?? 'output'} per $${eqs[0]?.latex ?? 'relation'}$? Test and explain.`,
      `Quantitative: Use $${eqs[0]?.latex ?? 'relation'}$ to compute a value for doubled input; show substitution and compare to displayed result. Explain any rounding.`,
      ...(eqs[1] ? [`Quantitative: Use $${eqs[1].latex}$ for a second calculation.`] : []),
      `Transfer: Where outside math class does this structure appear (e.g., pricing, data, design)? Give an example.`,
    ];
  } else {
    questions = [
      `Conceptual: In your own words, what does ${sim.subjects[0] ?? 'this phenomenon'} mean at the particle/field level? Use something you saw in the simulation as evidence.`,
      `Conceptual: If you double ${sim.variables[0]?.name ?? 'the first variable'} while holding others fixed, what happens to ${sim.variables[1]?.name ?? 'the second'} according to ${eqs[0]?.description ?? 'the relation'}? Test and explain.`,
      `Quantitative: Given ${sim.variables[0]?.symbol ?? 'A'} = 2× its current value, predict ${sim.variables[1]?.symbol ?? 'B'} using $${eqs[0]?.latex ?? 'relation'}$. Show work and compare to a measured run.`,
      ...(eqs[1]
        ? [`Quantitative: Use $${eqs[1].latex}$ to predict one additional value and verify.`]
        : []),
      `Transfer: Describe a real-world device or natural phenomenon where the same principle appears (e.g., for ${sim.title}).`,
    ];
  }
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
    questions,
    expectedObservations: [
      `Conceptual answers reference specific simulation behaviors; quantitative answers are within 10–20% of the sim's idealized meter before accounting for model simplifications.`,
    ],
    estimatedMinutes: ACTIVITY_META.questions.minutes,
    difficulty: sim.difficulty,
  };
}

function conclusionFor(sim: SimulationDefinition): LabActivity {
  const disc = sim.discipline;
  let desc = `Synthesize your observations into a coherent story and note what remains unresolved.`;
  let instructions = [
    `Review your notes, tables, and graphs from the previous activities.`,
    `Write 3–5 sentences that would let a peer reproduce your main finding without seeing the simulation.`,
    `State one limitation of the simulation model (what it idealizes or omits).`,
    `Propose one follow-up experiment you would run with a real lab bench.`,
  ];
  let tasks = [
    `Main finding in 3–5 sentences (claim + evidence + reasoning).`,
    `One limitation of the model.`,
    `One follow-up question or experiment.`,
  ];
  let prompts = [
    `What was the most convincing piece of evidence?`,
    `What would make you change your conclusion?`,
    `How does this connect to the previous simulation you studied?`,
  ];
  if (disc === 'biology') {
    desc = `Synthesize into a biological story (mechanism → population/system outcome) and note evolutionary or physiological limits.`;
    tasks[2] = `One follow-up experiment in a real organism or field study.`;
    prompts = [`What evidence most convincingly links mechanism to outcome?`, `What does the model simplify (e.g., no migration, infinite population)?`, `How does this connect to another biological system you know?`];
  } else if (disc === 'chemistry') {
    desc = `Synthesize into a chemical story (particles → macroscopic property) and note idealizations.`;
    tasks[2] = `One follow-up bench experiment (e.g., titration, spectroscopy).`;
  } else if (disc === 'earth-space') {
    desc = `Synthesize into an Earth/planetary story (forcing → feedback → equilibrium) and note scale limits.`;
    tasks[2] = `One follow-up field or orbital observation.`;
  } else if (disc === 'mathematics') {
    desc = `Synthesize into a mathematical story (pattern → generalization → proof sketch) and note domain limits.`;
    tasks[2] = `One follow-up construction or data set to test your generalization.`;
  }
  return {
    id: `${sim.id}-conclusion`,
    simId: sim.id,
    kind: 'conclusion',
    title: `Conclusion: What did ${sim.title} teach you?`,
    description: desc,
    instructions,
    tasks,
    reflectionPrompts: prompts,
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
