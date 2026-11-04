// ─── Vision repair: safe recovery from concurrent document changes ──────────
//
// The visual review measures one slide, asks the AI to repair it, and commits
// the result. Two writers exist: the repair request and whoever else touches the
// presentation (the user typing, autosave, another agent request). When they
// overlap, the server's compare-and-swap refuses the stale write (409) — correct
// — but the old client flow simply surfaced "the presentation changed while the
// AI was working" and stopped. The user was left to retry by hand and could not
// tell whether their own edits had survived.
//
// This module is the recovery: it never applies a result that was produced
// against a document that has since moved, it re-reads the latest presentation,
// it re-measures the slide to find out whether the defect is even still there,
// and it retries within a bound. Every step is injected, so the whole flow is
// deterministic and testable without a browser or a server:
//
//   snapshot before → request → did the document move? → (no) apply + verify
//                                                        → (yes) discard, re-read,
//                                                          re-measure, retry
//
// Guarantees:
//   • the caller's document is never mutated — only the value returned in
//     `applied` may be committed, and only when a fresh repair was verified;
//   • a stale or divergent result is discarded, never merged;
//   • an unsaved edit to the target slide is never overwritten — the flow stops
//     and says so (`invalidated`) instead of committing the saved copy over it;
//   • an unresolved defect is reported, never hidden, and retries are bounded.

import type { Presentation } from '@/lib/presentations/schema';
import { fingerprint } from '@/lib/presentations/fingerprint';

/**
 * One measured defect. `id` is the stable identity of the problem (e.g.
 * `clipped`, `contrast`, `too-dense`); two measurements that report the same id
 * are the same defect, which is what lets the loop decide whether it is gone.
 */
export interface RepairDefect {
  id: string;
  detail: string;
}

/** What the document looked like when a repair was requested. */
export interface RepairSnapshot {
  /** Fingerprint of the whole presentation. */
  document: string;
  /** Fingerprint of the target slide, or null when it is not in the document. */
  slide: string | null;
  /** Persisted checkpoint version, when known. */
  version: number | null;
}

export interface RepairAttempt {
  slideId: string;
  /** The defects still present, as measured most recently. */
  defects: RepairDefect[];
  /** Fingerprint captured immediately before this request. */
  snapshot: RepairSnapshot;
  /** 1-based attempt number within this recovery run. */
  attempt: number;
}

/**
 * What a repair request produced. `stale` is the server's explicit conflict
 * (409): the row moved between reading and committing, so nothing was written.
 */
export type RepairAttemptResponse =
  | { status: 'applied'; document: Presentation; version: number | null }
  | { status: 'stale'; message?: string }
  | { status: 'failed'; message: string };

export interface RepairRecoveryIo {
  /** Fingerprint a document and its target slide. */
  snapshotOf(document: Presentation, slideId: string): RepairSnapshot;
  /** The document in the editor right now (may carry unsaved edits). */
  currentDocument(): Presentation;
  /** Re-read the newest persisted presentation. */
  readLatest(): Promise<{ document: Presentation; version: number | null }>;
  /** Ask the server to repair one slide. */
  requestRepair(attempt: RepairAttempt): Promise<RepairAttemptResponse>;
  /**
   * Measure the target slide in a document again. Returns the defects still
   * present — an empty array means the slide is clean.
   */
  measure(document: Presentation, slideId: string, version: number | null): Promise<RepairDefect[]>;
  /** Attempt bound. Clamped to [1, 5]; defaults to 2. */
  maxAttempts?: number;
}

export type RepairRecoveryReason =
  /** A fresh repair was applied and re-measurement shows the defect gone. */
  | 'repaired'
  /** The defect is gone without applying our result (someone else fixed it). */
  | 'resolved-elsewhere'
  /** The target slide no longer exists. */
  | 'slide-removed'
  /** The slide diverged (e.g. unsaved edits) so the repair can no longer apply. */
  | 'invalidated'
  /** The defect survived every attempt, or the document kept moving. */
  | 'retry-limit'
  /** The server could not produce a repair. */
  | 'not-repairable'
  /** A transport or IO failure. */
  | 'error';

export interface RepairRecoveryResult {
  /** True only when `applied` holds a verified, fresh repair. */
  ok: boolean;
  reason: RepairRecoveryReason;
  /** Requests actually sent. */
  attempts: number;
  /** Present only when the caller may commit it. Never a stale result. */
  applied: { document: Presentation; version: number | null } | null;
  /** Defects still present after the flow (empty when resolved). */
  remaining: RepairDefect[];
  /** Results discarded because the document moved while they were in flight. */
  discardedStale: number;
  /** User-facing explanation. Never empty. */
  message: string;
  /** Ordered, human-readable audit trail of what happened and why. */
  notes: string[];
}

export interface RepairRecoveryInput {
  slideId: string;
  /** The defects the review measured on the rendered slide. */
  defects: RepairDefect[];
}

const MIN_ATTEMPTS = 1;
const MAX_ATTEMPTS = 5;
const DEFAULT_ATTEMPTS = 2;

function clampAttempts(value: number | undefined): number {
  const n = Number.isFinite(value) ? Math.floor(value as number) : DEFAULT_ATTEMPTS;
  return Math.max(MIN_ATTEMPTS, Math.min(MAX_ATTEMPTS, n));
}

/** Normalise defect ids and drop blanks, so identity is comparable. */
function normalise(defects: RepairDefect[]): RepairDefect[] {
  const seen = new Set<string>();
  const out: RepairDefect[] = [];
  for (const defect of defects ?? []) {
    const id = String(defect?.id ?? '').trim();
    if (!id || seen.has(id)) continue;
    seen.add(id);
    out.push({ id, detail: String(defect?.detail ?? '').trim() || id });
  }
  return out;
}

/**
 * Run the bounded recovery flow. Never throws: an IO failure becomes an
 * `error` result so the caller always has something safe to show.
 */
export async function recoverVisionRepair(
  io: RepairRecoveryIo,
  input: RepairRecoveryInput,
): Promise<RepairRecoveryResult> {
  const maxAttempts = clampAttempts(io.maxAttempts);
  const slideId = input.slideId;
  let defects = normalise(input.defects);
  const notes: string[] = [];
  let discardedStale = 0;
  let attempts = 0;

  const base = (patch: Partial<RepairRecoveryResult> & {
    reason: RepairRecoveryReason;
    message: string;
  }): RepairRecoveryResult => ({
    ok: false,
    attempts,
    applied: null,
    remaining: defects,
    discardedStale,
    notes,
    ...patch,
  });

  try {
    for (let attempt = 1; attempt <= maxAttempts; attempt += 1) {
      attempts = attempt;
      const before = io.snapshotOf(io.currentDocument(), slideId);
      const response = await io.requestRepair({ slideId, defects, snapshot: before, attempt });

      if (response.status === 'failed') {
        return base({
          reason: 'not-repairable',
          message: response.message || 'The slide could not be redrawn.',
        });
      }

      // Did the document move while the request was in flight? Either the server
      // told us (409) or the editor's own document changed underneath us.
      const after = io.snapshotOf(io.currentDocument(), slideId);
      const movedLocally = after.document !== before.document;
      const stale = response.status === 'stale' || movedLocally;

      if (!stale && response.status === 'applied') {
        const remaining = normalise(await io.measure(response.document, slideId, response.version));
        if (remaining.length === 0) {
          return base({
            ok: true,
            reason: 'repaired',
            applied: { document: response.document, version: response.version },
            remaining: [],
            message: 'The slide was redrawn and re-measured: the defect is gone.',
          });
        }
        notes.push(`attempt ${attempt} was applied but ${remaining.length} defect(s) were still measured`);
        defects = remaining;
        continue;
      }

      // ── the document moved: discard the result and recover ────────────────
      discardedStale += 1;
      notes.push(
        response.status === 'stale'
          ? `attempt ${attempt} was refused by the server because the presentation changed while the AI was working; the result was not applied`
          : `attempt ${attempt} was discarded because the document changed in the editor while the AI was working`,
      );

      const latest = await io.readLatest();
      const latestSlide = latest.document.slides.find((s) => s.id === slideId);
      if (!latestSlide) {
        return base({
          reason: 'slide-removed',
          message: 'The slide being repaired was removed. Nothing was overwritten — start a new repair on a slide that still exists.',
        });
      }

      // The editor may hold edits that are not saved yet. Re-reading the saved
      // copy would silently drop them, so stop and say so instead.
      const localNow = io.snapshotOf(io.currentDocument(), slideId);
      const latestSnap = io.snapshotOf(latest.document, slideId);
      if (localNow.slide !== latestSnap.slide) {
        return base({
          reason: 'invalidated',
          message: 'The slide changed in the editor after the repair started and those edits are not saved yet. Save them, then ask for the repair again — nothing was overwritten.',
        });
      }

      const remaining = normalise(await io.measure(latest.document, slideId, latest.version));
      if (remaining.length === 0) {
        return base({
          remaining: [],
          reason: 'resolved-elsewhere',
          message: 'The presentation changed while the AI was working and the measured defect is no longer present. Nothing was overwritten.',
        });
      }

      if (latestSnap.slide !== before.slide) {
        notes.push('the target slide itself changed, so the previous repair no longer applied; a fresh repair was requested against the latest version');
      }

      defects = remaining;
    }

    return base({
      reason: 'retry-limit',
      message: `The presentation kept changing while the AI was working and the defect was still present after ${maxAttempts} attempt${maxAttempts === 1 ? '' : 's'}. Nothing was overwritten — retry when editing has settled.`,
    });
  } catch (e) {
    return base({
      reason: 'error',
      message: e instanceof Error ? e.message : 'The repair could not be completed.',
    });
  }
}

/** Fingerprint helper so every caller snapshots the same way. */
export function snapshotPresentation(
  document: Presentation,
  slideId: string,
  version: number | null = null,
): RepairSnapshot {
  const slide = document.slides.find((s) => s.id === slideId) ?? null;
  return {
    document: fingerprint(document),
    slide: slide ? fingerprint(slide) : null,
    version,
  };
}
