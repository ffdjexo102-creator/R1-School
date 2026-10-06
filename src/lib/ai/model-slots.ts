// ─── Model slots — the three editable model IDs a provider exposes ─────────
//
// Each configured provider owns exactly MODEL_SLOT_COUNT free-text model IDs
// (Model 1/2/3). They are stored as ordinary user_ai_models rows, so nothing
// about the schema or the runtime resolution changes: the slots are just a
// bounded, ordered view over those rows.
//
// planModelSlotSync() is a pure function that turns "what the three inputs say
// now" into the minimal set of deletes / patches / creates. Keeping it pure
// makes the one risky part of the flow (row churn, unique-index conflicts)
// unit-testable without a database: rows that stay keep their identity, rows
// whose model ID disappears are removed first so a swapped or rewritten ID
// never collides with a row that is still present.

export const MODEL_SLOT_COUNT = 3;

const MAX_MODEL_ID_LENGTH = 200;

export interface ModelSlotRow {
  id: string;
  modelId: string;
  sortOrder: number;
}

export interface ModelSlotPatch {
  id: string;
  modelId?: string;
  sortOrder: number;
}

export interface ModelSlotCreate {
  modelId: string;
  sortOrder: number;
}

export interface ModelSlotPlan {
  deleteIds: string[];
  patches: ModelSlotPatch[];
  creates: ModelSlotCreate[];
}

export function normalizeModelSlot(value: string): string {
  return (value ?? '').trim().replace(/\s+/g, ' ').slice(0, MAX_MODEL_ID_LENGTH);
}

export function isUsableModelSlot(value: string): boolean {
  return normalizeModelSlot(value).length > 0;
}

export function hasDuplicateModelSlots(values: string[]): boolean {
  const seen = new Set<string>();
  for (const value of values) {
    const id = normalizeModelSlot(value);
    if (!id) continue;
    if (seen.has(id)) return true;
    seen.add(id);
  }
  return false;
}

/**
 * Map the three slot inputs onto the stored rows.
 * `rows` must already be ordered by sort order (the store returns them that
 * way). Only the first MODEL_SLOT_COUNT rows are managed; any additional rows
 * the user created outside this UI are left untouched.
 */
export function planModelSlotSync(rows: ModelSlotRow[], desired: string[]): ModelSlotPlan {
  const plan: ModelSlotPlan = { deleteIds: [], patches: [], creates: [] };
  const slotRows = rows.slice(0, MODEL_SLOT_COUNT);
  const wanted: string[] = [];
  for (const value of desired.slice(0, MODEL_SLOT_COUNT)) {
    const modelId = normalizeModelSlot(value);
    if (!modelId || wanted.includes(modelId)) continue;
    wanted.push(modelId);
  }
  const wantedSet = new Set(wanted);

  const kept: ModelSlotRow[] = [];
  for (const row of slotRows) {
    if (wantedSet.has(row.modelId)) kept.push(row);
    else plan.deleteIds.push(row.id);
  }

  for (let index = 0; index < wanted.length; index += 1) {
    const modelId = wanted[index];
    const row = kept.find((candidate) => candidate.modelId === modelId);
    if (row) {
      if (row.sortOrder !== index) plan.patches.push({ id: row.id, sortOrder: index });
      continue;
    }
    plan.creates.push({ modelId, sortOrder: index });
  }

  return plan;
}

/** Order rows by sort order, then by their position in the source list. */
export function orderModelSlotRows<T extends { sortOrder: number }>(rows: T[]): T[] {
  return rows
    .map((row, index) => ({ row, index }))
    .sort((a, b) => (a.row.sortOrder - b.row.sortOrder) || (a.index - b.index))
    .map((entry) => entry.row);
}
