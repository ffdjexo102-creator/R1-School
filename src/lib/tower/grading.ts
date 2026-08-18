// ─── Infinite Tower — grading + exercise contract mirrors ───────────────────
// The authoritative grader is tower_submit_answer (SECURITY DEFINER RPC in
// migration 20260816000002). These mirrors are used by the generation route
// to shape the AI's answer_key deterministically and by the regression tests.

export type AnswerKeyType = 'choice' | 'numeric' | 'text';

export interface TowerAnswerKey {
  type: AnswerKeyType;
  /** Expected value: option id for choice, number string for numeric, text for text. */
  value: string;
}

export interface TowerExercisePrompt {
  /** Optional display title (also the Impossible archive title on 1000+). */
  title?: string;
  question: string;
  /** For choice questions: ordered option labels; the key holds the option id. */
  options?: string[];
}

export interface GeneratedTowerExercise {
  prompt: TowerExercisePrompt;
  answer_key: TowerAnswerKey;
  hints: string[];
}

/** Mirrors the SQL numeric tolerance: |a−e| ≤ max(1e-9, |e|·0.01). */
export function numericAnswersEqual(given: string, expected: string): boolean {
  const g = Number(given);
  const e = Number(expected);
  if (!Number.isFinite(g) || !Number.isFinite(e)) return false;
  return Math.abs(g - e) <= Math.max(1e-9, Math.abs(e) * 0.01);
}

/** Mirrors the SQL choice/text comparison. */
export function answerMatches(given: string, key: TowerAnswerKey): boolean {
  if (key.type === 'choice') return given === key.value;
  if (key.type === 'numeric') return numericAnswersEqual(given, key.value);
  return given.trim().toLowerCase() === key.value.trim().toLowerCase();
}

/** Builds the choice key (option id) from an option index — 0-based. */
export function choiceKeyId(index: number): string {
  return `option_${index}`;
}

/** Server-side validation of the AI's exercise JSON (used by the route). */
export function isTowerExerciseShape(v: unknown): v is GeneratedTowerExercise {
  if (!v || typeof v !== 'object') return false;
  const ex = v as Record<string, unknown>;
  const prompt = ex.prompt as Record<string, unknown> | undefined;
  if (!prompt || typeof prompt.question !== 'string' || !prompt.question.trim()) return false;
  const key = ex.answer_key as Record<string, unknown> | undefined;
  if (!key || typeof key.value !== 'string') return false;
  if (key.type !== 'choice' && key.type !== 'numeric' && key.type !== 'text') return false;
  if (key.type === 'choice') {
    if (!Array.isArray(prompt.options) || prompt.options.length < 2) return false;
    const idx = Number(key.value.replace('option_', ''));
    if (!Number.isInteger(idx) || idx < 0 || idx >= prompt.options.length) return false;
  }
  if (key.type === 'numeric') {
    const n = Number(key.value);
    if (!Number.isFinite(n)) return false;
  }
  if (ex.hints !== undefined && !Array.isArray(ex.hints)) return false;
  if (prompt.title !== undefined && typeof prompt.title !== 'string') return false;
  return true;
}