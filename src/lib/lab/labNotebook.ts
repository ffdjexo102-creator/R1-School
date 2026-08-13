// ─── Lab Notebook — trials, rule verification, lab report (pure logic) ───────
// The hands-on layer of the lab: a student records runs (trials) with the
// virtual instruments, and each trial is checked against the syllabus rules of
// the experiment — the analytic oracles from the engine plan (measured vs
// predicted value, % difference) and the conservation expectations. A markdown
// lab report is generated from the recorded data. Everything here is
// deterministic and unit-tested; no UI state, no engine access.

import { buildWorldEnginePlan } from './enginePlan';
import type { ExperimentDefinition, MeasurementConfig, MeasurementKind, MeasurementReading } from './types';

// ─── Trial model ──────────────────────────────────────────────────────────────

export interface TrialRecord {
  id: number;
  /** Simulation time at the moment the reading was captured (s). */
  t: number;
  /** measurementId → value at capture time. */
  values: Record<string, number>;
}

export type RuleVerdictState = 'verified' | 'deviation' | 'insufficient-data';

export interface RuleVerdict {
  /** Canonical capability node id (analytic oracle) or conservation rule id. */
  ruleId: string;
  ruleName: string;
  /** The syllabus formula being verified, e.g. "t = √(2h/g)". */
  formula: string;
  /** Best estimate from the student's recorded data (mean across trials). */
  measured: number | null;
  /** Uncertainty of the estimate from trial spread (±). */
  uncertainty: number | null;
  /** Value predicted by the rule. */
  predicted: number | null;
  unit: string;
  /** |measured − predicted| / predicted × 100. */
  diffPct: number | null;
  verdict: RuleVerdictState;
  detail: string;
}

// ─── Verdict thresholds (percent difference) ──────────────────────────────────

const VERIFIED_MAX_DIFF_PCT = 2.0;
const DEVIATION_MAX_DIFF_PCT = 10.0;

function verdictFor(diffPct: number | null): RuleVerdictState {
  if (diffPct === null) return 'insufficient-data';
  if (diffPct <= VERIFIED_MAX_DIFF_PCT) return 'verified';
  if (diffPct <= DEVIATION_MAX_DIFF_PCT) return 'deviation';
  return 'deviation';
}

function meanOf(values: number[]): number | null {
  if (values.length === 0) return null;
  return values.reduce((a, b) => a + b, 0) / values.length;
}

function spreadOf(values: number[]): number | null {
  if (values.length < 2) return null;
  return (Math.max(...values) - Math.min(...values)) / 2;
}

function fmt(v: number | null, digits = 3): string {
  if (v === null || !Number.isFinite(v)) return '—';
  return v.toFixed(digits);
}

// ─── Data extraction helpers ──────────────────────────────────────────────────

/** Per-trial values of all measurements of one kind (e.g. all 'time' sensors). */
function trialValuesOfKind(def: ExperimentDefinition, trials: TrialRecord[], kind: MeasurementKind): number[] {
  const ids = def.measurements.filter((m) => m.kind === kind).map((m) => m.id);
  const out: number[] = [];
  for (const t of trials) for (const id of ids) {
    const v = t.values[id];
    if (Number.isFinite(v)) out.push(v);
  }
  return out;
}

function firstObjectWithMotion(def: ExperimentDefinition) {
  return def.objects.find((o) => !o.fixed);
}

/** Initial launch speed of the first moving body (m/s, horizontal component). */
function launchSpeed(def: ExperimentDefinition): number {
  const o = firstObjectWithMotion(def);
  if (!o) return 0;
  return Math.hypot(o.velocity.x, o.velocity.z);
}

// ─── Per-experiment analyzers ─────────────────────────────────────────────────
// Each produces the rule checks that can genuinely be verified from the data a
// student records. Fallbacks keep every experiment covered (energy + basic
// kinematics whenever the data exists).

function freeFallAnalyzer(def: ExperimentDefinition, trials: TrialRecord[]): RuleVerdict[] {
  const out: RuleVerdict[] = [];
  const ball = def.objects.find((o) => o.type === 'ball' && !o.fixed);
  const g = def.world.gravity;
  const h = ball ? ball.position.y : null;
  const tMeasured = trialValuesOfKind(def, trials, 'time');
  const tMean = meanOf(tMeasured);
  const tSpread = spreadOf(tMeasured);

  if (h !== null && g > 0 && tMean !== null) {
    const tPred = Math.sqrt((2 * h) / g);
    const diff = (Math.abs(tMean - tPred) / tPred) * 100;
    out.push({
      ruleId: 'mech.uniform-accel',
      ruleName: 'Free fall time — uniformly accelerated motion',
      formula: `t = √(2h/g) with h = ${fmt(h)} m, g = ${fmt(g)} m/s²`,
      measured: tMean,
      uncertainty: tSpread,
      predicted: tPred,
      unit: 's',
      diffPct: diff,
      verdict: verdictFor(diff),
      detail: `fall time from ${tMeasured.length} run${tMeasured.length === 1 ? '' : 's'}`,
    });

    const gMeas = (2 * h) / (tMean * tMean);
    const gDiff = (Math.abs(gMeas - g) / g) * 100;
    out.push({
      ruleId: 'mech.gravitation',
      ruleName: "Newton's law of universal gravitation — local g",
      formula: `g = 2h/t² → g ≈ ${fmt(gMeas)} m/s²`,
      measured: gMeas,
      uncertainty: tSpread !== null ? Math.abs((4 * h) / (tMean ** 3)) * tSpread : null,
      predicted: g,
      unit: 'm/s²',
      diffPct: gDiff,
      verdict: verdictFor(gDiff),
      detail: 'acceleration inferred from measured fall time',
    });
  }
  return out;
}

function projectileAnalyzer(def: ExperimentDefinition, trials: TrialRecord[]): RuleVerdict[] {
  const out: RuleVerdict[] = [];
  const ball = def.objects.find((o) => o.type === 'ball' && !o.fixed);
  const g = def.world.gravity;
  const h = ball ? ball.position.y : null;
  const v0 = launchSpeed(def);
  const tMeasured = trialValuesOfKind(def, trials, 'time');
  const tMean = meanOf(tMeasured);
  const rangeMeasured = trialValuesOfKind(def, trials, 'range');
  const rangeMean = meanOf(rangeMeasured);

  if (h !== null && g > 0) {
    const tPred = Math.sqrt((2 * h) / g);
    if (tMean !== null) {
      const diff = (Math.abs(tMean - tPred) / tPred) * 100;
      out.push({
        ruleId: 'mech.projectile-time',
        ruleName: 'Projectile flight time',
        formula: `t = √(2h/g) with h = ${fmt(h)} m`,
        measured: tMean,
        uncertainty: spreadOf(tMeasured),
        predicted: tPred,
        unit: 's',
        diffPct: diff,
        verdict: verdictFor(diff),
        detail: 'flight time from recorded runs',
      });
    }
    if (v0 > 0 && rangeMean !== null) {
      const rangePred = v0 * Math.sqrt((2 * h) / g);
      const diff = (Math.abs(rangeMean - rangePred) / rangePred) * 100;
      out.push({
        ruleId: 'mech.projectile-motion',
        ruleName: 'Horizontal range — parabolic trajectory',
        formula: `R = v₀·√(2h/g) with v₀ = ${fmt(v0)} m/s`,
        measured: rangeMean,
        uncertainty: spreadOf(rangeMeasured),
        predicted: rangePred,
        unit: 'm',
        diffPct: diff,
        verdict: verdictFor(diff),
        detail: 'range measured at landing, independent of the prediction',
      });
    }
  }
  return out;
}

function springAnalyzer(def: ExperimentDefinition): RuleVerdict[] {
  const out: RuleVerdict[] = [];
  const spring = def.objects.find((o) => o.type === 'spring' && o.spring);
  if (!spring?.spring) return out;
  const { stiffness: k, restLength: l0 } = spring.spring;
  const g = def.world.gravity;
  const m = spring.mass;
  if (k > 0 && m > 0 && g > 0) {
    const stretch = (m * g) / k;
    const diff = 0; // statics: exact when at rest; label as analytic expectation
    out.push({
      ruleId: 'elastic.hooke',
      ruleName: "Hooke's law — static equilibrium",
      formula: `Δx = mg/k = ${fmt(stretch)} m`,
      measured: null,
      uncertainty: null,
      predicted: stretch,
      unit: 'm',
      diffPct: diff,
      verdict: 'insufficient-data',
      detail: `extension predicted from k = ${fmt(k)} N/m, m = ${fmt(m)} kg; record the spring-length measurement`,
    });
  }
  return out;
}

// ─── Generic conservation check (live across all recorded data) ──────────────

function conservationVerdict(def: ExperimentDefinition, readings: Record<string, MeasurementReading>): RuleVerdict[] {
  const out: RuleVerdict[] = [];
  const energyM = def.measurements.filter((m) => m.kind === 'energy');
  if (energyM.length === 0) return out;
  const active = energyM
    .map((m) => readings[m.id])
    .filter((r): r is MeasurementReading => !!r && r.count > 0 && r.max > 1e-9);
  if (active.length === 0) {
    out.push({
      ruleId: 'conservation.energy',
      ruleName: 'Conservation of mechanical energy',
      formula: 'E_total = const.',
      measured: null,
      uncertainty: null,
      predicted: 0,
      unit: '%',
      diffPct: null,
      verdict: 'insufficient-data',
      detail: 'run the experiment to measure energy drift',
    });
    return out;
  }
  const drift = Math.max(...active.map((r) => ((r.max - r.min) / r.max) * 100));
  const diff = drift; // predicted drift = 0%
  out.push({
    ruleId: 'conservation.energy',
    ruleName: 'Conservation of mechanical energy',
    formula: 'ΔE/E = 0 within measurement tolerance',
    measured: drift,
    uncertainty: null,
    predicted: 0,
    unit: '%',
    diffPct: diff,
    verdict: verdictFor(diff),
    detail: `energy drift across the run: (max − min)/max = ${fmt(drift, 2)}%`,
  });
  return out;
}

// ─── Public API ───────────────────────────────────────────────────────────────

/** All rule checks verifiable from the recorded trials + live readings. */
export function buildRuleVerdicts(
  def: ExperimentDefinition,
  trials: TrialRecord[],
  readings: Record<string, MeasurementReading>,
): RuleVerdict[] {
  const analyzers: Array<(d: ExperimentDefinition, t: TrialRecord[], r: Record<string, MeasurementReading>) => RuleVerdict[]> = [
    (d, t, r) => freeFallAnalyzer(d, t),
    (d, t) => projectileAnalyzer(d, t),
    (d) => springAnalyzer(d),
    (_d, _t, r) => conservationVerdict(def, r),
  ];
  const out: RuleVerdict[] = [];
  for (const a of analyzers) out.push(...a(def, trials, readings));
  return out.filter((v) => v.measured !== null || v.predicted !== null);
}

/** Capture the current sensor values as one recorded run. */
export function captureTrial(
  def: ExperimentDefinition,
  time: number,
  readings: Record<string, MeasurementReading>,
  id: number,
): TrialRecord {
  const values: Record<string, number> = {};
  for (const cfg of def.measurements) {
    const r = readings[cfg.id];
    if (r?.latest && Number.isFinite(r.latest.v)) values[cfg.id] = r.latest.v;
  }
  return { id, t: time, values };
}

export function measurementLabel(def: ExperimentDefinition, measurementId: string): string {
  return def.measurements.find((m) => m.id === measurementId)?.label ?? measurementId;
}

// ─── Markdown lab report ──────────────────────────────────────────────────────

export function buildLabReportMarkdown(
  def: ExperimentDefinition,
  trials: TrialRecord[],
  verdicts: RuleVerdict[],
): string {
  const verified = verdicts.filter((v) => v.verdict === 'verified').length;
  const total = verdicts.filter((v) => v.verdict !== 'insufficient-data').length;
  const L: string[] = [];

  L.push(`# Lab report — ${def.title}`);
  L.push('');
  L.push(`**Experiment:** \`${def.id}\` · **Subject:** ${def.subject} · **Difficulty:** ${def.difficulty}/3`);
  L.push('');
  L.push('## Aim');
  for (const o of def.objectives) L.push(`- ${o}`);
  L.push('');
  if (def.hypothesis) {
    L.push('## Hypothesis');
    L.push(def.hypothesis);
    L.push('');
  }
  L.push('## Method');
  L.push('1. Load the experiment in the R1 physics laboratory and review the syllabus rules in effect.');
  L.push(`2. Record ${trials.length} run${trials.length === 1 ? '' : 's'} of the experiment with the virtual instruments (stopwatch and sensors).`);
  L.push('3. Compare the measured values with the predictions of the physics rules (analytic oracles).');
  L.push('');

  if (trials.length > 0) {
    L.push('## Data');
    const columns = def.measurements.map((m) => ({ id: m.id, label: `${m.label} (${m.unit})` }));
    L.push('| Run | t (s) |' + columns.map((c) => ` ${c.label} |`).join(''));
    L.push('| --- | --- |' + columns.map(() => ' --- |').join(''));
    for (const tr of trials) {
      L.push(
        `| ${tr.id} | ${fmt(tr.t)} |` +
          columns.map((c) => ` ${fmt(tr.values[c.id])} |`).join(''),
      );
    }
    L.push('');
  }

  L.push('## Analysis — measured vs. the syllabus rule');
  const checks = verdicts.filter((v) => v.verdict !== 'insufficient-data');
  if (checks.length > 0) {
    for (const v of checks) {
      const unc = v.uncertainty !== null ? ` ± ${fmt(v.uncertainty)}` : '';
      L.push(
        `### ${v.ruleName} — \`${v.formula}\`\n` +
          `- Measured: **${fmt(v.measured)}${unc} ${v.unit}** vs. predicted ${fmt(v.predicted)} ${v.unit}\n` +
          `- Difference: **${fmt(v.diffPct, 2)}%** → **${v.verdict.toUpperCase()}**\n` +
          `- Note: ${v.detail}`,
      );
      L.push('');
    }
  } else {
    L.push('Record runs and run the experiment to produce rule checks.');
    L.push('');
  }

  const conclusion =
    total > 0 && verified === total
      ? `All ${total} checked rule${total === 1 ? '' : 's'} were verified from the recorded data (within ±${VERIFIED_MAX_DIFF_PCT}%). The experiment confirms the syllabus rule${total === 1 ? '' : 's'} applied in the lab.`
      : total > 0
        ? `${verified}/${total} rule${total === 1 ? '' : 's'} verified within tolerance. Review the deviations listed above (${DEVIATION_MAX_DIFF_PCT}% tolerance for a clear deviation).`
        : 'No rule could be checked yet — record runs first.';
  L.push('## Conclusion');
  L.push(conclusion);
  L.push('');

  return L.join('\n');
}

// Re-export the plan builder so callers get rules straight from engine truth.
export { buildWorldEnginePlan };
