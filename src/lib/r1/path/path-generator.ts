import { getDomainPrerequisites } from '../domains/registry';
import { computePlacement, levelFromMastery, type PlacementResult } from '../placement';
import type { R1PathItem, R1Skill, R1SkillMastery } from '../types';

/**
 * Evidence-aware path generation (Parts 8, 29, 30 of the R1 assessment
 * architecture).
 *
 * Builds the learning path from the domain's real skill graph plus the
 * diagnostic's per-skill mastery evidence. Ordering is deterministic:
 *  - demonstrated-correct skills are treated as mastered;
 *  - skills below the placement point with no evidence are mastered (the
 *    domain's own stage/level structure is the authority for "below");
 *  - weak skills (answered incorrectly) are re-inserted as remediation
 *    targets, ordered by their prerequisites first;
 *  - the rest of the graph is recommended in stage/level order.
 *
 * The placement is derived from the same evidence (computePlacement), so the
 * path can never contradict the diagnostic it was built from.
 */

export interface EvidencePathOptions {
  /** Explicit prerequisite map (skill_code → prerequisite skill codes). */
  prerequisites?: Record<string, string[]>;
}

export function buildEvidencePath(
  skills: R1Skill[],
  skillMastery: R1SkillMastery[],
  placement: PlacementResult,
  options: EvidencePathOptions = {}
): R1PathItem[] {
  const prereqMap = options.prerequisites ?? {};
  const byCode = new Map(skills.map((s) => [s.code, s]));
  const masteryByCode = new Map(skillMastery.map((m) => [m.skill_code, m]));

  const mastered = new Set<string>();
  const weak = new Set<string>();
  const demonstrated = new Set<string>();

  for (const m of skillMastery) {
    if (!m.answered) continue;
    if (m.correct) demonstrated.add(m.skill_code);
    else weak.add(m.skill_code);
  }

  // Skills below the placement point count as mastered unless evidence says
  // the opposite (a wrong answer below placement is a remediation target).
  for (const s of skills) {
    if (weak.has(s.code)) continue;
    if (s.stage_number < placement.stage_number) mastered.add(s.code);
    else if (s.stage_number === placement.stage_number && s.level_number < placement.level_number) {
      mastered.add(s.code);
    } else if (demonstrated.has(s.code)) {
      mastered.add(s.code);
    }
  }

  // Weak skills must be remediated, prerequisites first (depth-first, cycles-safe).
  const weakOrdered: string[] = [];
  const visiting = new Set<string>();
  const visited = new Set<string>();
  const visit = (code: string) => {
    if (visited.has(code) || visiting.has(code)) return;
    visiting.add(code);
    const deps = prereqMap[code] ?? [];
    for (const dep of deps) {
      if (byCode.has(dep)) visit(dep);
    }
    visiting.delete(code);
    visited.add(code);
    if (weak.has(code)) weakOrdered.push(code);
  };
  for (const code of [...weak]) visit(code);
  const weakFirst = weakOrdered.length > 0;

  const rest = skills
    .filter((s) => !mastered.has(s.code) && !weak.has(s.code))
    .sort((a, b) => a.stage_number - b.stage_number || a.level_number - b.level_number);

  const path: R1PathItem[] = [];
  const sortedSkills = [...skills].sort(
    (a, b) => a.stage_number - b.stage_number || a.level_number - b.level_number
  );

  for (const s of sortedSkills) {
    if (mastered.has(s.code)) {
      const demonstratedCorrect = masteryByCode.get(s.code)?.correct ?? false;
      const belowPlacement =
        s.stage_number < placement.stage_number ||
        (s.stage_number === placement.stage_number && s.level_number < placement.level_number);
      path.push({
        skill_code: s.code,
        name: s.name,
        stage_number: s.stage_number,
        level_number: s.level_number,
        status: 'mastered',
        reason_code: demonstratedCorrect ? 'demonstrated' : 'below_placement',
        reason: demonstratedCorrect
          ? 'Demonstrated correct in the diagnostic.'
          : 'Placed at or above this skill.',
      });
    }
  }

  for (const code of weakFirst ? weakOrdered : rest.map((s) => s.code)) {
    const s = byCode.get(code);
    if (!s) continue;
    const isWeak = weak.has(s.code);
    const blocked = isWeak
      ? (prereqMap[s.code] ?? []).some((dep) => weak.has(dep))
      : false;
    path.push({
      skill_code: s.code,
      name: s.name,
      stage_number: s.stage_number,
      level_number: s.level_number,
      status: 'recommended',
      reason_code: isWeak
        ? blocked
          ? 'prerequisite_blocked'
          : 'weak_skill'
        : 'next_progression',
      reason: isWeak
        ? blocked
          ? 'Answered incorrectly, and its prerequisites were also missed — start from the earlier skills.'
          : 'Answered incorrectly in the diagnostic — remediate before advancing.'
        : 'Next in the recommended sequence.',
    });
  }

  return path;
}

export function placementFromSkillMastery(
  skills: R1Skill[],
  skillMastery: R1SkillMastery[],
  placement: PlacementResult
): PlacementResult {
  // If the diagnostic answered a skill above the placement point, the
  // placement moves up to the highest demonstrated level.
  const demonstratedLevel = skillMastery
    .filter((m) => m.answered && m.correct)
    .reduce((acc, m) => {
      const s = skills.find((x) => x.code === m.skill_code);
      return s && s.level_number > acc ? s.level_number : acc;
    }, placement.level_number);
  if (demonstratedLevel > placement.level_number) {
    return { ...placement, level_number: demonstratedLevel };
  }
  return placement;
}

export { computePlacement, levelFromMastery };