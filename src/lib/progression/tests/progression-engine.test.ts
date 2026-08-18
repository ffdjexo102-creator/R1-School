import { describe, expect, it } from 'vitest';
import { buildProgressionDecision, nextMilestone, type ProgressionInput } from '../engine';
import { PROGRESSION_CONFIG } from '../config';
import { evaluationXp, projectEvidenceFromScores, xpForAction, isXpSourceType } from '../xp';

function baseInput(overrides: Partial<ProgressionInput> = {}): ProgressionInput {
  return {
    domainId: 'dom-1',
    stageNumber: 2,
    levelNumber: 2,
    levelsPerStage: 4,
    masteryPct: 87,
    assessmentPct: 92,
    cycleType: 'weekly',
    weeklyPasses: 4,
    monthlyPasses: 2,
    yearlyPassed: true,
    yearlyScore: 82,
    projectEvidence: 'strong',
    prerequisitesMastered: true,
    xpTotal: 1200,
    atStageCap: false,
    ...overrides,
  };
}

describe('buildProgressionDecision — level advancement', () => {
  it('advances a level when academic evidence is satisfied', () => {
    const d = buildProgressionDecision(baseInput());
    expect(d.decision).toBe('level_up');
    expect(d.toStage).toBe(2);
    expect(d.toLevel).toBe(3);
    expect(d.passed).toBe(true);
    expect(d.reasons.some((r) => r.includes('Mastery 87%'))).toBe(true);
  });

  it('does NOT advance when mastery is too low', () => {
    const d = buildProgressionDecision(baseInput({ masteryPct: 55 }));
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('below the 70%'))).toBe(true);
  });

  it('does NOT advance when the latest assessment failed', () => {
    const d = buildProgressionDecision(baseInput({ assessmentPct: 40 }));
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('needs 70%'))).toBe(true);
  });

  it('does NOT advance without weekly assessment passes', () => {
    const d = buildProgressionDecision(baseInput({ weeklyPasses: 0, assessmentPct: 85 }));
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('Weekly assessment passes: 0/1'))).toBe(true);
  });

  it('does NOT advance when prerequisites are unmastered', () => {
    const d = buildProgressionDecision(baseInput({ prerequisitesMastered: false }));
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('Prerequisite'))).toBe(true);
  });

  it('XP alone NEVER drives advancement, even at absurd totals', () => {
    const weak = baseInput({ masteryPct: 40, assessmentPct: 30, weeklyPasses: 0, xpTotal: 50000 });
    const d = buildProgressionDecision(weak);
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('XP total 50000'))).toBe(true);
    expect(d.reasons.some((r) => r.includes('not academic evidence'))).toBe(true);
  });

  it('a huge XP total does not block a legitimate level-up (XP is informational)', () => {
    const d = buildProgressionDecision(baseInput({ xpTotal: 50000 }));
    expect(d.decision).toBe('level_up');
    expect(d.reasons.some((r) => r.includes('XP total'))).toBe(false);
  });
});

describe('buildProgressionDecision — stage advancement (stricter)', () => {
  it('stage-up only at the stage cap level with full evidence', () => {
    const d = buildProgressionDecision(baseInput({ levelNumber: 4, atStageCap: true }));
    expect(d.decision).toBe('stage_up');
    expect(d.toStage).toBe(3);
    expect(d.toLevel).toBe(1);
    expect(d.reasons[0]).toContain('Stage advancement requires stricter evidence');
  });

  it('stage conditions met but not at cap → level_up instead', () => {
    const d = buildProgressionDecision(baseInput({ atStageCap: false }));
    expect(d.decision).toBe('level_up');
    expect(d.toLevel).toBe(3);
  });

  it('fails stage-up when the yearly assessment is missing or failed', () => {
    const d = buildProgressionDecision(
      baseInput({ levelNumber: 4, atStageCap: true, yearlyPassed: false, yearlyScore: 40 })
    );
    expect(d.decision).toBe('none');
  });

  it('fails stage-up without enough monthly passes', () => {
    const d = buildProgressionDecision(
      baseInput({ levelNumber: 4, atStageCap: true, monthlyPasses: 0 })
    );
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('needs 2 monthly passes'))).toBe(true);
  });

  it('fails stage-up with only weak project evidence', () => {
    const d = buildProgressionDecision(
      baseInput({ levelNumber: 4, atStageCap: true, projectEvidence: 'none' })
    );
    expect(d.decision).toBe('none');
    expect(d.reasons.some((r) => r.includes('project evidence'))).toBe(true);
  });

  it('fails stage-up when the yearly score is below the strict minimum', () => {
    const d = buildProgressionDecision(
      baseInput({
        levelNumber: 4,
        atStageCap: true,
        yearlyPassed: true,
        yearlyScore: 60,
        assessmentPct: 80,
      })
    );
    expect(d.decision).toBe('none');
  });

  it('does not advance beyond the last stage', () => {
    const d = buildProgressionDecision(baseInput({ stageNumber: 4, levelNumber: 4, atStageCap: true }));
    expect(d.decision).toBe('stage_up');
    expect(d.toStage).toBe(5);
  });
});

describe('nextMilestone', () => {
  it('names the concrete gap', () => {
    const m = nextMilestone(baseInput({ masteryPct: 55, assessmentPct: 90, weeklyPasses: 1 }));
    expect(m).toContain('15% more mastery');
  });

  it('points at the next assessment when everything else is met', () => {
    const m = nextMilestone(baseInput({ masteryPct: 85, assessmentPct: 50 }));
    expect(m).toContain('weekly assessment');
  });
});

describe('evaluationXp — deterministic evaluation→XP mapping (SQL mirror)', () => {
  it('maps base XP as floor(score/10)', () => {
    expect(evaluationXp(0)).toBe(0);
    expect(evaluationXp(20)).toBe(2);
    expect(evaluationXp(49)).toBe(4);
    expect(evaluationXp(100)).toBe(40);
  });
  it('applies the passing tier bonus at 50-79', () => {
    expect(evaluationXp(50)).toBe(10);
    expect(evaluationXp(79)).toBe(12);
  });
  it('applies the strong tier bonus at 80-94', () => {
    expect(evaluationXp(80)).toBe(23);
    expect(evaluationXp(94)).toBe(24);
  });
  it('applies the exceptional tier bonus at 95-100', () => {
    expect(evaluationXp(95)).toBe(39);
  });
  it('clamps out-of-range input deterministically', () => {
    expect(evaluationXp(120)).toBe(40);
    expect(evaluationXp(-5)).toBe(0);
  });
});

describe('xpForAction / whitelist', () => {
  it('exposes deterministic action rewards', () => {
    expect(xpForAction('diagnostic_completion')).toBe(30);
    expect(xpForAction('weekly_assessment')).toBe(50);
    expect(xpForAction('monthly_assessment')).toBe(120);
    expect(xpForAction('yearly_assessment')).toBe(250);
    expect(xpForAction('quiz_completion')).toBe(15);
  });
  it('whitelist rejects unknown sources', () => {
    expect(isXpSourceType('hack_xp')).toBe(false);
    expect(isXpSourceType('quiz_completion')).toBe(true);
  });
});

describe('projectEvidenceFromScores', () => {
  it('classifies from the best evaluated score', () => {
    expect(projectEvidenceFromScores([60, 90])).toBe('strong');
    expect(projectEvidenceFromScores([80])).toBe('acceptable');
    expect(projectEvidenceFromScores([96])).toBe('exceptional');
    expect(projectEvidenceFromScores([null, undefined])).toBe('none');
    expect(projectEvidenceFromScores([])).toBe('none');
    expect(projectEvidenceFromScores([40])).toBe('none');
  });
});