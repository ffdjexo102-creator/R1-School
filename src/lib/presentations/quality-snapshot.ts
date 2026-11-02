// ─── QualityReport persistence inside an existing version snapshot ───────────
// Architecture v2.3 §10 wants the quality report stored with the checkpoint it
// describes. There is no dedicated column and migrations are out of scope, but
// `presentation_versions.snapshot` is JSONB, so the report travels as a sibling
// key of the document:
//
//   { ...document, quality: { schemaVersion, documentFingerprint, attachedAt, report } }
//
// Why this is safe:
//   • the presentation parser strips unknown root keys, so the report can never
//     become document state, leak into rendering, or survive as a stale claim
//     on restore — restore re-parses the snapshot and the report falls away;
//   • the report is attached to the fingerprint of the exact document it was
//     measured against, so a snapshot that moved on cannot inherit it;
//   • snapshots written before this module simply have no `quality` key, and
//     `readPersistedQuality` returns `null` for them.
//
// Only a FINAL, internally consistent report may be attached. A partial pass,
// a stopped pass, a stale slide or a self-contradictory block set is refused.

import type { QualityReport } from './quality-contract';
import { readQuality } from './quality-contract';
import { renderVerificationViolations } from './render-verification';
import { fingerprint } from './fingerprint';

export const QUALITY_SNAPSHOT_KEY = 'quality';
export const QUALITY_SNAPSHOT_VERSION = 1;

export interface PersistedQuality {
  schemaVersion: number;
  documentFingerprint: string;
  attachedAt: string;
  report: QualityReport;
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

/**
 * Why this report may not be persisted, or `null` when it may be. The checks
 * mirror §10: only a completed inspection at final versions is evidence.
 */
export function persistableReportIssue(report: QualityReport | null): string | null {
  if (!report) return 'there is no quality report to persist';
  const { vision, verification, quality } = report;
  if (!vision || !verification || !quality) {
    return 'the report has no rendered-verification blocks';
  }
  if (verification.complete !== true) {
    return 'the inspection did not finish at final versions, so its evidence is partial';
  }
  if (verification.stoppedBy !== null || vision.stoppedBy !== null) {
    return 'the inspection stopped early, so its evidence is partial';
  }
  if (vision.skippedIds.length > 0) {
    return `${vision.skippedIds.length} slide(s) were never inspected`;
  }
  const stale = Object.entries(vision.slide).filter(([, check]) => check.state === 'stale_modified');
  if (stale.length > 0) {
    return `${stale.length} slide(s) changed after inspection`;
  }
  const violations = renderVerificationViolations(vision, verification, quality);
  if (violations.length > 0) {
    return `the report contradicts itself: ${violations[0]}`;
  }
  if (quality.pass && !verification.complete) {
    return 'the report claims a pass while coverage is incomplete';
  }
  return null;
}

/** Fingerprint of a snapshot as a document (ignoring any attached report). */
export function snapshotFingerprint(snapshot: unknown): string {
  if (!isRecord(snapshot)) return '';
  const { [QUALITY_SNAPSHOT_KEY]: _attached, ...document } = snapshot;
  void _attached;
  return fingerprint(document);
}

/**
 * Return a new snapshot with `report` attached. Existing document fields are
 * preserved exactly; only the one quality key is written. `null` means the
 * report is not final or the snapshot is not an object.
 */
export function embedQualityReport(
  snapshot: unknown,
  report: QualityReport | null,
  options: { attachedAt?: string } = {},
): Record<string, unknown> | null {
  if (!isRecord(snapshot)) return null;
  if (persistableReportIssue(report) !== null) return null;
  const entry: PersistedQuality = {
    schemaVersion: QUALITY_SNAPSHOT_VERSION,
    documentFingerprint: snapshotFingerprint(snapshot),
    attachedAt: options.attachedAt ?? new Date().toISOString(),
    report: report as QualityReport,
  };
  return { ...snapshot, [QUALITY_SNAPSHOT_KEY]: entry };
}

/** Read an attached report, tolerating older snapshots and malformed entries. */
export function readPersistedQuality(snapshot: unknown): PersistedQuality | null {
  if (!isRecord(snapshot)) return null;
  const entry = snapshot[QUALITY_SNAPSHOT_KEY];
  if (!isRecord(entry)) return null;
  if (entry.schemaVersion !== QUALITY_SNAPSHOT_VERSION) return null;
  if (typeof entry.documentFingerprint !== 'string' || entry.documentFingerprint.length === 0) return null;
  const report = readQuality(entry.report);
  if (!report) return null;
  if (persistableReportIssue(report) !== null) return null;
  return {
    schemaVersion: QUALITY_SNAPSHOT_VERSION,
    documentFingerprint: entry.documentFingerprint,
    attachedAt: typeof entry.attachedAt === 'string' ? entry.attachedAt : '',
    report,
  };
}

/** True when the attached report still describes this snapshot's document. */
export function persistedQualityMatches(snapshot: unknown): boolean {
  const entry = readPersistedQuality(snapshot);
  if (!entry) return false;
  return entry.documentFingerprint === snapshotFingerprint(snapshot);
}