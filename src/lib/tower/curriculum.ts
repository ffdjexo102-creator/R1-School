// ─── Infinite Tower — curriculum intelligence ────────────────────────────────
// Floor identity derived from the EXISTING R1 seed syllabus (src/lib/r1/seed/*)
// — the same authored skill graphs that power R1 diagnostics. This module is a
// PROJECTION of that syllabus onto Tower floors, not a second curriculum:
//
//   tower faculty → R1 seed domain → skills ordered by (stage, level)
//   → deterministic per-floor topic / learning objective / question type.
//
// Deterministic by design: (towerSlug, floor, exerciseIndex) always maps to
// the same plan, so progression is stable, testable, and prefetch-safe.

import { mathematics, physics, chemistry } from '@/lib/r1/seed/core-domains.ts';
import { biology, medicine } from '@/lib/r1/seed/life-sciences.ts';
import { computerScience, cybersecurity } from '@/lib/r1/seed/computing.ts';
import type { R1SeedDomain, R1SeedSkill } from '@/lib/r1/seed/types.ts';

/** Faculty Towers mapped onto their R1 syllabus domains (existing slugs). */
const TOWER_DOMAINS: Record<string, R1SeedDomain> = {
  mathematics,
  physics,
  svt: biology,
  st: chemistry,
  cybersecurity,
  coding: computerScience,
  medicine,
};

/** Academic question types — faculty-appropriate examination forms. */
const QUESTION_TYPES: Record<string, readonly string[]> = {
  mathematics: ['calculation', 'equation-solving', 'word-problem', 'interpretation', 'estimation', 'reasoning'],
  physics: ['numerical', 'conceptual', 'graph-interpretation', 'experimental-reasoning', 'dimensional-analysis', 'estimation'],
  chemistry: ['quantitative', 'reaction-reasoning', 'molecular-interpretation', 'conceptual', 'calculation'],
  biology: ['conceptual', 'interpretation', 'process-reasoning', 'diagram-reading', 'application'],
  'computer-science': ['trace-execution', 'complexity-reasoning', 'conceptual', 'debugging', 'design-reading'],
  cybersecurity: ['threat-analysis', 'conceptual', 'scenario-reasoning', 'cryptographic-reasoning'],
  medicine: ['clinical-reasoning', 'interpretation', 'conceptual', 'case-application'],
};

/** Escalation suffixes for repeat passes over the skill ladder. */
const PASS_ESCALATION = [
  '', // first pass: the skill at face value
  ' Work in a multi-step context that combines this skill with an earlier one.',
  ' Apply this skill to an unfamiliar applied scenario requiring abstraction.',
  ' Set a synthesis problem combining this skill with two other areas of the faculty.',
] as const;

export interface TowerFloorPlan {
  /** Seed skill code anchoring this floor (provenance into the R1 syllabus). */
  skillCode: string;
  /** Skill name — the floor's topic (e.g. "Solving Equations"). */
  topic: string;
  /** The seed description — used as the learning objective. */
  learningObjective: string;
  /** Controlled examination form for this exercise. */
  questionType: string;
  /** Escalation demand for this pass over the ladder (0-based). */
  pass: number;
  /** True only on IMPOSSIBLE floors — synthesises several ladder topics. */
  synthesis: boolean;
}

/** Stable normalized fingerprint of a question's text (anti-repetition). */
export function questionFingerprint(text: string): string {
  return text.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

function sortedSkills(domain: R1SeedDomain): R1SeedSkill[] {
  return [...domain.skills].sort(
    (a, b) => a.stage_number - b.stage_number || a.level_number - b.level_number,
  );
}

/**
 * Deterministic academic identity for a floor exercise.
 * Floors walk the faculty's syllabus ladder in order; each full pass raises
 * the cognitive escalation; IMPOSSIBLE floors synthesise three spread topics.
 * Returns null when the faculty has no seeded syllabus (LLM free choice).
 */
export function getFloorPlan(
  towerSlug: string,
  floor: number,
  exerciseIndex: number,
): TowerFloorPlan | null {
  const domain = TOWER_DOMAINS[towerSlug];
  if (!domain) return null;

  const ladder = sortedSkills(domain);
  if (ladder.length === 0) return null;
  const n = ladder.length;
  const types = QUESTION_TYPES[towerSlug] ?? ['conceptual'];

  if (floor >= 1000) {
    // Synthesis: three topics spread across the whole ladder.
    const a = ladder[0];
    const b = ladder[Math.floor(n / 3)];
    const c = ladder[Math.floor((2 * n) / 3)];
    return {
      skillCode: `${a.code}+${b.code}+${c.code}`,
      topic: [a.name, b.name, c.name].join(' + '),
      learningObjective: `Synthesise ${a.name.toLowerCase()}, ${b.name.toLowerCase()} and ${c.name.toLowerCase()} in one coherent line of reasoning.`,
      questionType: types[(floor + exerciseIndex) % types.length],
      pass: 3,
      synthesis: true,
    };
  }

  const idx = (floor - 1) % n;
  const pass = Math.floor((floor - 1) / n);
  const skill = ladder[idx];

  return {
    skillCode: skill.code,
    topic: skill.name,
    learningObjective: skill.description,
    questionType: types[(floor - 1 + exerciseIndex) % types.length],
    pass: Math.min(pass, PASS_ESCALATION.length - 1),
    synthesis: false,
  };
}

/** The escalation sentence for a plan's pass (empty on first pass). */
export function escalationFor(plan: TowerFloorPlan): string {
  return PASS_ESCALATION[plan.pass] ?? '';
}
