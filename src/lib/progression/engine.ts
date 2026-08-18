import { PROGRESSION_CONFIG, PROJECT_EVIDENCE_RANK, type ProjectEvidence } from './config';

/**
 * R1 Unified Progression Engine — deterministic, explainable, XP-agnostic.
 *
 * Advancement is academic evidence only:
 *  - LEVEL advance: mastery + a passing recent assessment + prerequisite
 *    mastery (projects contribute evidence but never auto-advance).
 *  - STAGE advance: strictly more demanding (mastery, yearly pass, monthly
 *    and weekly passes, project evidence, prerequisites).
 *  - XP NEVER drives advancement: a learner with 50,000 XP and no academic
 *    evidence gets an explicit "not yet" reason naming XP as non-evidence.
 *
 * Every decision returns a reasons[] array so learner and teacher see
 * exactly why (and why not).
 */

export interface ProgressionInput {
  domainId: string;
  stageNumber: number;
  levelNumber: number;
  levelsPerStage: number;
  /** Current placement mastery (0..100). */
  masteryPct: number;
  /** Latest assessment score for this cycle (0..100). */
  assessmentPct: number;
  /** Assessment cycle that produced assessmentPct. */
  cycleType: 'weekly' | 'monthly' | 'yearly';
  /** Completed passes per cycle over the last 30 days. */
  weeklyPasses: number;
  monthlyPasses: number;
  yearlyPassed: boolean;
  yearlyScore: number | null;
  /** Project evaluation evidence (from evaluated scores). */
  projectEvidence: ProjectEvidence;
  /** Whether all prerequisite skills are at or above mastery_min. */
  prerequisitesMastered: boolean;
  /** XP totals are tracked and reported but never drive advancement. */
  xpTotal: number;
  /** True when this was a stage-cap level (level == levelsPerStage). */
  atStageCap: boolean;
}

export type DecisionType = 'level_up' | 'stage_up' | 'none';

export interface ProgressionDecision {
  decision: DecisionType;
  fromStage: number;
  fromLevel: number;
  toStage: number;
  toLevel: number;
  passed: boolean;
  reasons: string[];
  evidence: {
    masteryPct: number;
    assessmentPct: number;
    weeklyPasses: number;
    monthlyPasses: number;
    yearlyScore: number | null;
    projectEvidence: ProjectEvidence;
    prerequisitesMastered: boolean;
    xpTotal: number;
  };
}

function baseEvidence(input: ProgressionInput): ProgressionDecision['evidence'] {
  return {
    masteryPct: input.masteryPct,
    assessmentPct: input.assessmentPct,
    weeklyPasses: input.weeklyPasses,
    monthlyPasses: input.monthlyPasses,
    yearlyScore: input.yearlyScore,
    projectEvidence: input.projectEvidence,
    prerequisitesMastered: input.prerequisitesMastered,
    xpTotal: input.xpTotal,
  };
}
export function buildProgressionDecision(input: ProgressionInput): ProgressionDecision {
  const la = PROGRESSION_CONFIG.level_advance;
  const sa = PROGRESSION_CONFIG.stage_advance;
  const evidence = baseEvidence(input);
  const reasons: string[] = [];
  const atStageCap = input.atStageCap;

  const levelEligible =
    input.masteryPct >= la.mastery_min &&
    input.assessmentPct >= la.pass_mark &&
    input.weeklyPasses >= la.weekly_assessment_passes &&
    input.monthlyPasses >= la.monthly_assessment_passes &&
    input.prerequisitesMastered;

  const yearEligible = input.yearlyPassed || sa.yearly_assessment_passes === 0;
  const stageEligible =
    input.masteryPct >= sa.mastery_min &&
    input.assessmentPct >= sa.pass_mark &&
    input.weeklyPasses >= sa.weekly_assessment_passes &&
    input.monthlyPasses >= sa.monthly_assessment_passes &&
    yearEligible &&
    (input.yearlyScore == null || input.yearlyScore >= sa.yearly_score_min) &&
    PROJECT_EVIDENCE_RANK[input.projectEvidence] >= PROJECT_EVIDENCE_RANK[sa.project_evidence_min] &&
    input.prerequisitesMastered;

  if (!levelEligible) {
    if (input.masteryPct < la.mastery_min) {
      reasons.push(`Mastery ${input.masteryPct}% is below the ${la.mastery_min}% level threshold`);
    }
    if (input.assessmentPct < la.pass_mark) {
      reasons.push(
        `Latest ${input.cycleType} assessment scored ${input.assessmentPct}% — needs ${la.pass_mark}% to pass`
      );
    }
    if (input.weeklyPasses < la.weekly_assessment_passes) {
      reasons.push(`Weekly assessment passes: ${input.weeklyPasses}/${la.weekly_assessment_passes}`);
    }
    if (input.monthlyPasses < la.monthly_assessment_passes) {
      reasons.push(`Monthly assessment passes: ${input.monthlyPasses}/${la.monthly_assessment_passes}`);
    }
    if (input.prerequisitesMastered === false) {
      reasons.push('Prerequisite skills are not yet mastered');
    }
  }

  if (input.xpTotal >= 5000 && !levelEligible) {
    reasons.push(
      `XP total ${input.xpTotal} is tracked as engagement, not academic evidence — level advancement needs mastery and assessment evidence`
    );
  }

  if (!levelEligible) {
    return {
      decision: 'none',
      fromStage: input.stageNumber,
      fromLevel: input.levelNumber,
      toStage: input.stageNumber,
      toLevel: input.levelNumber,
      passed: false,
      reasons,
      evidence,
    };
  }

  // Level advance is possible — at the stage cap the bar is the stricter
  // stage requirement; otherwise advance within the stage.
  if (atStageCap && stageEligible) {
    return {
      decision: 'stage_up',
      fromStage: input.stageNumber,
      fromLevel: input.levelNumber,
      toStage: input.stageNumber + 1,
      toLevel: 1,
      passed: true,
      reasons: [
        `Stage advancement requires stricter evidence: mastery ${input.masteryPct}% (min ${sa.mastery_min}%), ` +
          `${input.weeklyPasses} weekly passes (min ${sa.weekly_assessment_passes}), ` +
          `${input.monthlyPasses} monthly passes (min ${sa.monthly_assessment_passes}), ` +
          `yearly ${input.yearlyScore == null ? 'passing' : `${input.yearlyScore}%`} (min ${sa.yearly_score_min}%), ` +
          `project evidence '${input.projectEvidence}' (min '${sa.project_evidence_min}')`,
        'All stage prerequisites are mastered',
      ],
      evidence,
    };
  }

  if (atStageCap) {
    if (input.masteryPct < sa.mastery_min) {
      reasons.push(`Stage advancement needs mastery ${sa.mastery_min}% (currently ${input.masteryPct}%)`);
    }
    if (input.weeklyPasses < sa.weekly_assessment_passes) {
      reasons.push(`Stage advancement needs ${sa.weekly_assessment_passes} weekly passes (currently ${input.weeklyPasses})`);
    }
    if (input.monthlyPasses < sa.monthly_assessment_passes) {
      reasons.push(`Stage advancement needs ${sa.monthly_assessment_passes} monthly passes (currently ${input.monthlyPasses})`);
    }
    if (!yearEligible) {
      reasons.push('Stage advancement needs a passing yearly assessment');
    } else if (input.yearlyScore != null && input.yearlyScore < sa.yearly_score_min) {
      reasons.push(`Yearly score ${input.yearlyScore}% is below the strict ${sa.yearly_score_min}% stage bar`);
    }
    if (PROJECT_EVIDENCE_RANK[input.projectEvidence] < PROJECT_EVIDENCE_RANK[sa.project_evidence_min]) {
      reasons.push(`Stage advancement needs '${sa.project_evidence_min}' project evidence (currently '${input.projectEvidence}')`);
    }
    return {
      decision: 'none',
      fromStage: input.stageNumber,
      fromLevel: input.levelNumber,
      toStage: input.stageNumber,
      toLevel: input.levelNumber,
      passed: false,
      reasons,
      evidence,
    };
  }

  return {
    decision: 'level_up',
    fromStage: input.stageNumber,
    fromLevel: input.levelNumber,
    toStage: input.stageNumber,
    toLevel: Math.min(input.levelNumber + 1, input.levelsPerStage),
    passed: true,
    reasons: [
      `Mastery ${input.masteryPct}% ≥ ${la.mastery_min}%`,
      `Latest ${input.cycleType} assessment passed (${input.assessmentPct}%)`,
      'Prerequisite skills mastered',
    ],
    evidence,
  };
}

/** Next milestone explanation for the dashboard (deterministic). */
export function nextMilestone(input: ProgressionInput): string {
  const d = buildProgressionDecision(input);
  if (d.decision !== 'none') return d.reasons[0];
  const la = PROGRESSION_CONFIG.level_advance;
  const gaps: string[] = [];
  if (input.masteryPct < la.mastery_min) {
    gaps.push(`${la.mastery_min - input.masteryPct}% more mastery (${la.mastery_min}%)`);
  }
  if (input.weeklyPasses < la.weekly_assessment_passes) {
    gaps.push(`${la.weekly_assessment_passes - input.weeklyPasses} more passing weekly assessments`);
  }
  if (!input.prerequisitesMastered) {
    gaps.push('mastering prerequisite skills');
  }
  if (gaps.length === 0) {
    return 'Pass your next weekly assessment to advance to the next level';
  }
  return `Next milestone: ${gaps.join(', ')}`;
}