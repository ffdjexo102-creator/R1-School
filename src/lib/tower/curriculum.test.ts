import { describe, expect, it } from 'vitest';
import {
  escalationFor,
  getFloorPlan,
  questionFingerprint,
} from './curriculum';
import { isTowerExerciseShape } from './grading';
import { buildTowerExercisePrompt } from './prompts';

const ALL_TOWERS = [
  'mathematics',
  'physics',
  'svt',
  'st',
  'cybersecurity',
  'coding',
  'medicine',
] as const;

describe('curriculum — faculty mapping', () => {
  it('every seeded Faculty Tower maps onto an R1 syllabus ladder', () => {
    for (const tower of ALL_TOWERS) {
      const plan = getFloorPlan(tower, 1, 0);
      expect(plan, tower).not.toBeNull();
      expect(plan!.topic.length).toBeGreaterThan(0);
      expect(plan!.learningObjective.length).toBeGreaterThan(0);
      expect(plan!.questionType.length).toBeGreaterThan(0);
    }
  });

  it('unknown towers have no plan (LLM free choice fallback)', () => {
    expect(getFloorPlan('nonexistent', 1, 0)).toBeNull();
  });

  it('faculties differ in identity — not just name swaps', () => {
    const math = getFloorPlan('mathematics', 1, 0)!;
    const physics = getFloorPlan('physics', 1, 0)!;
    const coding = getFloorPlan('coding', 1, 0)!;
    expect(math.topic).not.toBe(physics.topic);
    expect(math.questionType).not.toBe(coding.questionType);
    expect(math.skillCode).toMatch(/^math-/);
    expect(physics.skillCode).toMatch(/^phy-/);
    expect(coding.skillCode).toMatch(/^cs-|^(dsc|csc|sec)/);
  });
});

describe('curriculum — floor progression', () => {
  it('floor 1 anchors on the FIRST syllabus skill (foundations first)', () => {
    const p1 = getFloorPlan('mathematics', 1, 0)!;
    expect(p1.skillCode).toBe('math-arithmetic-basics');
    expect(p1.pass).toBe(0);
    expect(p1.synthesis).toBe(false);
  });

  it('floors walk the ladder in strict order', () => {
    const f1 = getFloorPlan('mathematics', 1, 0)!;
    const f2 = getFloorPlan('mathematics', 2, 0)!;
    const f3 = getFloorPlan('mathematics', 3, 0)!;
    expect(f2.skillCode).not.toBe(f1.skillCode);
    expect(f3.skillCode).not.toBe(f2.skillCode);
    expect(f3.skillCode).not.toBe(f1.skillCode);
  });

  it('repeat passes escalate cognitive demand', () => {
    const nSkills = 12; // mathematics seeds 12 skills
    const firstPass = getFloorPlan('mathematics', 1, 0)!;
    const secondPassFirst = getFloorPlan('mathematics', nSkills + 1, 0)!;
    expect(secondPassFirst.skillCode).toBe(firstPass.skillCode); // same topic…
    expect(escalationFor(secondPassFirst)).not.toBe(''); // …harder demand
    expect(secondPassFirst.pass).toBeGreaterThan(firstPass.pass);
  });

  it('plans are deterministic for identical (tower, floor, index)', () => {
    const a = getFloorPlan('physics', 14, 2);
    const b = getFloorPlan('physics', 14, 2);
    expect(a).toEqual(b);
  });

  it('question type varies across a floor (controlled variety)', () => {
    const types = [0, 1, 2, 3, 4].map((i) => getFloorPlan('mathematics', 7, i)!.questionType);
    expect(new Set(types).size).toBeGreaterThan(1);
  });

  it('REGRESSION: consecutive exercise indexes on one floor rotate the type', () => {
    // Guards the wiring of server-derived exercise_index into getFloorPlan —
    // without it every exercise on a floor shares one question type.
    const t1 = getFloorPlan('mathematics', 7, 1)!.questionType;
    const t2 = getFloorPlan('mathematics', 7, 2)!.questionType;
    expect(t1).not.toBe(t2);
  });
});

describe('curriculum — IMPOSSIBLE synthesis', () => {
  it('floor 1000 synthesises MULTIPLE distinct syllabus areas', () => {
    const plan = getFloorPlan('mathematics', 1000, 0)!;
    expect(plan.synthesis).toBe(true);
    const topics = plan.topic.split(' + ');
    expect(topics.length).toBeGreaterThanOrEqual(3);
    expect(new Set(plan.skillCode.split('+')).size).toBeGreaterThanOrEqual(3);
    expect(plan.learningObjective.toLowerCase()).toContain('synthesise');
  });
});

describe('anti-repetition fingerprints', () => {
  it('normalization is stable and insensitive to formatting noise', () => {
    const a = questionFingerprint('Solve:  x = 4?');
    const b = questionFingerprint('solve X = 4');
    expect(a).toBe(b);
  });

  it('different questions produce different fingerprints', () => {
    expect(questionFingerprint('What is 2+2?')).not.toBe(
      questionFingerprint('What is 2+3?'),
    );
  });
});

describe('validator — distractor quality & structure', () => {
  const base = {
    prompt: { title: 'T', question: 'Q?', options: ['4', '-4', '2', '8'] },
    answer_key: { type: 'choice', value: 'option_0' },
    hints: ['hint'],
  };

  it('accepts a well-formed choice exercise with plausible distractors', () => {
    expect(isTowerExerciseShape(base)).toBe(true);
  });

  it('rejects duplicate options', () => {
    expect(
      isTowerExerciseShape({
        ...base,
        prompt: { ...base.prompt, options: ['4', '4', '2', '8'] },
      }),
    ).toBe(false);
  });

  it('rejects equivalent options that differ only by punctuation/case', () => {
    expect(
      isTowerExerciseShape({
        ...base,
        prompt: { ...base.prompt, options: ['x = 4.', 'X = 4', '2', '8'] },
      }),
    ).toBe(false);
  });

  it('rejects empty options and out-of-range answer index', () => {
    expect(
      isTowerExerciseShape({
        ...base,
        prompt: { ...base.prompt, options: ['4', '', '2', '8'] },
      }),
    ).toBe(false);
    expect(
      isTowerExerciseShape({ ...base, answer_key: { type: 'choice', value: 'option_9' } }),
    ).toBe(false);
  });

  it('rejects non-numeric numeric answers (expressions/units)', () => {
    expect(
      isTowerExerciseShape({ ...base, answer_key: { type: 'numeric', value: '12 m/s' } }),
    ).toBe(false);
    expect(
      isTowerExerciseShape({ ...base, answer_key: { type: 'numeric', value: '3*4' } }),
    ).toBe(false);
    expect(
      isTowerExerciseShape({ ...base, answer_key: { type: 'numeric', value: '-12.5' } }),
    ).toBe(true);
  });

  it('rejects malformed hints (non-strings, empty, oversized, too many)', () => {
    expect(isTowerExerciseShape({ ...base, hints: [{ evil: true }] })).toBe(false);
    expect(isTowerExerciseShape({ ...base, hints: ['   '] })).toBe(false);
    expect(isTowerExerciseShape({ ...base, hints: ['x'.repeat(301)] })).toBe(false);
    expect(isTowerExerciseShape({ ...base, hints: ['1', '2', '3', '4', '5'] })).toBe(false);
    expect(isTowerExerciseShape({ ...base, hints: [] })).toBe(true);
  });

  it('rejects oversized question fields and malformed shapes without crashing', () => {
    expect(() =>
      isTowerExerciseShape({
        ...base,
        prompt: { ...base.prompt, question: 'x'.repeat(2001) },
      }),
    ).not.toThrow();
    expect(
      isTowerExerciseShape({
        ...base,
        prompt: { ...base.prompt, question: 'x'.repeat(2001) },
      }),
    ).toBe(false);
    expect(isTowerExerciseShape(null)).toBe(false);
    expect(isTowerExerciseShape('string')).toBe(false);
    expect(isTowerExerciseShape({ prompt: { question: 42 }, answer_key: base.answer_key })).toBe(false);
  });
});

describe('prompt builder — intelligence blocks', () => {
  const ctx = {
    facultyName: 'Mathematics',
    facultyDescription: 'The Tower of pure reasoning.',
    floor: 14,
    difficulty: 'MEDIUM',
    difficultyLabel: 'Intermediate',
    floorPlan: {
      topic: 'Solving Equations',
      learningObjective: 'Solving linear equations in one variable.',
      questionType: 'equation-solving',
      synthesis: false,
      escalation: '',
    },
    recentQuestions: [{ q: 'Solve 2x + 3 = 9. What is x?', t: 'Linear warm-up', k: 'numeric' }],
    recentMisses: [{ q: 'Solve 5 - x = 2.', t: 'Sign trap' }],
  };

  it('embeds the mandatory topic, objective and question type', () => {
    const { systemPrompt } = buildTowerExercisePrompt(ctx);
    expect(systemPrompt).toContain('TOPIC (mandatory): Solving Equations');
    expect(systemPrompt).toContain('QUESTION TYPE (mandatory): equation-solving');
    expect(systemPrompt).toContain('LEARNING OBJECTIVE');
  });

  it('steers away from recent papers and toward missed objectives', () => {
    const { userPrompt } = buildTowerExercisePrompt(ctx);
    expect(userPrompt).toContain('ALREADY ASKED recently');
    expect(userPrompt).toContain('Solve 2x + 3 = 9');
    expect(userPrompt).toContain('WEAK AREA');
    expect(userPrompt).toContain('Solve 5 - x = 2.');
  });

  it('enforces distractor-quality rules and compactness budget', () => {
    const { systemPrompt } = buildTowerExercisePrompt(ctx);
    expect(systemPrompt).toContain('plausible result of a real common mistake');
    // Perf contract: the whole system prompt stays lean (< 2.6k chars).
    expect(systemPrompt.length).toBeLessThan(2600);
  });

  it('IMPOSSIBLE floors demand synthesis of several areas', () => {
    const { systemPrompt } = buildTowerExercisePrompt({
      ...ctx,
      floor: 1000,
      difficulty: 'IMPOSSIBLE',
      floorPlan: {
        topic: 'A + B + C',
        learningObjective: 'Synthesise a, b and c in one coherent line of reasoning.',
        questionType: 'reasoning',
        synthesis: true,
        escalation: '',
      },
    });
    expect(systemPrompt).toContain('synthesis-level');
    expect(systemPrompt).toContain('SEVERAL syllabus areas');
  });
});
