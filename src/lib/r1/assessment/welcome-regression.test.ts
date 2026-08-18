import { describe, expect, it } from 'vitest';
import { SEED_DOMAINS } from '../seed/index.ts';
import { selectDiagnosticForm, isCompleteDiagnosticForm, WELCOME_DEFAULT_STAGE_CEILING } from './form';
import { shouldReplayCompletedAttempt, isAttemptNotActiveErrorCode } from './submit-policy';
import { isWelcomeExperiencePath, shouldRedirectCompletedAwayFromWelcome } from '../guard';
import type { R1Question } from '../types';

/**
 * Welcome Experience regression suite (mission: repeat-onboarding, "Failed to
 * store responses", incorrect difficulty, bounded adaptive ladder).
 *
 * These tests pin the fixed behaviour with REAL seed data (all 40 domains),
 * so a future change to the bank or the selection logic cannot silently
 * regress the Welcome Experience.
 */

function buildBank(
  domain: (typeof SEED_DOMAINS)[number]
): R1Question[] {
  const skillByCode = new Map(domain.skills.map((s) => [s.code, s]));
  return domain.questions.map((q, i) => {
    const skill = skillByCode.get(q.skill_code)!;
    return {
      id: `${domain.slug}/${i}`,
      domain_id: domain.slug,
      stage_number: skill.stage_number,
      level_number: skill.level_number,
      skill_code: q.skill_code,
      difficulty: q.difficulty,
      question_type: q.question_type,
      prompt: q.prompt,
      options: q.options,
      correct_answer: q.correct,
      explanation: q.explanation,
      grading_mode: q.question_type === 'free_text' ? 'human_review' : 'auto',
      cognitive_target: null,
      scoring_metadata: { time_limit_seconds: q.time_limit_seconds, dimensions: q.dims },
    } as R1Question;
  });
}

describe('Welcome Experience form — real seed data (all 40 domains)', () => {
  it.each(SEED_DOMAINS.map((d) => [d.slug, d] as const))(
    '%s: welcome form is complete, bounded, auto-gradable and deterministic',
    (_slug, domain) => {
      const bank = buildBank(domain);
      const form = selectDiagnosticForm(bank);

      // Exactly five questions.
      expect(form).toHaveLength(5);

      // Never an IMPOSSIBLE (difficulty-5) item — the ladder caps at HARD.
      for (const q of form) {
        expect(q.difficulty, `${domain.slug}: welcome form must never contain difficulty 5`).toBeLessThanOrEqual(4);
        expect(q.difficulty, `${domain.slug}: welcome form difficulty must be >= 1`).toBeGreaterThanOrEqual(1);
      }

      // Never a free-text / human-review capstone in the Welcome Experience.
      for (const q of form) {
        expect(q.question_type, `${domain.slug}: welcome form must be auto-gradable`).toBe('multiple_choice');
        expect(q.grading_mode, `${domain.slug}: welcome form must be auto-graded`).toBe('auto');
      }

      // No duplicate questions; complete per the Welcome contract.
      expect(new Set(form.map((q) => q.id)).size).toBe(5);
      expect(isCompleteDiagnosticForm(form)).toBe(true);

      // Deterministic: identical bank + options → identical form.
      expect(selectDiagnosticForm(bank)).toEqual(form);

      // Default window: every item sits at stage <= default ceiling.
      for (const q of form) {
        expect(q.stage_number, `${domain.slug}: default window must stay within stages 1..${WELCOME_DEFAULT_STAGE_CEILING}`).toBeLessThanOrEqual(WELCOME_DEFAULT_STAGE_CEILING);
      }
    }
  );

  it('the research-level astronomy capstone ("argument chain") is never selected for the Welcome Experience', () => {
    const astronomy = SEED_DOMAINS.find((d) => d.slug === 'astronomy-and-space-science')!;
    const form = selectDiagnosticForm(buildBank(astronomy));
    for (const q of form) {
      expect(q.prompt).not.toMatch(/argument chain/i);
      expect(q.difficulty).toBeLessThanOrEqual(4);
    }
  });

  it.each([0, -1, 7, 99])('declared stage %d is clamped to the valid 1..6 window', (stage) => {
    const bank = buildBank(SEED_DOMAINS[0]);
    const form = selectDiagnosticForm(bank, { declaredStage: stage });
    for (const q of form) {
      expect(q.stage_number).toBeLessThanOrEqual(6);
      expect(q.stage_number).toBeGreaterThanOrEqual(1);
    }
  });

  it('an out-of-window bank yields an empty form — never a fake out-of-window diagnostic', () => {
    const bank = buildBank(SEED_DOMAINS[0]).map((q) => ({
      ...q,
      stage_number: q.stage_number + 10,
    }));
    expect(selectDiagnosticForm(bank)).toHaveLength(0);
  });

  it('difficulty-5-only banks produce no form at all', () => {
    const bank = buildBank(SEED_DOMAINS[0]).filter((q) => q.difficulty === 5);
    expect(bank.length).toBeGreaterThan(0);
    expect(selectDiagnosticForm(bank)).toHaveLength(0);
  });

  it('the declared stage widens the window deterministically (stage-4 content becomes eligible)', () => {
    const bank = buildBank(SEED_DOMAINS[0]);
    const defaultForm = selectDiagnosticForm(bank);
    for (const q of defaultForm) {
      expect(q.stage_number).toBeLessThanOrEqual(WELCOME_DEFAULT_STAGE_CEILING);
    }
    const widened = selectDiagnosticForm(bank, { declaredStage: 4 });
    expect(widened).toHaveLength(5);
    expect(selectDiagnosticForm(bank, { declaredStage: 4 })).toEqual(widened);
  });
});

describe('duplicate-submission policy (spec §12.6)', () => {
  it('replays the completion success when the refused RPC meets a completed attempt', () => {
    expect(shouldReplayCompletedAttempt('42501', 'completed')).toBe(true);
    expect(shouldReplayCompletedAttempt('55000', 'completed')).toBe(true);
  });

  it('never replays for genuine errors or attempts that are still in progress', () => {
    expect(shouldReplayCompletedAttempt('42501', 'in_progress')).toBe(false);
    expect(shouldReplayCompletedAttempt('55000', undefined)).toBe(false);
    expect(shouldReplayCompletedAttempt('PGRST202', 'completed')).toBe(false);
    expect(shouldReplayCompletedAttempt('23505', 'completed')).toBe(false);
    expect(shouldReplayCompletedAttempt(undefined, 'completed')).toBe(false);
    expect(shouldReplayCompletedAttempt(null, null)).toBe(false);
  });

  it('treats both 42501 and 55000 as "attempt not active" codes', () => {
    expect(isAttemptNotActiveErrorCode('42501')).toBe(true);
    expect(isAttemptNotActiveErrorCode('55000')).toBe(true);
    expect(isAttemptNotActiveErrorCode('23505')).toBe(false);
    expect(isAttemptNotActiveErrorCode(undefined)).toBe(false);
  });
});

describe('completed-user reverse gate (repeat-onboarding)', () => {
  it('redirects a completed user away from the Welcome Experience page', () => {
    expect(shouldRedirectCompletedAwayFromWelcome('/welcome', true)).toBe(true);
    expect(shouldRedirectCompletedAwayFromWelcome('/welcome/', true)).toBe(true);
  });

  it('never redirects elsewhere, unauthenticated, or on unknown state', () => {
    expect(shouldRedirectCompletedAwayFromWelcome('/dashboard', true)).toBe(false);
    expect(shouldRedirectCompletedAwayFromWelcome('/welcome', false)).toBe(false);
    expect(shouldRedirectCompletedAwayFromWelcome('/welcome', null)).toBe(false);
    expect(shouldRedirectCompletedAwayFromWelcome('/welcome', undefined as unknown as boolean | null)).toBe(false);
  });

  it('isWelcomeExperiencePath matches exactly the welcome page and its children', () => {
    expect(isWelcomeExperiencePath('/welcome')).toBe(true);
    expect(isWelcomeExperiencePath('/welcome/anything')).toBe(true);
    expect(isWelcomeExperiencePath('/welcome-extra')).toBe(false);
    expect(isWelcomeExperiencePath('/dashboard')).toBe(false);
    expect(isWelcomeExperiencePath('/')).toBe(false);
  });
});