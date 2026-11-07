import { describe, expect, it } from 'vitest';
import { prepareDocumentForPresentation } from './doc-bridge';
import { extractCsv } from './extractors/csv';
import { detectColumnTypes } from './extractors/csv';
import { applyRange, resolveChartData, resolveScatterPoints, validateChartSource } from './charts';
import type { SheetTable } from './extractors/types';

describe('prepareDocumentForPresentation', () => {
  it('groups sections into slides and writes an agent intent', () => {
    const extraction = extractCsv(Buffer.from('Quarter,Revenue\nQ1,100'));
    const prepared = prepareDocumentForPresentation(
      {
        ...extraction,
        blocks: [
          { text: 'Intro\nWelcome to the quarter.', section: 'Intro' },
          { text: 'Details\nRevenue grew.', section: 'Details' },
        ],
      } as any,
      { fileName: 'quarterly-report.pdf' }
    );
    expect(prepared.title).toBe('quarterly report');
    expect(prepared.slides.map((s) => s.title)).toEqual(['Intro', 'Details']);
    expect(prepared.intent).toContain('quarterly-report.pdf');
    expect(prepared.taskQuery).toBe('quarterly report');
  });

  it('caps slides and bullets', () => {
    const blocks = Array.from({ length: 30 }, (_, i) => ({ text: `line ${i}`, section: `Section ${i}` }));
    const prepared = prepareDocumentForPresentation(
      { blocks, tables: [], images: 0, sheets: [], warnings: [], metadata: {} } as any,
      { fileName: 'a.docx', slideCount: 50 }
    );
    expect(prepared.slides.length).toBeLessThanOrEqual(20);
  });

  it('warns when no sections exist', () => {
    const prepared = prepareDocumentForPresentation(
      { blocks: [], tables: [], images: 0, sheets: [], warnings: [], metadata: {} } as any,
      { fileName: 'empty.pdf' }
    );
    expect(prepared.warnings.join()).toMatch(/No structured sections/i);
  });
});

describe('chart source + resolver', () => {
  const table: SheetTable = {
    sheetName: 'Sales',
    headers: ['Quarter', 'Revenue', 'Cost'],
    rows: [
      ['Q1', 100, 80],
      ['Q2', 112, 90],
      ['Q3', null, 95],
    ],
    columnTypes: ['string', 'number', 'number'],
  };

  it('validates sources (labels, numeric columns, pie rules)', () => {
    expect(validateChartSource(table, { fileId: 'f', sheetName: 'Sales', labelColumn: 0, valueColumns: [1] }).ok).toBe(true);
    expect(validateChartSource(table, { fileId: 'f', sheetName: 'Sales', labelColumn: 0, valueColumns: [0] }).ok).toBe(false); // label col
    expect(validateChartSource(table, { fileId: 'f', sheetName: 'Sales', labelColumn: 9, valueColumns: [1] }).ok).toBe(false);
  });

  it('resolves chart-data with missing values as null', () => {
    const r = resolveChartData(table, { fileId: 'f', sheetName: 'Sales', labelColumn: 0, valueColumns: [1, 2], stacked: true }, 'bar');
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.data.labels).toEqual(['Q1', 'Q2', 'Q3']);
    expect(r.data.series[0].values).toEqual([100, 112, null]);
    expect(r.data.stacked).toBe(true);
  });

  it('applies row range windows', () => {
    expect(applyRange(table.rows, 1, 1).length).toBe(1);
    expect(applyRange(table.rows, 0, 0)[0][1]).toBe(100);
  });

  it('rejects pie with two series or negative values', () => {
    const two = resolveChartData(table, { fileId: 'f', sheetName: 'Sales', labelColumn: 0, valueColumns: [1, 2] }, 'pie');
    expect(two.ok).toBe(false);
    const neg: SheetTable = { ...table, rows: [['Q1', -5, 1]] };
    expect(resolveChartData(neg, { fileId: 'f', sheetName: 'Sales', labelColumn: 0, valueColumns: [1] }, 'pie').ok).toBe(false);
  });

  it('resolves scatter points from numeric pairs only', () => {
    const r = resolveScatterPoints(table, 1, 2);
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    expect(r.points).toEqual([
      { x: 100, y: 80, label: 'Q1' },
      { x: 112, y: 90, label: 'Q2' },
    ]); // Q3 skipped (missing x)
  });

  it('detects column types for refresh', () => {
    expect(detectColumnTypes([['a', 1], ['b', null]])).toEqual(['string', 'number']);
  });
});
