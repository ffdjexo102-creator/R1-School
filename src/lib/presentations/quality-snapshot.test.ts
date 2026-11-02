import { describe, expect, it } from 'vitest';
import type { QualityReport } from './quality-contract';
import { readQuality } from './quality-contract';
import { createPresentation, createSlide, migratePresentation } from './schema';
import {
  embedQualityReport,
  persistableReportIssue,
  persistedQualityMatches,
  readPersistedQuality,
  snapshotFingerprint,
  QUALITY_SNAPSHOT_KEY,
} from './quality-snapshot';

function passingReport(slideIds: string[] = ['s1']): QualityReport {
  const N = slideIds.length;
  return {
    inspected: N,
    passes: N,
    resolved: 0,
    remaining: 0,
    notes: ['measured on the settled render'],
    vision: {
      budget: {
        N,
        initial: N,
        reinspect: Math.ceil(N / 2),
        total: N + Math.ceil(N / 2),
        initialUsed: N,
        reinspectUsed: 0,
        remaining: Math.ceil(N / 2),
      },
      slide: Object.fromEntries(slideIds.map((id) => [id, { state: 'verified' as const, version: 1 }])),
      verifiedIds: [...slideIds],
      unverifiedIds: [],
      skippedIds: [],
      stoppedBy: null,
    },
    verification: { complete: true, coverage: 1, stoppedBy: null },
    quality: { pass: true, minSlideScore: null, tier1Failures: [], reasons: [] },
  };
}

function snapshot() {
  return {
    title: 'Quarterly review',
    version: 3,
    theme: { background: '#ffffff' },
    slides: [{ id: 's1', name: 'Opening' }],
  };
}

describe('persistable finality gate', () => {
  it('accepts a complete, self-consistent report', () => {
    expect(persistableReportIssue(passingReport())).toBeNull();
  });

  it('refuses a partial inspection', () => {
    const report = passingReport();
    report.verification = { complete: false, coverage: 0.5, stoppedBy: null };
    report.quality!.pass = false;
    expect(persistableReportIssue(report)).toContain('did not finish');
  });

  it('refuses a stopped run', () => {
    const report = passingReport();
    report.verification = { complete: true, coverage: 1, stoppedBy: 'budget' };
    expect(persistableReportIssue(report)).toContain('stopped early');
  });

  it('refuses a skipped slide', () => {
    const report = passingReport(['s1', 's2']);
    report.vision!.slide.s2 = { state: 'skipped', version: 1 };
    report.vision!.verifiedIds = ['s1'];
    report.vision!.skippedIds = ['s2'];
    report.verification = { complete: true, coverage: 0.5, stoppedBy: null };
    report.quality!.pass = false;
    expect(persistableReportIssue(report)).toContain('never inspected');
  });

  it('refuses a slide modified after inspection', () => {
    const report = passingReport();
    report.vision!.slide.s1 = { state: 'stale_modified', version: 2 };
    report.vision!.verifiedIds = [];
    report.vision!.unverifiedIds = ['s1'];
    report.verification = { complete: true, coverage: 0, stoppedBy: null };
    report.quality!.pass = false;
    expect(persistableReportIssue(report)).toContain('changed after inspection');
  });

  it('refuses a self-contradictory report', () => {
    const report = passingReport();
    report.vision!.budget.total = 99;
    expect(persistableReportIssue(report)).toContain('contradicts itself');
  });

  it('refuses nothing at all', () => {
    expect(persistableReportIssue(null)).toContain('no quality report');
  });
});

describe('embedding inside an existing snapshot', () => {
  it('preserves every document field and adds exactly one key', () => {
    const base = snapshot();
    const embedded = embedQualityReport(base, passingReport(), { attachedAt: '2026-01-01T00:00:00.000Z' });
    expect(embedded).not.toBeNull();
    expect(embedded!.title).toBe(base.title);
    expect(embedded!.slides).toEqual(base.slides);
    expect(Object.keys(embedded!).sort()).toEqual([...Object.keys(base), QUALITY_SNAPSHOT_KEY].sort());
    expect((embedded![QUALITY_SNAPSHOT_KEY] as { attachedAt: string }).attachedAt).toBe('2026-01-01T00:00:00.000Z');
  });

  it('stores the fingerprint of the document, not of the envelope', () => {
    const base = snapshot();
    const embedded = embedQualityReport(base, passingReport())!;
    expect((embedded[QUALITY_SNAPSHOT_KEY] as { documentFingerprint: string }).documentFingerprint)
      .toBe(snapshotFingerprint(base));
    expect(snapshotFingerprint(embedded)).toBe(snapshotFingerprint(base));
  });

  it('refuses a non-final report and leaves the snapshot untouched', () => {
    const report = passingReport();
    report.verification = { complete: false, coverage: 0, stoppedBy: null };
    report.quality!.pass = false;
    expect(embedQualityReport(snapshot(), report)).toBeNull();
  });

  it('refuses a non-object snapshot', () => {
    expect(embedQualityReport(null, passingReport())).toBeNull();
    expect(embedQualityReport('not a snapshot', passingReport())).toBeNull();
  });
});

describe('reading persisted evidence', () => {
  it('round-trips the report and matches its document', () => {
    const embedded = embedQualityReport(snapshot(), passingReport())!;
    const read = readPersistedQuality(embedded);
    expect(read).not.toBeNull();
    expect(read!.report.quality?.pass).toBe(true);
    expect(read!.documentFingerprint).toBe(snapshotFingerprint(embedded));
    expect(persistedQualityMatches(embedded)).toBe(true);
  });

  it('returns null for a checkpoint written before this feature (backward compatible)', () => {
    const older = snapshot();
    expect(readPersistedQuality(older)).toBeNull();
    expect(persistedQualityMatches(older)).toBe(false);
  });

  it('returns null for a malformed entry', () => {
    expect(readPersistedQuality({ ...snapshot(), quality: 'not-an-envelope' })).toBeNull();
    expect(readPersistedQuality({ ...snapshot(), quality: { schemaVersion: 99 } })).toBeNull();
  });

  it('detects a document that moved on after attachment', () => {
    const embedded = embedQualityReport(snapshot(), passingReport())!;
    const changed = { ...embedded, title: 'A different deck' };
    expect(persistedQualityMatches(changed)).toBe(false);
    // The report is still readable — it is evidence of the snapshot it describes.
    expect(readPersistedQuality(changed)).not.toBeNull();
  });

  it('does not accept a corrupted stored report', () => {
    const embedded = embedQualityReport(snapshot(), passingReport())!;
    const entry = embedded[QUALITY_SNAPSHOT_KEY] as Record<string, unknown>;
    const corrupted = {
      ...embedded,
      [QUALITY_SNAPSHOT_KEY]: {
        ...entry,
        report: { ...(entry.report as QualityReport), verification: { complete: false } },
      },
    };
    expect(readPersistedQuality(corrupted)).toBeNull();
  });
});

describe('compatibility with the document parser', () => {
  it('never lets the report become document state', () => {
    const doc = createPresentation('Snapshot deck');
    doc.slides = [createSlide('One')];
    const id = doc.slides[0].id;
    const report = passingReport([id]);
    // The report describes the slide ids of this real document.
    const embedded = embedQualityReport(doc, report);
    expect(embedded).not.toBeNull();
    expect(QUALITY_SNAPSHOT_KEY in embedded!).toBe(true);

    const migrated = migratePresentation(embedded);
    expect(QUALITY_SNAPSHOT_KEY in (migrated as unknown as Record<string, unknown>)).toBe(false);
    expect(migrated.slides).toHaveLength(1);
  });

  it('readQuality preserves the non-§10 visual and capture blocks verbatim', () => {
    const report = passingReport() as QualityReport & Record<string, unknown>;
    report.visual = { verdict: 'not-assessed', aestheticScore: null, method: 'deterministic-composition' };
    report.capture = { slidesCaptured: 1, slidesTotal: 1, width: 1280, height: 720, approximate: [], unavailable: [] };

    const read = readQuality(
      JSON.parse(JSON.stringify(report)) as unknown,
    ) as unknown as Record<string, unknown>;
    expect(read.visual).toEqual(report.visual);
    expect(read.capture).toEqual(report.capture);
  });
});
