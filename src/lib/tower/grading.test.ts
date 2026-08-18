import { describe, expect, it } from 'vitest';
import {
  answerMatches,
  choiceKeyId,
  isTowerExerciseShape,
  numericAnswersEqual,
  type TowerAnswerKey,
} from '@/lib/tower/grading';
import { builtinStarterExercise } from '@/lib/tower/fallback';

describe('answer grading mirrors', () => {
  it('choice answers compare exactly by option id', () => {
    const key: TowerAnswerKey = { type: 'choice', value: 'option_2' };
    expect(answerMatches('option_2', key)).toBe(true);
    expect(answerMatches('option_1', key)).toBe(false);
  });

  it('numeric answers tolerate ±1% (SQL tolerance mirror)', () => {
    expect(numericAnswersEqual('10', '10')).toBe(true);
    expect(numericAnswersEqual('10.05', '10')).toBe(true); // 0.5% of 10
    expect(numericAnswersEqual('10.11', '10')).toBe(false); // 1.1%
    expect(numericAnswersEqual('0.000000001', '0')).toBe(true); // ≤ 1e-9
    expect(numericAnswersEqual('abc', '10')).toBe(false);
    expect(numericAnswersEqual('10', 'abc')).toBe(false);
  });

  it('text answers compare case-insensitively after trimming', () => {
    const key: TowerAnswerKey = { type: 'text', value: 'Mitochondria' };
    expect(answerMatches('  mitochondria ', key)).toBe(true);
    expect(answerMatches('mitochondria.', key)).toBe(false);
  });

  it('choiceKeyId maps a 0-based index', () => {
    expect(choiceKeyId(0)).toBe('option_0');
    expect(choiceKeyId(3)).toBe('option_3');
  });
});

describe('isTowerExerciseShape (route-side validation)', () => {
  const valid = {
    prompt: {
      title: 'Limit',
      question: 'Compute the limit.',
      options: ['0', '1', '2', '3'],
    },
    answer_key: { type: 'choice', value: 'option_1' },
    hints: ['Try the squeeze theorem.'],
  };

  it('accepts a well-formed choice exercise', () => {
    expect(isTowerExerciseShape(valid)).toBe(true);
  });

  it('accepts numeric and text exercises', () => {
    expect(isTowerExerciseShape({ ...valid, prompt: { question: 'Solve 2x=4.' }, answer_key: { type: 'numeric', value: '2' }, hints: [] })).toBe(true);
    expect(isTowerExerciseShape({ ...valid, prompt: { question: 'What organelle?', options: undefined }, answer_key: { type: 'text', value: 'nucleus' }, hints: [] })).toBe(true);
  });

  it('rejects missing question / empty question', () => {
    expect(isTowerExerciseShape({ ...valid, prompt: { ...valid.prompt, question: '' } })).toBe(false);
    expect(isTowerExerciseShape({ ...valid, prompt: { options: ['a', 'b'] } })).toBe(false);
  });

  it('rejects choice answers whose option id is out of range', () => {
    expect(isTowerExerciseShape({ ...valid, answer_key: { type: 'choice', value: 'option_9' } })).toBe(false);
    expect(isTowerExerciseShape({ ...valid, answer_key: { type: 'choice', value: 'banana' } })).toBe(false);
  });

  it('rejects choice exercises with fewer than 2 options', () => {
    expect(isTowerExerciseShape({ ...valid, prompt: { ...valid.prompt, options: ['only'] } })).toBe(false);
  });

  it('rejects non-numeric numeric keys and unknown types', () => {
    expect(isTowerExerciseShape({ ...valid, answer_key: { type: 'numeric', value: 'x' } })).toBe(false);
    expect(isTowerExerciseShape({ ...valid, answer_key: { type: 'essay', value: 'a' } })).toBe(false);
  });
});

describe('builtin starter fallback', () => {
  it('serves only GUIDED floors 1–4 and is deterministic per serial', () => {
    expect(builtinStarterExercise('mathematics', 5, 1)).toBeNull();
    expect(builtinStarterExercise('mathematics', 0, 1)).toBeNull();
    const a = builtinStarterExercise('physics', 2, 1)!;
    const b = builtinStarterExercise('physics', 2, 1)!;
    expect(a.prompt.question).toBe(b.prompt.question);
    expect(a.answer_key.type).toBe('choice');
  });

  it('injects the faculty flavor on floor 1', () => {
    const ex = builtinStarterExercise('medicine', 1, 1)!;
    expect(ex.prompt.question).toContain('fever above 38 °C');
  });
});