import type { PlacementResult } from './placement';
import type { R1PathItem, R1Skill } from './types';

/**
 * Builds the learning path from the domain's skill structure and the
 * deterministic placement:
 *  - skills in stages below the placement stage → mastered;
 *  - skills in the placement stage → recommended (ordered by level, starting
 *    at the placement level);
 *  - skills in later stages → recommended, queued after the placement stage.
 */
export function buildPath(skills: R1Skill[], placement: PlacementResult): R1PathItem[] {
  const sorted = [...skills].sort(
    (a, b) => a.stage_number - b.stage_number || a.level_number - b.level_number
  );

  const path: R1PathItem[] = [];
  for (const s of sorted) {
    let status: R1PathItem['status'];
    if (s.stage_number < placement.stage_number) status = 'mastered';
    else if (s.stage_number === placement.stage_number && s.level_number < placement.level_number) {
      status = 'mastered';
    } else {
      status = 'recommended';
    }
    path.push({
      skill_code: s.code,
      name: s.name,
      stage_number: s.stage_number,
      level_number: s.level_number,
      status,
      reason_code: status === 'mastered' ? 'below_placement' : 'next_progression',
    });
  }
  return path;
}