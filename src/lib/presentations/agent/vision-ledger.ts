// ─── R1 Presentation Agent: per-slide vision state machine + exact budget ────
// Architecture v2.3 §5 ("Vision-Budget Equations & State Machine") and §10
// ("Revised QualityReport Contract"). This module is the single implementation
// of the state machine; nothing else may invent verdicts or budget arithmetic.
//
// Exact equations (do not replace with approximations):
//
//   N            = deck size (slide count)
//   B_initial    = N
//   B_reinspect  = ⌈0.5 · N⌉
//   B_total      = N + ⌈0.5 · N⌉          -- NOT 1.5N (differs at odd N)
//   B_turn       = min(4, B_total_remaining, B_reinspect_remaining)
//
// A slide may consume at most `1 + maxRepairIterations` calls (1 + 2 = 3):
// one initial inspection plus one reinspection per repair iteration. A
// reinspection is only charged when the slide's content version changed since
// its last vision call; asking again about the SAME version is a cache hit and
// is free (§5: "version+hash keyed; cache hits are free").
//
// Per-slide state machine (§5):
//
//   uninspected ──first call──▶ (pass) verified
//        │                    └(fail) flagged ──fix applied──▶ stale_modified
//        │                                      │
//        ├─ no budget ───────────────────────────▶ skipped (final)
//        └─ modified after inspection ──────────▶ stale_modified
//                                                  │
//                          reinspect at new version┘ ──▶ verified / flagged
//
// Any modification invalidates a verdict unconditionally. A slide can only be
// reported visually passed while it is `verified` at its FINAL content version.
//
// Final statuses are `verified | flagged | unverified | skipped`. The report
// contract (§10) stores `stale_modified` for the unverified bucket, because
// that is the shape `QualityReport.vision.slide` defines; `unverifiedIds`
// therefore holds both `flagged` and `stale_modified` slides.
//
// Layer-0 (deterministic) checks and their fixes consume ZERO vision budget.
// This ledger only accounts for actual rendered/vision verdicts.

import type {
  QualityGateBlock,
  VerificationBlock,
  VisionBlock,
  VisionBudget,
  VisionSlideCheck,
  VisionSlideState,
  VisionStoppedBy,
} from '../quality-contract';

/** Vision call cost measured by Phase 0 (R1_VISION_CALL_P95_MS default). */
export const DEFAULT_VISION_CALL_P95_MS = 8_000;
/** Reserve kept for a fix round (R1_FIX_RESERVE_MS default). */
export const DEFAULT_FIX_RESERVE_MS = 15_000;
/** §5: a slide may consume 1 initial + 2 repair reinspections. */
export const MAX_REPAIR_ITERATIONS = 2;
/** §5/§10: at most four calls are planned per agent turn. */
export const MAX_CALLS_PER_TURN = 4;

export type SlideRole = 'title' | 'section' | 'closing' | 'body' | 'other';

export interface VisionDefect {
  kind: string;
  detail: string;
}

/**
 * A measured verdict. `available:false` means the surface produced no
 * measurement (jsdom, hidden panel) — that is not a verdict and is not charged
 * to the budget. `settled:false` means the measurement happened on an
 * unsettled frame: it is a real (failing) verdict, but the deck can never be
 * declared fully verified from it.
 */
export interface VisionVerdict {
  /** Content version the verdict belongs to. */
  version: number;
  ok: boolean;
  available?: boolean;
  settled?: boolean;
  defects?: VisionDefect[];
}

export interface VisionLedgerOptions {
  /** Every slide id, in deck order. Ids without a verdict end as `skipped`. */
  slideIds: string[];
  /** Role used only for deterministic priority, never for semantics. */
  roles?: Record<string, SlideRole>;
  /** Count of unresolved Layer-0 defects per slide (priority weight 5×). */
  layer0Defects?: Record<string, number>;
  /** Slides the plan flagged as worth inspecting (priority weight 1×). */
  planFlagged?: string[];
  /** Document version at the start of the run. */
  version?: number;
  /**
   * Reinspection allowance. Defaults to the exact §5 formula ⌈0.5·N⌉; callers
   * may pass a smaller explicit pool (never larger than B_initial).
   */
  reinspect?: number;
  /** Pre-recorded stop reason (e.g. the caller's wall clock ran out). */
  stoppedBy?: VisionStoppedBy;
  p95Ms?: number;
  fixReserveMs?: number;
  /** Wall-clock remaining in the request; `undefined` disables the check. */
  remainingMs?: () => number;
  /** Injectable clock so tests are deterministic. */
  now?: () => number;
}

export interface PlanTurn {
  /** Slides to inspect for the first time, in priority order. */
  initial: string[];
  /** Modified-since-last-call slides to inspect again, in priority order. */
  reinspect: string[];
  /** Set when even one call no longer fits the wall clock. */
  stoppedBy: VisionStoppedBy;
  /** Total calls planned (initial.length + reinspect.length), ≤ 4. */
  calls: number;
}

export interface VisionReport {
  vision: VisionBlock;
  verification: VerificationBlock;
  quality: QualityGateBlock;
  /** Every per-slide explanation that is not a pass. */
  reasons: string[];
  /** `all_verified` only when nothing is flagged, unverified or skipped. */
  claim: 'all_verified' | 'partial' | 'none';
  /** Fully final slides (verified at their final version). */
  verifiedIds: string[];
  /** Final statuses, for callers that need the state machine view. */
  finalStates: Record<string, 'verified' | 'flagged' | 'unverified' | 'skipped'>;
}

interface SlideRecord {
  /** Contract state stored in the report. */
  state: VisionSlideState;
  /** Version of the last verdict (or the current version when never inspected). */
  checkedVersion: number | null;
  /** Current content version. */
  version: number;
  lastCheckedAt?: string;
  /** Whether the last measured verdict was on a settled frame. */
  settled: boolean;
  defects: VisionDefect[];
  /** How many times a repair has been reinspected. */
  repairIterations: number;
}

function nonNegative(value: number | undefined, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) && value >= 0 ? Math.floor(value) : fallback;
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (typeof value !== 'string' || value.length === 0 || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}

/**
 * The budget is the exact §5 arithmetic, with counters that can only ever be
 * consumed by a real measured verdict.
 */
export class VisionLedger {
  readonly slideIds: string[];
  readonly initial: number;
  readonly reinspect: number;
  readonly total: number;

  private readonly p95Ms: number;
  private readonly fixReserveMs: number;
  private readonly remainingMs?: () => number;
  private readonly now: () => number;
  private readonly roles: Record<string, SlideRole>;
  private readonly layer0Defects: Record<string, number>;
  private readonly planFlagged: Set<string>;
  private readonly records = new Map<string, SlideRecord>();
  private readonly index = new Map<string, number>();

  private initialUsed = 0;
  private reinspectUsed = 0;
  private stoppedBy: VisionStoppedBy = null;
  private readonly reasons: string[] = [];

  constructor(options: VisionLedgerOptions) {
    this.slideIds = dedupe(options.slideIds);
    const N = this.slideIds.length;
    this.initial = N;
    const requestedReinspect = options.reinspect;
    this.reinspect = typeof requestedReinspect === 'number' && Number.isFinite(requestedReinspect)
      ? Math.max(0, Math.min(N, Math.floor(requestedReinspect)))
      : Math.ceil(N / 2);
    this.total = this.initial + this.reinspect;
    this.stoppedBy = options.stoppedBy ?? null;

    this.p95Ms = nonNegative(options.p95Ms, DEFAULT_VISION_CALL_P95_MS);
    this.fixReserveMs = nonNegative(options.fixReserveMs, DEFAULT_FIX_RESERVE_MS);
    this.remainingMs = options.remainingMs;
    this.now = options.now ?? (() => Date.now());
    this.roles = options.roles ?? {};
    this.layer0Defects = options.layer0Defects ?? {};
    this.planFlagged = new Set(options.planFlagged ?? []);

    const version = options.version ?? 0;
    this.slideIds.forEach((id, i) => {
      this.index.set(id, i);
      this.records.set(id, {
        state: 'skipped', // uninspected is reported as skipped until proven otherwise
        checkedVersion: null,
        version,
        settled: false,
        defects: [],
        repairIterations: 0,
      });
    });
  }

  // ── counters ──────────────────────────────────────────────────────────────

  get initialRemaining(): number {
    return Math.max(0, this.initial - this.initialUsed);
  }

  get reinspectRemaining(): number {
    return Math.max(0, this.reinspect - this.reinspectUsed);
  }

  get remaining(): number {
    return Math.max(0, this.total - this.initialUsed - this.reinspectUsed);
  }

  get used(): number {
    return this.initialUsed + this.reinspectUsed;
  }

  get usedInitial(): number {
    return this.initialUsed;
  }

  get usedReinspect(): number {
    return this.reinspectUsed;
  }

  get stopReason(): VisionStoppedBy {
    return this.stoppedBy;
  }

  budget(): VisionBudget {
    return {
      N: this.slideIds.length,
      initial: this.initial,
      reinspect: this.reinspect,
      total: this.total,
      initialUsed: this.initialUsed,
      reinspectUsed: this.reinspectUsed,
      remaining: this.remaining,
    };
  }

  // ── state ─────────────────────────────────────────────────────────────────

  /** Current content version for a slide. */
  versionOf(slideId: string): number {
    return this.records.get(slideId)?.version ?? 0;
  }

  /** The stored contract state (never a synthetic "unverified"). */
  stateOf(slideId: string): VisionSlideState {
    return this.records.get(slideId)?.state ?? 'skipped';
  }

  /** True when a slide has a trustworthy verdict at its final version. */
  isFinal(slideId: string): boolean {
    const record = this.records.get(slideId);
    if (!record) return false;
    return record.settled
      && record.checkedVersion === record.version
      && (record.state === 'verified' || record.state === 'flagged');
  }

  /** True when the last verdict failed on a measurable frame at the final version. */
  isFlaggedFinal(slideId: string): boolean {
    const record = this.records.get(slideId);
    return !!record
      && record.checkedVersion === record.version
      && record.state === 'flagged';
  }

  /** Flagged slides that are a repair target, in deterministic priority order. */
  flaggedFinal(): string[] {
    return this.prioritise(this.slideIds.filter((id) => this.isFlaggedFinal(id)));
  }

  /** Slides that still need a first look, in deterministic priority order. */
  uninspected(): string[] {
    return this.prioritise(this.slideIds.filter((id) => this.records.get(id)?.checkedVersion === null));
  }

  /** Slides modified after their last verdict, in priority order. */
  stale(): string[] {
    return this.prioritise(this.slideIds.filter((id) => {
      const record = this.records.get(id);
      return !!record && record.checkedVersion !== null && record.checkedVersion !== record.version;
    }));
  }

  /**
   * Deterministic priority when the pool is short (§5):
   *   5 × unresolved Layer-0 errors + 2 × (role title/section/closing) + 1 × plan-flagged
   * Tie-break is slide index.
   */
  private priority(slideId: string): number {
    const layer0 = Math.max(0, this.layer0Defects[slideId] ?? 0);
    const role = this.roles[slideId];
    const roleWeight = role === 'title' || role === 'section' || role === 'closing' ? 2 : 0;
    const flagged = this.planFlagged.has(slideId) ? 1 : 0;
    return 5 * layer0 + roleWeight + flagged;
  }

  private prioritise(ids: string[]): string[] {
    return [...ids].sort((a, b) => {
      const byScore = this.priority(b) - this.priority(a);
      if (byScore !== 0) return byScore;
      return (this.index.get(a) ?? 0) - (this.index.get(b) ?? 0);
    });
  }

  // ── transitions ───────────────────────────────────────────────────────────

  /**
   * Record a measured verdict.
   *
   * Returns the resulting contract state and whether a budget unit was spent:
   *   `initial`  first real look at this slide
   *   `reinspect` a look at a NEW version after a previous look
   *   `cached`   the same version was already judged (free)
   *   `none`     no measurement exists (surface not laid out) or no budget
   */
  record(slideId: string, verdict: VisionVerdict): {
    state: VisionSlideState;
    spent: 'initial' | 'reinspect' | 'cached' | 'none';
    reason?: string;
  } {
    const record = this.records.get(slideId);
    if (!record) {
      return { state: 'skipped', spent: 'none', reason: `unknown slide ${slideId}` };
    }

    // No layout, no claim, no charge: this is not a vision call.
    if (verdict.available === false) {
      this.reasons.push(`${slideId}: no laid-out measurement was available`);
      return { state: record.state, spent: 'none', reason: 'not-measured' };
    }

    const firstLook = record.checkedVersion === null;
    const needsCall = firstLook || record.state === 'stale_modified' || verdict.version !== record.checkedVersion;

    if (!needsCall) {
      // Cache hit: same content version, already judged. Free.
      return { state: record.state, spent: 'cached' };
    }

    if (firstLook && this.initialRemaining <= 0) {
      this.stoppedBy = 'budget';
      record.state = 'skipped';
      this.reasons.push(`${slideId}: initial inspection budget exhausted — skipped, not verified`);
      return { state: 'skipped', spent: 'none', reason: 'budget' };
    }
    if (!firstLook && this.reinspectRemaining <= 0) {
      this.stoppedBy = 'budget';
      // The previous verdict is invalid at the new version; it must not survive.
      record.state = 'stale_modified';
      this.reasons.push(`${slideId}: changed after inspection and no reinspection budget remained — unverified`);
      return { state: 'stale_modified', spent: 'none', reason: 'budget' };
    }

    if (firstLook) this.initialUsed += 1;
    else this.reinspectUsed += 1;

    const current = record.version;
    record.checkedVersion = verdict.version;
    record.version = Math.max(current, verdict.version);
    record.settled = verdict.settled !== false;
    record.defects = Array.isArray(verdict.defects) ? verdict.defects : [];
    record.lastCheckedAt = new Date(this.now()).toISOString();

    // A measurement of an older revision can never pass the current one, and
    // an unsettled frame cannot establish `verified`.
    if (verdict.version < current) {
      record.state = 'stale_modified';
    } else {
      record.state = verdict.ok && record.settled ? 'verified' : 'flagged';
    }

    return { state: record.state, spent: firstLook ? 'initial' : 'reinspect' };
  }

  /**
   * Any write to a slide invalidates its verdict unconditionally (§5 tested
   * invariant). A slide never inspected stays `skipped`; a verdict becomes
   * `stale_modified` and cannot pass again without a new call.
   */
  markModified(slideId: string, version?: number): void {
    const record = this.records.get(slideId);
    if (!record) return;
    const requested = typeof version === 'number' && Number.isFinite(version)
      ? Math.floor(version)
      : record.version + 1;
    // A modification always advances the version. If the caller supplied the
    // version it was already at, advance anyway: "changed" and "same version"
    // cannot both be true, and a stale verdict must never become a cache hit.
    let next = Math.max(record.version, requested);
    if (record.checkedVersion !== null && next === record.checkedVersion) next += 1;
    record.version = next;
    if (record.checkedVersion === null) {
      record.state = 'skipped';
      return;
    }
    record.state = 'stale_modified';
    record.settled = false;
  }

  /** Record that a repair iteration started; the verdict is already stale. */
  beginRepair(slideId: string): void {
    const record = this.records.get(slideId);
    if (!record) return;
    record.repairIterations += 1;
  }

  repairIterations(slideId: string): number {
    return this.records.get(slideId)?.repairIterations ?? 0;
  }

  /** The defects measured by the last verdict (empty when none). */
  defectsOf(slideId: string): VisionDefect[] {
    return this.records.get(slideId)?.defects ?? [];
  }

  /** Record why the run stopped (wall clock or budget). */
  setStoppedBy(reason: VisionStoppedBy): void {
    if (reason && this.stoppedBy === null) this.stoppedBy = reason;
  }

  /** Mark a slide skipped without spending budget (it was never rendered). */
  skip(slideId: string, reason = 'no rendered measurement was captured'): void {
    const record = this.records.get(slideId);
    if (!record || record.checkedVersion !== null) return;
    record.state = 'skipped';
    this.reasons.push(`${slideId}: ${reason}`);
  }

  // ── per-turn planning + wall clock ────────────────────────────────────────

  /**
   * Plan one agent turn under BOTH pools and the wall-clock reserve.
   *
   *   a ≤ min(4, B_initial_remaining)
   *   b ≤ min(4 − a, B_reinspect_remaining)
   *   a + b ≤ 4
   *   (a + b) × P95 + fixReserve ≤ remainingMs
   *
   * Reinspection is dropped before initial inspection when the reserve fails;
   * if not even one initial call fits, the run stops with `wall_clock`.
   */
  planTurn(): PlanTurn {
    const initialCandidates = this.uninspected();
    const reinspectCandidates = this.stale();

    let a = Math.min(MAX_CALLS_PER_TURN, this.initialRemaining, initialCandidates.length);
    let b = Math.min(MAX_CALLS_PER_TURN - a, this.reinspectRemaining, reinspectCandidates.length);

    if (this.remainingMs) {
      const remaining = this.remainingMs();
      const fits = (calls: number) => calls * this.p95Ms + this.fixReserveMs <= remaining;
      while (a + b > 0 && !fits(a + b)) {
        // Reinspection is the cheaper thing to give up: initial-inspection
        // coverage is the primary requirement.
        if (b > 0) b -= 1;
        else a -= 1;
      }
      if (a + b === 0) {
        this.stoppedBy = 'wall_clock';
        return { initial: [], reinspect: [], stoppedBy: 'wall_clock', calls: 0 };
      }
    }

    return {
      initial: initialCandidates.slice(0, a),
      reinspect: reinspectCandidates.slice(0, b),
      stoppedBy: this.stoppedBy,
      calls: a + b,
    };
  }

  // ── finalisation ──────────────────────────────────────────────────────────

  /**
   * Project the final state into the §10 blocks. Nothing is inferred: a slide
   * with no verdict at its final version is never counted as verified.
   */
  finalize(): VisionReport {
    const verifiedIds: string[] = [];
    const unverifiedIds: string[] = [];
    const skippedIds: string[] = [];
    const tier1Failures: string[] = [];
    const finalStates: VisionReport['finalStates'] = {};
    const slide: Record<string, VisionSlideCheck> = {};
    const reasons = [...this.reasons];

    for (const id of this.slideIds) {
      const record = this.records.get(id)!;
      const atFinal = record.checkedVersion !== null && record.checkedVersion === record.version;
      let final: VisionReport['finalStates'][string];

      if (record.checkedVersion === null) {
        final = 'skipped';
      } else if (!atFinal) {
        final = 'unverified';
      } else if (record.state === 'verified') {
        final = 'verified';
      } else {
        final = 'flagged';
      }

      finalStates[id] = final;
      slide[id] = {
        // The contract's stored state: `stale_modified` is the unverified bucket.
        state: final === 'unverified' ? 'stale_modified' : final,
        version: record.version,
        ...(record.lastCheckedAt ? { lastCheckedAt: record.lastCheckedAt } : {}),
      };

      if (final === 'verified') {
        verifiedIds.push(id);
      } else if (final === 'skipped') {
        skippedIds.push(id);
      } else {
        unverifiedIds.push(id);
        if (final === 'flagged') tier1Failures.push(id);
        const detail = record.defects.length > 0
          ? record.defects.map((d) => d.detail).join('; ')
          : final === 'flagged'
            ? 'a required check failed on the settled render'
            : 'the slide changed after its last inspection and was not re-inspected';
        reasons.push(`slide ${id}: ${detail}`);
      }
    }

    const N = this.slideIds.length;
    // `complete` means INSPECTION finished at the final version — not that it
    // passed. Flagged slides were inspected; skipped/stale slides were not.
    // This is the §10 split that keeps `quality.pass ⇒ verification.complete`
    // meaningful instead of collapsing the two into one boolean.
    const complete = N > 0 && this.slideIds.every((id) => this.isFinal(id));
    const coverage = N > 0 ? verifiedIds.length / N : 0;

    const vision: VisionBlock = {
      budget: this.budget(),
      slide,
      verifiedIds,
      unverifiedIds,
      skippedIds,
      stoppedBy: this.stoppedBy,
    };

    const verification: VerificationBlock = {
      complete,
      coverage,
      stoppedBy: this.stoppedBy,
    };

    const quality: QualityGateBlock = {
      pass: complete && unverifiedIds.length === 0 && tier1Failures.length === 0,
      // No slide score exists in this pipeline; inventing one would be a lie.
      minSlideScore: null,
      tier1Failures,
      reasons,
    };

    // The contract's most load-bearing invariant, enforced twice.
    if (quality.pass && !verification.complete) quality.pass = false;

    const claim: VisionReport['claim'] =
      N === 0
        ? 'none'
        : verifiedIds.length === N
          ? 'all_verified'
          : verifiedIds.length === 0
            ? 'none'
            : 'partial';

    return { vision, verification, quality, reasons, claim, verifiedIds, finalStates };
  }
}