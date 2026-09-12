// ─── Shared Exercise Model — Multiple Choice / Ordering / Matching ─────────
// Reused by BOTH Welcome Experience and Infinity Tower (Curriculum).
// Keep this small — no DB migration required (payloads live in JSONB).

export type ExerciseType = 'multiple_choice' | 'passage' | 'ordering' | 'matching';

// ── Ordering ─────────────────────────────────────────────────────────────────
export interface OrderingItem {
  id: string; // stable e.g. "1".."n"
  text: string; // may contain math (use $...$) and Arabic
}

export interface OrderingExerciseData {
  items: OrderingItem[]; // 3..6 items in SHUFFLED (student-facing) order
  correct_order: string[]; // ids in correct sequence, same length as items
}

// ── Matching (left → right) ──────────────────────────────────────────────────
export interface MatchingItem {
  id: string;
  text: string;
}

export interface MatchingPair {
  leftId: string;
  rightId: string;
}

export interface MatchingExerciseData {
  left_items: MatchingItem[]; // 3..5
  right_items: MatchingItem[]; // same length, shuffled
  correct_pairs: MatchingPair[]; // one per left item
}

// ── Helpers ──────────────────────────────────────────────────────────────────
export function isValidOrderingData(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.items) || !Array.isArray(o.correct_order)) return false;
  const items = o.items as unknown[];
  const order = o.correct_order as unknown[];
  if (items.length < 3 || items.length > 6) return false;
  if (order.length !== items.length) return false;
  const ids = new Set<string>();
  for (const it of items) {
    if (!it || typeof it !== 'object') return false;
    const r = it as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id.trim() || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 500) return false;
    if (ids.has(r.id)) return false;
    ids.add(r.id);
  }
  // order must be a permutation of ids
  if (new Set(order as string[]).size !== ids.size) return false;
  for (const id of order as string[]) {
    if (typeof id !== 'string' || !ids.has(id)) return false;
  }
  return true;
}

export function isValidMatchingData(v: unknown): boolean {
  if (!v || typeof v !== 'object') return false;
  const o = v as Record<string, unknown>;
  if (!Array.isArray(o.left_items) || !Array.isArray(o.right_items) || !Array.isArray(o.correct_pairs)) return false;
  const left = o.left_items as unknown[];
  const right = o.right_items as unknown[];
  const pairs = o.correct_pairs as unknown[];
  if (left.length < 2 || left.length > 5) return false;
  if (right.length !== left.length) return false;
  if (pairs.length !== left.length) return false;
  const leftIds = new Set<string>();
  const rightIds = new Set<string>();
  for (const it of left) {
    if (!it || typeof it !== 'object') return false;
    const r = it as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id.trim() || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 400) return false;
    if (leftIds.has(r.id)) return false;
    leftIds.add(r.id);
  }
  for (const it of right) {
    if (!it || typeof it !== 'object') return false;
    const r = it as Record<string, unknown>;
    if (typeof r.id !== 'string' || !r.id.trim() || typeof r.text !== 'string' || !r.text.trim() || r.text.length > 400) return false;
    if (rightIds.has(r.id)) return false;
    rightIds.add(r.id);
  }
  const seenLeft = new Set<string>();
  const seenRight = new Set<string>();
  for (const p of pairs) {
    if (!p || typeof p !== 'object') return false;
    const r = p as Record<string, unknown>;
    if (typeof r.leftId !== 'string' || typeof r.rightId !== 'string') return false;
    if (!leftIds.has(r.leftId) || !rightIds.has(r.rightId)) return false;
    if (seenLeft.has(r.leftId) || seenRight.has(r.rightId)) return false;
    seenLeft.add(r.leftId);
    seenRight.add(r.rightId);
  }
  return seenLeft.size === leftIds.size && seenRight.size === rightIds.size;
}

export function isOrderingCorrect(studentOrder: string[], expected: string[]): boolean {
  if (studentOrder.length !== expected.length) return false;
  for (let i = 0; i < expected.length; i++) if (studentOrder[i] !== expected[i]) return false;
  return true;
}

export function isMatchingCorrect(
  studentPairs: MatchingPair[],
  expected: MatchingPair[],
): boolean {
  if (studentPairs.length !== expected.length) return false;
  const expMap = new Map(expected.map((p) => [p.leftId, p.rightId]));
  const stuMap = new Map(studentPairs.map((p) => [p.leftId, p.rightId]));
  if (stuMap.size !== expMap.size) return false;
  for (const [k, v] of expMap) if (stuMap.get(k) !== v) return false;
  return true;
}
