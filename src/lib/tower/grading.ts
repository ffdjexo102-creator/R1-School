// ─── Infinite Tower — grading + exercise contract mirrors ───────────────────
// The authoritative grader is tower_submit_answer (SECURITY DEFINER RPC in
// migration 20260816000002). These mirrors are used by the generation route
// to shape the AI's answer_key deterministically and by the regression tests.

export type AnswerKeyType = 'choice' | 'numeric' | 'text' | 'ordering' | 'matching';

export interface TowerAnswerKey {
  type: AnswerKeyType;
  /** Expected value: option id for choice, number string for numeric, text for text,
   *  JSON-stringified string[] for ordering (ids in correct order),
   *  JSON-stringified {leftId,rightId}[] for matching (sorted by leftId). */
  value: string;
}

export interface TowerExercisePrompt {
  /** Optional display title (also the Impossible archive title on 1000+). */
  title?: string;
  question: string;
  /** For choice questions: ordered option labels; the key holds the option id. */
  options?: string[];
  /** Ordering: shuffled items student must sequence. */
  ordering_items?: { id: string; text: string }[];
  /** Matching: left/right columns. */
  left_items?: { id: string; text: string }[];
  right_items?: { id: string; text: string }[];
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

/** Mirrors the SQL choice/text/ordering/matching comparison. */
export function answerMatches(given: string, key: TowerAnswerKey): boolean {
  if (key.type === 'choice') return given === key.value;
  if (key.type === 'numeric') return numericAnswersEqual(given, key.value);
  if (key.type === 'ordering') {
    try {
      const g = JSON.parse(given) as string[];
      const e = JSON.parse(key.value) as string[];
      if (!Array.isArray(g) || !Array.isArray(e) || g.length !== e.length) return false;
      for (let i = 0; i < e.length; i++) if (g[i] !== e[i]) return false;
      return true;
    } catch {
      return given.trim() === key.value.trim();
    }
  }
  if (key.type === 'matching') {
    try {
      const g = JSON.parse(given) as { leftId: string; rightId: string }[];
      const e = JSON.parse(key.value) as { leftId: string; rightId: string }[];
      if (!Array.isArray(g) || !Array.isArray(e) || g.length !== e.length) return false;
      const gm = new Map(g.map((p) => [p.leftId, p.rightId]));
      const em = new Map(e.map((p) => [p.leftId, p.rightId]));
      if (gm.size !== em.size) return false;
      for (const [k, v] of em) if (gm.get(k) !== v) return false;
      return true;
    } catch {
      return given.trim().toLowerCase() === key.value.trim().toLowerCase();
    }
  }
  return given.trim().toLowerCase() === key.value.trim().toLowerCase();
}

/** Builds the choice key (option id) from an option index — 0-based. */
export function choiceKeyId(index: number): string {
  return `option_${index}`;
}

/** Server-side validation of the AI's exercise JSON (used by the route).
 *  Structural + academic-quality checks, all deterministic:
 *  - required fields and answer-key consistency (choice index in range; ordering/matching JSON validity);
 *  - numeric answers must be finite plain numbers;
 *  - choice options must be unique after normalization (no duplicate or
 *    equivalent distractors) and bounded in count;
 *  - question/title length sanity. */
export function isTowerExerciseShape(v: unknown): v is GeneratedTowerExercise {
  if (!v || typeof v !== 'object') return false;
  const ex = v as Record<string, unknown>;
  const prompt = ex.prompt as Record<string, unknown> | undefined;
  if (!prompt || typeof prompt.question !== 'string' || !prompt.question.trim()) return false;
  if (prompt.question.length > 2000) return false;
  if (prompt.title !== undefined && (typeof prompt.title !== 'string' || prompt.title.length > 200)) return false;
  const key = ex.answer_key as Record<string, unknown> | undefined;
  if (!key || typeof key.value !== 'string') return false;
  if (key.type !== 'choice' && key.type !== 'numeric' && key.type !== 'text' && key.type !== 'ordering' && key.type !== 'matching') return false;
  if ((key.type === 'text' || key.type === 'ordering' || key.type === 'matching') && !key.value.trim()) return false;
  if (Array.isArray(ex.hints)) {
    // Hints are rendered verbatim in the UI: every entry must be plain text.
    if (ex.hints.length > 4) return false;
    for (const h of ex.hints) {
      if (typeof h !== 'string' || !h.trim() || h.length > 300) return false;
    }
  }
  if (key.type === 'numeric') {
    const n = Number(key.value);
    // Reject expressions/units: only finite plain numbers may be graded.
    if (!Number.isFinite(n)) return false;
    if (!/^-?\d+(\.\d+)?([eE][+-]?\d+)?$/.test(key.value.trim())) return false;
  }
  if (key.type === 'choice') {
    if (!Array.isArray(prompt.options)) return false;
    const options = prompt.options as unknown[];
    if (options.length < 2 || options.length > 6) return false;
    for (const o of options) {
      if (typeof o !== 'string' || !o.trim() || o.length > 300) return false;
    }
    const idx = Number(key.value.replace('option_', ''));
    if (!Number.isInteger(idx) || idx < 0 || idx >= options.length) return false;
    // Distractor quality: no duplicate/equivalent options after normalization
    // (case, whitespace, trailing punctuation — formatting tells are banned).
    const normalized = options.map((o) =>
      String(o).trim().toLowerCase().replace(/[\s.,;:!]+$/g, ''),
    );
    if (new Set(normalized).size !== normalized.length) return false;
  }
  if (key.type === 'ordering') {
    const items = prompt.ordering_items as unknown;
    if (!Array.isArray(items) || items.length < 3 || items.length > 6) return false;
    const ids = new Set<string>();
    for (const it of items as any[]) {
      if (!it || typeof it.id !== 'string' || !it.id.trim() || typeof it.text !== 'string' || !it.text.trim() || it.text.length > 500) return false;
      if (ids.has(it.id)) return false;
      ids.add(it.id);
    }
    try {
      const order = JSON.parse(key.value) as unknown;
      if (!Array.isArray(order) || order.length !== ids.size) return false;
      const orderSet = new Set(order as string[]);
      if (orderSet.size !== ids.size) return false;
      for (const id of order as string[]) if (!ids.has(id)) return false;
    } catch {
      return false;
    }
  }
  if (key.type === 'matching') {
    const left = prompt.left_items as unknown;
    const right = prompt.right_items as unknown;
    if (!Array.isArray(left) || !Array.isArray(right) || left.length < 2 || left.length > 5 || right.length !== left.length) return false;
    const lIds = new Set<string>();
    const rIds = new Set<string>();
    for (const it of left as any[]) {
      if (!it || typeof it.id !== 'string' || !it.id.trim() || typeof it.text !== 'string' || !it.text.trim() || it.text.length > 400) return false;
      if (lIds.has(it.id)) return false;
      lIds.add(it.id);
    }
    for (const it of right as any[]) {
      if (!it || typeof it.id !== 'string' || !it.id.trim() || typeof it.text !== 'string' || !it.text.trim() || it.text.length > 400) return false;
      if (rIds.has(it.id)) return false;
      rIds.add(it.id);
    }
    try {
      const pairs = JSON.parse(key.value) as unknown;
      if (!Array.isArray(pairs) || pairs.length !== lIds.size) return false;
      const seenL = new Set<string>();
      const seenR = new Set<string>();
      for (const p of pairs as any[]) {
        if (!p || typeof p.leftId !== 'string' || typeof p.rightId !== 'string') return false;
        if (!lIds.has(p.leftId) || !rIds.has(p.rightId)) return false;
        if (seenL.has(p.leftId) || seenR.has(p.rightId)) return false;
        seenL.add(p.leftId);
        seenR.add(p.rightId);
      }
    } catch {
      return false;
    }
  }
  if (ex.hints !== undefined && !Array.isArray(ex.hints)) return false;
  if (prompt.title !== undefined && typeof prompt.title !== 'string') return false;
  return true;
}