// ─── In-app rendered verification: session, versioning, QualityReport ────────
//
// Phase 7's client half needs three things that must not be improvised in a
// React component:
//
//   1. a content-versioned record of what was actually captured, so a slide is
//      never inspected twice for the same pixels and a capture that finishes
//      after the document changed is discarded rather than credited;
//   2. a QualityReport built only from measurements (never from markup or from
//      a guess), delegating every state and budget decision to `VisionLedger`
//      through `buildRenderVerification`;
//   3. an explicit statement of what could NOT be judged — above all, that DOM
//      layout is not aesthetic quality and that no vision critic ran.
//
// The session is intentionally in-memory. Losing it costs a recapture, never a
// false verdict. Only a final, version-consistent report may be persisted.

import type { Presentation } from '../schema';
import type { RenderedSlideEvidence, RenderDefect } from '../render-inspection';
import type { QualityReport, VisionSlideState, VisionStoppedBy } from '../quality-contract';
import { buildRenderVerification } from '../render-verification';
import { fingerprint } from '../fingerprint';
import {
  analyzeVisualQuality,
  type VisualFinding,
  type VisualFindingKind,
  type VisualQualityReport,
} from './visual-quality';

/** Capture metadata (never the image) attached to a slide's evidence. */
export interface SlideCaptureEvidence {
  available: boolean;
  reason?: string;
  detail?: string;
  width: number;
  height: number;
  bytes?: number;
  fidelity?: 'exact' | 'approximate';
  warnings: string[];
  capturedAt?: string;
}

export interface SlideEvidenceRecord {
  slideId: string;
  /** Monotonic per-slide content version. */
  version: number;
  /** Canonical content hash the record belongs to. */
  hash: string;
  evidence: RenderedSlideEvidence;
  capture: SlideCaptureEvidence;
  capturedAt: string;
}

export interface SyncResult {
  /** Slides whose content changed (or that were never captured): recapture these. */
  changed: string[];
  /** Slides whose captured evidence is still valid for their current content. */
  fresh: string[];
  /** Slides no longer in the document. */
  removed: string[];
}

/** Stable, dependency-free content hash (FNV-1a over canonical JSON). */
export function slideContentHash(slide: unknown): string {
  return fingerprint(slide);
}

/**
 * Tracks per-slide content versions and the evidence captured for them.
 * Unchanged slides keep their evidence; any change invalidates it immediately.
 */
export class RenderedDeckSession {
  private readonly versionById = new Map<string, number>();
  private readonly hashById = new Map<string, string>();
  private readonly records = new Map<string, SlideEvidenceRecord>();

  /** Reconcile against the current document. Never inspects anything itself. */
  sync(slides: Array<{ id: string; content: unknown }>): SyncResult {
    const changed: string[] = [];
    const fresh: string[] = [];
    const seen = new Set<string>();

    for (const slide of slides) {
      seen.add(slide.id);
      const hash = slideContentHash(slide.content);
      const previous = this.hashById.get(slide.id);
      if (previous === hash && this.records.has(slide.id)) {
        fresh.push(slide.id);
        continue;
      }
      if (previous !== hash) {
        this.hashById.set(slide.id, hash);
        this.versionById.set(slide.id, (this.versionById.get(slide.id) ?? 0) + 1);
      }
      // A modified slide's verdict is invalid from this moment; dropping the
      // record means no caller can accidentally re-use it.
      this.records.delete(slide.id);
      changed.push(slide.id);
    }

    const removed: string[] = [];
    for (const id of [...this.hashById.keys()]) {
      if (seen.has(id)) continue;
      removed.push(id);
      this.hashById.delete(id);
      this.versionById.delete(id);
      this.records.delete(id);
    }

    return { changed, fresh, removed };
  }

  versionOf(slideId: string): number {
    return this.versionById.get(slideId) ?? 0;
  }

  hashOf(slideId: string): string | null {
    return this.hashById.get(slideId) ?? null;
  }

  /** True when evidence exists for the slide's current content. */
  isFresh(slideId: string): boolean {
    const record = this.records.get(slideId);
    return !!record && record.hash === this.hashById.get(slideId);
  }

  recordOf(slideId: string): SlideEvidenceRecord | null {
    return this.records.get(slideId) ?? null;
  }

  slideIds(): string[] {
    return [...this.hashById.keys()];
  }

  /**
   * Store evidence for a capture. `expectedHash` is the hash the caller saw
   * before capturing; if the document moved on meanwhile the evidence is
   * dropped (`false`), because it describes pixels that are no longer current.
   */
  record(slideId: string, input: {
    evidence: RenderedSlideEvidence;
    capture: SlideCaptureEvidence;
  }, expectedHash?: string): boolean {
    const hash = this.hashById.get(slideId);
    const version = this.versionById.get(slideId);
    if (!hash || version === undefined) return false;
    if (expectedHash !== undefined && expectedHash !== hash) return false;
    this.records.set(slideId, {
      slideId,
      version,
      hash,
      evidence: { ...input.evidence, slideId },
      capture: input.capture,
      capturedAt: input.capture.capturedAt ?? new Date().toISOString(),
    });
    return true;
  }

  /** Records that still match the current document, in deck order. */
  current(slideIds: string[]): SlideEvidenceRecord[] {
    const out: SlideEvidenceRecord[] = [];
    for (const id of slideIds) {
      const record = this.records.get(id);
      if (record && record.hash === this.hashById.get(id)) out.push(record);
    }
    return out;
  }

  clear(): void {
    this.versionById.clear();
    this.hashById.clear();
    this.records.clear();
  }
}

export interface CriticAvailabilityNote {
  available: boolean;
  reason: string;
  model?: string;
}

/**
 * The visual-aesthetic half of an in-app report. It lives OUTSIDE §10 because
 * §10 has no aesthetic block: the vision loop it assumes would have produced a
 * verdict, and this pipeline cannot. `aestheticScore` is therefore always
 * `null` here — a number would be fabricated. `readQuality` copies the block
 * through untouched, so it survives persistence without touching the contract.
 */
export interface VisualAssessment {
  verdict: 'not-assessed' | 'observations-only';
  /** Never a number unless a real critic returned one. */
  aestheticScore: number | null;
  method: 'deterministic-composition' | 'vision-critic';
  critic: CriticAvailabilityNote;
  findings: VisualFinding[];
  notAssessable: VisualQualityReport['notAssessable'];
}

/** Capture coverage, so a report can never imply it saw pixels it did not. */
export interface CaptureSummaryBlock {
  slidesCaptured: number;
  slidesTotal: number;
  width: number;
  height: number;
  approximate: string[];
  unavailable: Array<{ slideId: string; reason: string; detail?: string }>;
}

/** A `QualityReport` plus the two non-§10 blocks this pipeline adds. */
export type InAppQualityReport = QualityReport & {
  visual: VisualAssessment;
  capture: CaptureSummaryBlock;
};

export interface InAppQualityResult {
  report: InAppQualityReport;
  /** True only when a complete, version-consistent inspection finished. */
  final: boolean;
  /** Deterministic composition analysis (no score, explicit non-assessables). */
  visualQuality: VisualQualityReport;
}

export interface InAppQualityInput {
  doc: Presentation;
  session: RenderedDeckSession;
  /** Why the pass stopped before capturing every slide, if it did. */
  stoppedBy?: VisionStoppedBy;
  /** Whether a genuine image critic could run. In the browser: usually not. */
  critic: CriticAvailabilityNote;
  /** Concrete capture failures, keyed by slide id. */
  captureFailures?: Record<string, { reason: string; detail?: string }>;
}

const MAX_VISUAL_FINDINGS = 20;

/**
 * Composition findings that describe a defect on the slide rather than an
 * observation about it. Only these are synthesised onto the rendered evidence;
 * everything else stays advisory in the visual block.
 */
const DEFECT_FINDING_KINDS = new Set<VisualFindingKind>([
  'text-only-slide',
  'unstyled-scene',
  'empty-slide',
]);

/**
 * Turn composition findings into rendered-evidence defects, keyed by slide.
 *
 * A finding is computed from the document (elements + authored source); the
 * evidence is what actually rendered. Both must agree before a slide is
 * flagged, so a scene that renders content the document model does not describe
 * is never condemned on the model alone. Evidence that does not exist or was
 * never laid out produces no defect — "we could not look" is not "it failed".
 */
function defectsBySlide(
  findings: VisualFinding[],
  evidenceById: Map<string, RenderedSlideEvidence>,
): Map<string, RenderDefect[]> {
  const out = new Map<string, RenderDefect[]>();
  for (const finding of findings) {
    if (finding.level !== 'attention') continue;
    if (!DEFECT_FINDING_KINDS.has(finding.kind)) continue;
    const slideId = finding.scope;
    if (!slideId || slideId === 'deck') continue;
    const evidence = evidenceById.get(slideId);
    if (!evidence || !evidence.available || !evidence.laidOut) continue;

    const content = evidence.content;
    const nothingDrawn = content.mediaBlocks === 0 && content.paintedShapes === 0;

    if (finding.kind === 'text-only-slide' || finding.kind === 'empty-slide') {
      if (!nothingDrawn) continue;
      if (finding.kind === 'empty-slide' && (content.characters > 0 || evidence.hasVisibleBackground)) continue;
    }

    const list = out.get(slideId) ?? [];
    list.push({ kind: 'visually-empty', detail: finding.detail });
    out.set(slideId, list);
  }
  return out;
}

/**
 * Build the §10 QualityReport for an in-app pass, or `null` when no slide was
 * measured at all (no measurement means no report, not an empty pass).
 */
export function buildInAppQualityReport(input: InAppQualityInput): InAppQualityResult | null {
  const { doc, session } = input;
  const slideIds = doc.slides.map((s) => s.id);
  const records = session.current(slideIds);
  if (records.length === 0) return null;

  const evidence = records.map((r) => ({ ...r.evidence, slideVersion: r.version }));

  // Composition analysis runs BEFORE verification because it is an input to it:
  // a slide can measure cleanly (it fits, nothing overflows, it settled) and
  // still be visually empty — a wall of type with nothing drawn, or a scene
  // with no type scale. Those are real defects on the slide, so they are
  // synthesised onto the evidence and the ledger flags the slide. The measures
  // themselves are never invented; each one comes from `analyzeVisualQuality`.
  const visualQuality = analyzeVisualQuality(doc, new Map(records.map((r) => [r.slideId, r.evidence])));
  const compositionDefects = defectsBySlide(
    visualQuality.findings,
    new Map(records.map((r) => [r.slideId, r.evidence])),
  );
  const measuredEvidence = evidence.map((e) => {
    const extra = e.slideId ? compositionDefects.get(e.slideId) : undefined;
    if (!extra || extra.length === 0) return e;
    const existing = new Set(e.defects.map((d) => d.kind));
    const merged = [...e.defects];
    for (const defect of extra) if (!existing.has(defect.kind)) merged.push(defect);
    return { ...e, defects: merged, ok: false };
  });

  // `version: 0` disables the adapter's deck-wide staleness comparison: each
  // record already carries its own per-slide version, and unchanged slides are
  // deliberately still valid at their older version.
  const blocks = buildRenderVerification({
    evidence: measuredEvidence,
    slideIds,
    version: 0,
    ...(input.stoppedBy ? { stoppedBy: input.stoppedBy } : {}),
  });
  if (!blocks) return null;

  const captured = records.filter((r) => r.capture.available);
  const approximate = captured.filter((r) => r.capture.fidelity === 'approximate');

  // Merge failures reported by the pass with failures recorded on the evidence,
  // keyed by slide so the same failure is never listed twice.
  const unavailableById = new Map<string, { slideId: string; reason: string; detail?: string }>();
  for (const record of records) {
    if (record.capture.available) continue;
    unavailableById.set(record.slideId, {
      slideId: record.slideId,
      reason: record.capture.reason ?? 'unsupported',
      ...(record.capture.detail ? { detail: record.capture.detail } : {}),
    });
  }
  for (const [slideId, failure] of Object.entries(input.captureFailures ?? {})) {
    unavailableById.set(slideId, {
      slideId,
      reason: failure.reason,
      ...(failure.detail ? { detail: failure.detail } : {}),
    });
  }
  const unavailable = [...unavailableById.values()];

  const messages: string[] = [...blocks.reasons];
  for (const failure of unavailable) {
    messages.push(`${failure.slideId}: slide image capture unavailable (${failure.reason})${failure.detail ? ` — ${failure.detail}` : ''}`);
  }

  if (captured.length === 0) {
    messages.push('No slide image could be captured in this browser, so there is no pixel evidence for any slide.');
  } else {
    messages.push(
      `Captured ${captured.length} of ${doc.slides.length} slide image${captured.length === 1 ? '' : 's'} at 1280×720 in this browser.`,
    );
  }

  if (approximate.length > 0) {
    messages.push(
      `${approximate.length} capture${approximate.length === 1 ? '' : 's'} are approximate (a web font could not be embedded); they are not pixel-exact evidence.`,
    );
  }

  messages.push(
    input.critic.available
      ? `Image critique was available (${input.critic.model ?? 'vision model'}), but only observations without a score are accepted.`
      : `Visual/aesthetic assessment is unavailable: ${input.critic.reason}. Deterministic composition observations only — no aesthetic score was produced.`,
  );

  if (!blocks.verification.complete) {
    messages.push('Deck coverage is partial: only slides inspected after their last change count as verified.');
  }

  if (compositionDefects.size > 0) {
    messages.push(
      `${compositionDefects.size} slide${compositionDefects.size === 1 ? '' : 's'} measured cleanly but are visually empty — the composition was flagged and needs redesigning, not recolouring.`,
    );
  }

  const findings: VisualFinding[] = visualQuality.findings.slice(0, MAX_VISUAL_FINDINGS);

  const report: InAppQualityReport = {
    inspected: records.length,
    passes: blocks.vision.verifiedIds.length,
    resolved: 0,
    remaining: blocks.vision.unverifiedIds.length,
    notes: dedupe(messages),
    vision: blocks.vision,
    verification: blocks.verification,
    quality: blocks.quality,
    publication: {
      status: blocks.vision.unverifiedIds.length === 0 && blocks.vision.skippedIds.length === 0
        ? 'all_verified'
        : 'partial_gaps',
      disclosureRequired: blocks.vision.unverifiedIds.length > 0 || blocks.vision.skippedIds.length > 0,
      unverifiedIds: blocks.vision.unverifiedIds,
    },
    // Fields outside §10 are carried through `readQuality` verbatim.
    visual: {
      verdict: 'not-assessed',
      aestheticScore: null,
      method: input.critic.available ? 'vision-critic' : 'deterministic-composition',
      critic: input.critic,
      findings,
      notAssessable: visualQuality.notAssessable,
    },
    capture: {
      slidesCaptured: captured.length,
      slidesTotal: doc.slides.length,
      width: 1280,
      height: 720,
      approximate: approximate.map((r) => r.slideId),
      unavailable,
    },
  };

  const final = blocks.verification.complete
    && blocks.verification.stoppedBy === null
    && blocks.vision.skippedIds.length === 0
    && blocks.vision.unverifiedIds.length === 0;

  return { report, final, visualQuality };
}

// ─── UI state mapping ────────────────────────────────────────────────────────

export type SlideVerificationViewState = VisionSlideState | 'unassessed';

export interface SlideVerificationView {
  slideId: string;
  state: SlideVerificationViewState;
  /** Human-readable reason; empty only for a verified slide. */
  detail: string;
}

const STATE_DETAIL: Record<VisionSlideState, string> = {
  verified: '',
  flagged: 'measured on a real layout and found defective',
  stale_modified: 'changed after inspection and not re-inspected',
  skipped: 'not inspected — no rendered measurement',
};

/** The per-slide reason the ledger wrote, or `''`. Both known prefixes are read. */
function reasonFor(reasons: string[], slideId: string): string {
  for (const prefix of [`slide ${slideId}: `, `${slideId}: `]) {
    const found = reasons.find((r) => r.startsWith(prefix));
    if (found) return found.slice(prefix.length).trim();
  }
  return '';
}

/**
 * Map a QualityReport to per-slide UI states. A missing block is `unassessed`,
 * never `verified`: "we have no evidence" and "we measured it and it passed"
 * must never look the same in the interface.
 */
export function slideVerificationViews(
  report: QualityReport | null,
  slideIds: string[] = [],
): SlideVerificationView[] {
  const vision = report?.vision;
  if (!vision) return slideIds.map((slideId) => ({ slideId, state: 'unassessed', detail: 'not assessed' }));
  const ids = slideIds.length > 0 ? slideIds : Object.keys(vision.slide);
  const reasons = report?.quality?.reasons ?? [];
  return ids.map((slideId) => {
    const state = vision.slide[slideId]?.state;
    if (!state) return { slideId, state: 'unassessed', detail: 'not assessed' };
    const detail = reasonFor(reasons, slideId) || STATE_DETAIL[state] || '';
    return { slideId, state, detail };
  });
}

/**
 * Read the non-§10 visual block from any report, including one read back from
 * storage (where `readQuality` preserves it but the base type does not name it).
 */
export function visualAssessmentOf(report: QualityReport | null): VisualAssessment | null {
  const raw = (report as { visual?: unknown } | null)?.visual;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as VisualAssessment;
}

/** Read the non-§10 capture block from any report. */
export function captureSummaryOf(report: QualityReport | null): CaptureSummaryBlock | null {
  const raw = (report as { capture?: unknown } | null)?.capture;
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return null;
  return raw as CaptureSummaryBlock;
}

export function verificationHeadline(report: QualityReport | null): string {
  if (!report?.vision) return 'Rendered verification: not assessed';
  const { verifiedIds, unverifiedIds, skippedIds } = report.vision;
  const total = Object.keys(report.vision.slide).length;
  const parts = [`${verifiedIds.length}/${total} slides verified`];
  if (unverifiedIds.length > 0) parts.push(`${unverifiedIds.length} need attention`);
  if (skippedIds.length > 0) parts.push(`${skippedIds.length} not inspected`);
  const visual = visualAssessmentOf(report);
  if (!visual || visual.aestheticScore === null) {
    parts.push('aesthetic quality not assessed');
  }
  return `Rendered verification: ${parts.join(' · ')}`;
}

function dedupe(values: string[]): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const value of values) {
    if (!value || seen.has(value)) continue;
    seen.add(value);
    out.push(value);
  }
  return out;
}