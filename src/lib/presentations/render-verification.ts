// ─── Rendered-slide verification: evidence → QualityReport blocks ────────────
//
// Architecture v2.3 §10 defines the QualityReport contract (`vision`,
// `verification`, `quality`). This adapter is the ONLY place rendered-slide
// evidence becomes those blocks. It delegates all state and budget arithmetic
// to `VisionLedger`, so there is exactly one implementation of the §5 state
// machine and the §5 budget equations.
//
//   • no laid-out evidence  → returns `null` (the blocks stay absent, which is
//     the contract's documented "not available yet" state);
//   • any unmeasured slide or un-settled animation → `verification.complete`
//     is false, so `quality.pass` can never be true;
//   • a DOM query that succeeded is not visual excellence: `quality.pass`
//     means "every slide was inspected on real layout with a settled state and
//     no deterministic defect", not "this looks good";
//   • no scores are invented — `minSlideScore` stays `null` because this
//     pipeline has no slide score to report.
//
// The output is internally consistent by construction:
//   total = initial + reinspect, remaining = total − used,
//   every inspected id appears in exactly one of verifiedIds/unverifiedIds/
//   skippedIds, matching its `vision.slide[id].state`, and
//   `quality.pass ⇒ verification.complete`.

import type {
  QualityGateBlock,
  VerificationBlock,
  VisionBlock,
  VisionStoppedBy,
} from './quality-contract';
import type { RenderedSlideEvidence } from './render-inspection';
import { VisionLedger } from './agent/vision-ledger';

export interface RenderVerificationInput {
  evidence: RenderedSlideEvidence[];
  /** Every slide id in the deck, in order. Ids without evidence are skipped. */
  slideIds?: string[];
  /** Current document version; evidence from an older version is stale. */
  version?: number;
  stoppedBy?: VisionStoppedBy;
  /** Reinspection allowance; defaults to ⌈0.5·N⌉ per the §10 budget rule. */
  reinspect?: number;
}

export interface RenderVerificationResult {
  vision: VisionBlock;
  verification: VerificationBlock;
  quality: QualityGateBlock;
  /** Per-slide human-readable reasons (empty when everything verified). */
  reasons: string[];
}

/**
 * Build the §10 blocks from rendered evidence, or `null` when no honest
 * measurement exists. Never throws.
 */
export function buildRenderVerification(input: RenderVerificationInput): RenderVerificationResult | null {
  const evidence = input.evidence.filter((e) => e && typeof e === 'object');
  const measured = evidence.filter((e) => e.available && typeof e.slideId === 'string' && e.slideId.length > 0);
  if (measured.length === 0) return null;

  const ids = dedupe([
    ...(input.slideIds ?? []),
    ...measured.map((e) => e.slideId as string),
  ]);
  if (ids.length === 0) return null;

  const byId = new Map<string, RenderedSlideEvidence>();
  for (const e of measured) byId.set(e.slideId as string, e);

  const documentVersion = input.version ?? 0;
  const ledger = new VisionLedger({
    slideIds: ids,
    version: documentVersion,
    ...(input.reinspect === undefined ? {} : { reinspect: input.reinspect }),
    ...(input.stoppedBy ? { stoppedBy: input.stoppedBy } : {}),
  });

  for (const id of ids) {
    const e = byId.get(id);
    if (!e) {
      ledger.skip(id);
      continue;
    }
    const evidenceVersion = e.slideVersion ?? documentVersion;
    ledger.record(id, {
      version: evidenceVersion,
      ok: e.ok,
      available: e.available,
      settled: e.animation.settled,
      defects: e.defects,
    });
    // The measurement belongs to an older revision: it is charged (a real
    // call happened) but it cannot pass the slide at the current version.
    if (evidenceVersion < documentVersion) ledger.markModified(id, documentVersion);
  }

  const report = ledger.finalize();
  return {
    vision: report.vision,
    verification: report.verification,
    quality: report.quality,
    reasons: report.reasons,
  };
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const v of values) {
    if (typeof v !== 'string' || v.length === 0 || seen.has(v)) continue;
    seen.add(v);
    out.push(v);
  }
  return out;
}

/**
 * Cross-field consistency of the §10 blocks, used by tests and by callers that
 * accept a payload from elsewhere. Returns the list of violations (empty means
 * consistent).
 */
export function renderVerificationViolations(
  vision: VisionBlock,
  verification: VerificationBlock,
  quality: QualityGateBlock,
): string[] {
  const out: string[] = [];
  const { budget, slide, verifiedIds, unverifiedIds, skippedIds } = vision;

  if (budget.total !== budget.initial + budget.reinspect) {
    out.push(`budget.total (${budget.total}) !== initial + reinspect (${budget.initial + budget.reinspect})`);
  }
  const used = budget.initialUsed + budget.reinspectUsed;
  if (budget.remaining !== Math.max(0, budget.total - used)) {
    out.push(`budget.remaining (${budget.remaining}) !== total − used (${budget.total - used})`);
  }
  if (used > budget.total) out.push(`budget used (${used}) exceeds total (${budget.total})`);

  const seen = new Map<string, string>();
  for (const [id, check] of Object.entries(slide)) seen.set(id, check.state);

  const lists: Array<[string, string[], string[]]> = [
    ['verifiedIds', verifiedIds, ['verified']],
    ['unverifiedIds', unverifiedIds, ['flagged', 'stale_modified']],
    ['skippedIds', skippedIds, ['skipped']],
  ];
  const claimed = new Map<string, string>();
  for (const [name, list, expected] of lists) {
    for (const id of list) {
      if (claimed.has(id)) out.push(`${id} appears in both ${claimed.get(id)} and ${name}`);
      claimed.set(id, name);
      const state = seen.get(id);
      if (!state) out.push(`${id} is in ${name} but has no vision.slide entry`);
      else if (!expected.includes(state)) {
        out.push(`${id} is in ${name} but its state is ${state}`);
      }
    }
  }
  for (const [id, state] of seen) {
    if (!claimed.has(id)) out.push(`${id} has state ${state} but appears in no id list`);
  }

  if (verification.complete && skippedIds.length > 0) {
    out.push(`verification is complete but ${skippedIds.length} slide(s) were skipped`);
  }
  if (quality.pass && !verification.complete) {
    out.push('quality.pass is true while verification.complete is false');
  }
  return out;
}