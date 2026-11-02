// ─── R1 Presentation Studio: the QualityReport contract ──────────────────────
// Architecture v2.3 §10 ("Revised QualityReport Contract & Publication Gate",
// P1-10 / P1-12). This module is the single source of truth for the shape of the
// quality payload the agent route emits (`/api/presentations/agent`) and the
// client reads back (`features/presentations/mobile/brief.ts`).
//
// GROUNDWORK ONLY. §10 assumes a later vision/verification loop populates the
// `vision`, `verification`, `quality` and `publication` blocks. That loop does
// not exist yet, so every one of those blocks is OPTIONAL here on purpose:
// "the block is absent" means "not available yet", which is different from
// "verification ran and found nothing" (a present `{}` normalises to a valid
// empty block) and from "verification ran and failed" (a present block whose
// flags are false). Declaring the blocks optional is a deliberate interpretation
// of the §10 interface, which otherwise reads as if they are always populated.
//
// `readQuality` is the only place an untrusted payload is narrowed. Two rules
// are non-negotiable:
//   1. it NEVER turns unknown data into a passing claim — `pass`, `complete`
//      and `status` are only ever *read*, never assumed;
//   2. it NEVER silently discards information — the new blocks, the fields
//      inside them, and any future field this contract does not yet know are
//      copied through verbatim.
//
// No publication gate is wired to this yet. §10's gate (disclosure, persisted
// report snapshot, optional `R1_REQUIRE_FULL_VERIFICATION`) stays dormant until
// the vision loop that can populate these blocks actually exists.

/** A slide's vision verdict. Modification after inspection ⇒ `stale_modified`. */
export type VisionSlideState = 'verified' | 'flagged' | 'stale_modified' | 'skipped';
const VISION_STATES: readonly VisionSlideState[] = ['verified', 'flagged', 'stale_modified', 'skipped'];

/** Why a run stopped early; `null` means no budget/wall-clock stop was recorded. */
export type VisionStoppedBy = 'budget' | 'wall_clock' | null;

export interface VisionBudget {
  N: number;
  initial: number;
  reinspect: number;
  /** `initial + reinspect`, i.e. N + ⌈0.5·N⌉. */
  total: number;
  initialUsed: number;
  reinspectUsed: number;
  remaining: number;
}

export interface VisionSlideCheck {
  state: VisionSlideState;
  version: number;
  lastCheckedAt?: string;
}

export interface VisionBlock {
  budget: VisionBudget;
  slide: Record<string, VisionSlideCheck>;
  verifiedIds: string[];
  unverifiedIds: string[];
  skippedIds: string[];
  stoppedBy: VisionStoppedBy;
}

export interface VerificationBlock {
  complete: boolean;
  /** verifiedAtFinal / N, in [0, 1]. */
  coverage: number;
  stoppedBy: VisionStoppedBy;
}

export interface QualityGateBlock {
  /** Only ever `true` when the payload literally said so. */
  pass: boolean;
  minSlideScore: number | null;
  tier1Failures: string[];
  reasons: string[];
}

export interface PublicationBlock {
  status: 'all_verified' | 'partial_gaps';
  disclosureRequired: boolean;
  unverifiedIds: string[];
}

/**
 * What the quality loop did, surfaced to the client so the result is legible.
 *
 * The four vision/verification/quality/publication blocks are optional because
 * nothing produces them yet; they exist so a future producer can populate them
 * without the reader dropping them (see §10: "`readQuality()` must copy the new
 * blocks or they vanish").
 */
export interface QualityReport {
  inspected: number;
  passes: number;
  resolved: number;
  remaining: number;
  notes: string[];
  /** Requirement verification: how many were checked, which are unmet. */
  requirements?: { checked: number; unmet: string[] };
  vision?: VisionBlock;
  verification?: VerificationBlock;
  quality?: QualityGateBlock;
  publication?: PublicationBlock;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/** A non-negative counter from a number or numeric string; anything else is 0. */
function toCount(value: unknown): number {
  const n = typeof value === 'number' ? value : typeof value === 'string' ? Number(value) : Number.NaN;
  return Number.isFinite(n) && n >= 0 ? n : 0;
}

/** Keep only the strings, preserving order and length (nothing is truncated). */
function toStringArray(value: unknown): string[] {
  return Array.isArray(value) ? value.filter((item): item is string => typeof item === 'string') : [];
}

function toStoppedBy(value: unknown): VisionStoppedBy {
  return value === 'budget' || value === 'wall_clock' ? value : null;
}

/** The literal from `allowed`, or `null` when the value is not one of them. */
function oneOf<T extends string>(value: unknown, allowed: readonly T[]): T | null {
  return typeof value === 'string' && (allowed as readonly string[]).includes(value) ? (value as T) : null;
}

/** Any field the current contract does not name, carried through untouched. */
function withExtras<T extends object>(raw: Record<string, unknown>, known: T): T {
  return { ...raw, ...known };
}

function parseVision(value: unknown): VisionBlock | undefined {
  if (!isRecord(value)) return undefined;
  const budgetRaw = isRecord(value.budget) ? value.budget : {};
  const slideRaw = isRecord(value.slide) ? value.slide : {};

  const slide: Record<string, VisionSlideCheck> = {};
  for (const [id, entry] of Object.entries(slideRaw)) {
    if (!isRecord(entry)) continue;
    const state = VISION_STATES.find((s) => s === entry.state);
    // An unknown verdict cannot be safely rendered — drop that one slide rather
    // than invent a state for it.
    if (!state) continue;
    const check = withExtras(entry, {
      state,
      version: toCount(entry.version),
      ...(typeof entry.lastCheckedAt === 'string' ? { lastCheckedAt: entry.lastCheckedAt } : {}),
    }) as VisionSlideCheck;
    slide[id] = check;
  }

  const known = {
    budget: withExtras(budgetRaw, {
      N: toCount(budgetRaw.N),
      initial: toCount(budgetRaw.initial),
      reinspect: toCount(budgetRaw.reinspect),
      total: toCount(budgetRaw.total),
      initialUsed: toCount(budgetRaw.initialUsed),
      reinspectUsed: toCount(budgetRaw.reinspectUsed),
      remaining: toCount(budgetRaw.remaining),
    }) as VisionBudget,
    slide,
    verifiedIds: toStringArray(value.verifiedIds),
    unverifiedIds: toStringArray(value.unverifiedIds),
    skippedIds: toStringArray(value.skippedIds),
    stoppedBy: toStoppedBy(value.stoppedBy),
  };
  return withExtras(value, known);
}

function parseVerification(value: unknown): VerificationBlock | undefined {
  if (!isRecord(value)) return undefined;
  const coverage = typeof value.coverage === 'number' && value.coverage >= 0 && value.coverage <= 1 ? value.coverage : 0;
  return withExtras(value, {
    // `complete` is true only when the payload literally said `true`.
    complete: value.complete === true,
    coverage,
    stoppedBy: toStoppedBy(value.stoppedBy),
  });
}

function parseQualityGate(value: unknown): QualityGateBlock | undefined {
  if (!isRecord(value)) return undefined;
  const minSlideScore =
    typeof value.minSlideScore === 'number' && Number.isFinite(value.minSlideScore) ? value.minSlideScore : null;
  return withExtras(value, {
    // `pass` is true only when the payload literally said `true`.
    pass: value.pass === true,
    minSlideScore,
    tier1Failures: toStringArray(value.tier1Failures),
    reasons: toStringArray(value.reasons),
  });
}

function parsePublication(value: unknown): PublicationBlock | undefined {
  if (!isRecord(value)) return undefined;
  // There is no neutral publication status, so an unrecognised one is treated as
  // unavailable (the block is omitted) instead of being fabricated.
  const status = oneOf(value.status, ['all_verified', 'partial_gaps'] as const);
  if (!status) return undefined;
  return withExtras(value, {
    status,
    disclosureRequired: value.disclosureRequired === true,
    unverifiedIds: toStringArray(value.unverifiedIds),
  });
}

/**
 * Narrow the route's `quality` payload, tolerating an absent/garbled value.
 *
 * Returns `null` when the value is not an object (nothing to read). Otherwise it
 * always produces the verified base fields, copies a valid `requirements` block,
 * and copies the §10 vision/verification/quality/publication blocks and any
 * unknown future fields verbatim.
 */
export function readQuality(value: unknown): QualityReport | null {
  if (!isRecord(value)) return null;

  const out: Record<string, unknown> = { ...value };
  out.inspected = toCount(value.inspected);
  out.passes = toCount(value.passes);
  out.resolved = toCount(value.resolved);
  out.remaining = toCount(value.remaining);
  out.notes = toStringArray(value.notes);

  if (isRecord(value.requirements)) {
    out.requirements = withExtras(value.requirements, {
      checked: toCount(value.requirements.checked),
      unmet: toStringArray(value.requirements.unmet),
    });
  } else {
    delete out.requirements;
  }

  const vision = parseVision(value.vision);
  const verification = parseVerification(value.verification);
  const quality = parseQualityGate(value.quality);
  const publication = parsePublication(value.publication);
  if (vision) out.vision = vision; else delete out.vision;
  if (verification) out.verification = verification; else delete out.verification;
  if (quality) out.quality = quality; else delete out.quality;
  if (publication) out.publication = publication; else delete out.publication;

  return out as unknown as QualityReport;
}
