// ─── R1 Presentation Agent: bounded per-slide repair loop ────────────────────
// Architecture v2.3 §5: "A vision-triggered repair loop is bounded at
// maxRepairIterations = 2, but each re-check of a modified slide costs one
// B_reinspect unit — a slide may consume up to 1 + 2 = 3 calls total."
//
// The loop is deliberately narrow:
//   • it only ever targets the affected slide (never rebuilds the deck);
//   • a write marks the previous verdict stale BEFORE the re-render, so an
//     unverified repair can never inherit the earlier `verified`;
//   • success is only the ledger's `verified` state after a new measurement;
//   • it stops on resolution, on the iteration bound, or when the budget or
//     wall clock says no further call fits — and reports which.
//
// Everything impure is injected (`repair`, `inspect`), so the loop itself is
// deterministic and testable, and the app can wire real ops and a real browser
// without the loop knowing how either works.

import type { VisionStoppedBy } from '../quality-contract';
import type { VisionLedger, VisionVerdict, VisionDefect } from './vision-ledger';
import { MAX_REPAIR_ITERATIONS } from './vision-ledger';

export interface RepairRequest {
  slideId: string;
  /** 1-based repair attempt for this slide within this round. */
  attempt: number;
  /** The concrete defects the previous inspection measured. */
  defects: VisionDefect[];
  /** Content version the failed verdict belongs to. */
  version: number;
}

export interface RepairOutcome {
  /** Operations that were applied, kept for replay/audit. */
  operations: unknown[];
  /** The slide's content version AFTER the repair was applied. */
  version: number;
}

export interface VisionRepairOptions {
  ledger: VisionLedger;
  /** Request one targeted repair. `null` means no repair is available. */
  repair: (request: RepairRequest) => Promise<RepairOutcome | null>;
  /** Re-render and measure the slide at `version`. `null` = no measurement. */
  inspect: (slideId: string, version: number) => Promise<VisionVerdict | null>;
  /** §5 loop bound; clamped to [0, 2]. */
  maxRepairIterations?: number;
  /** Wall-clock gate checked before every repair/render leg. */
  canContinue?: () => boolean;
}

export interface RepairLoopResult {
  /** Slides a repair was attempted for, in priority order. */
  attempted: string[];
  /** Slides whose repair produced a NEW `verified` verdict. Nothing else. */
  repaired: string[];
  /** Slides still flagged/unverified after the loop. */
  unresolved: string[];
  stoppedBy: VisionStoppedBy;
  notes: string[];
  /** Every applied operation batch, in order (for replay and audit). */
  operations: Array<{ slideId: string; attempt: number; operations: unknown[] }>;
}

const EMPTY_DEFECTS: VisionDefect[] = [];

/**
 * Run the bounded repair loop over the ledger's currently flagged slides.
 * Mutates the ledger (that is the point: the final report must reflect it).
 */
export async function runVisionRepairLoop(options: VisionRepairOptions): Promise<RepairLoopResult> {
  const { ledger } = options;
  const maxIterations = Math.max(0, Math.min(MAX_REPAIR_ITERATIONS, options.maxRepairIterations ?? MAX_REPAIR_ITERATIONS));

  const attempted: string[] = [];
  const repaired: string[] = [];
  const notes: string[] = [];
  const operations: RepairLoopResult['operations'] = [];
  let stoppedBy: VisionStoppedBy = null;

  const targets = ledger.flaggedFinal();

  for (const slideId of targets) {
    if (ledger.isFinal(slideId) && ledger.stateOf(slideId) === 'verified') continue;

    let resolved = false;
    let attemptsHere = 0;

    for (let attempt = 1; attempt <= maxIterations; attempt += 1) {
      if (options.canContinue && !options.canContinue()) {
        stoppedBy = 'wall_clock';
        notes.push(`repair of ${slideId} stopped: wall-clock budget exhausted`);
        break;
      }
      if (ledger.reinspectRemaining <= 0) {
        stoppedBy = 'budget';
        notes.push(`repair of ${slideId} stopped: no reinspection budget remained`);
        break;
      }

      // Previous verdict is invalid the moment a fix is applied.
      const defects = ledger.defectsOf(slideId);
      const currentVersion = ledger.versionOf(slideId);

      let outcome: RepairOutcome | null = null;
      try {
        outcome = await options.repair({
          slideId,
          attempt,
          defects: defects.length > 0 ? defects : EMPTY_DEFECTS,
          version: currentVersion,
        });
      } catch (e) {
        notes.push(`repair of ${slideId} (attempt ${attempt}) failed: ${e instanceof Error ? e.message : 'unknown error'}`);
        break;
      }

      if (!outcome) {
        notes.push(`repair of ${slideId} (attempt ${attempt}) produced no applicable fix`);
        break;
      }

      attempted.push(slideId);
      attemptsHere = attempt;
      operations.push({ slideId, attempt, operations: outcome.operations });
      // The repair set the content version explicitly; trust only that.
      ledger.markModified(slideId, outcome.version);
      ledger.beginRepair(slideId);

      let verdict: VisionVerdict | null = null;
      try {
        verdict = await options.inspect(slideId, outcome.version);
      } catch (e) {
        notes.push(`re-inspection of ${slideId} failed: ${e instanceof Error ? e.message : 'unknown error'}`);
        break;
      }
      if (!verdict) {
        notes.push(`repair of ${slideId} was not re-inspected — it cannot count as resolved`);
        break;
      }

      ledger.record(slideId, verdict);
      if (ledger.stateOf(slideId) === 'verified') {
        resolved = true;
        break;
      }
      notes.push(
        `repair of ${slideId} (attempt ${attempt}) did not resolve the defect` +
          (ledger.reinspectRemaining === 0 ? ' and no reinspection budget remained' : ''),
      );
      if (ledger.reinspectRemaining === 0) {
        stoppedBy = 'budget';
        break;
      }
    }

    if (resolved) {
      repaired.push(slideId);
      continue;
    }

    // A repair that was never attempted (no budget, no wall clock, or no fix)
    // is still unresolved. Never present it as repaired.
    if (attemptsHere === 0 && stoppedBy === null) {
      notes.push(`${slideId} could not be repaired`);
    }
    if (stoppedBy) break;
  }

  if (stoppedBy) ledger.setStoppedBy(stoppedBy);

  // Every original target that did not reach `verified` stays unresolved, even
  // when the loop stopped early and never looked at it.
  const unresolved = targets.filter((id) => !repaired.includes(id));

  return { attempted: unique(attempted), repaired, unresolved, stoppedBy, notes, operations };
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}