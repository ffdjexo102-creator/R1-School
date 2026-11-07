import { describe, expect, it } from 'vitest';
import { extractCsv } from './csv';
import { extractSvg } from './svg';
import { extractDocx } from './docx';
import { extractXlsx } from './xlsx';
import { extractPdf } from './pdf';
import { extractFile } from './index';
import { CSV_SAMPLE, SVG_SAMPLE, makeDocx, makePdf, makeXlsx } from './fixtures';

describe('extractCsv', () => {
  it('parses quoted fields, missing values, and types', () => {
    const out = extractCsv(Buffer.from(CSV_SAMPLE));
    expect(out.sheets).toEqual(['Sheet1']);
    const t = out.tables[0];
    expect(t.headers).toEqual(['Quarter', 'Revenue']);
    expect(t.rows.length).toBe(4);
    expect(t.rows[0][1]).toBe(100);
    expect(t.rows[1][1]).toBe('1,200'); // quoted comma → string, not 1200
    expect(t.rows[2][1]).toBeNull(); // missing value
    expect(t.rows[3][1]).toBe(125);
    expect(t.columnTypes[1]).toBe('string'); // mixed number + '1,200' text → string
  });

  it('warns on empty input', () => {
    expect(extractCsv(Buffer.from('')).warnings.join()).toMatch(/no rows/i);
  });
});

describe('extractSvg', () => {
  it('extracts title, desc, and text nodes', () => {
    const out = extractSvg(Buffer.from(SVG_SAMPLE));
    const text = out.blocks.map((b) => b.text).join('\n');
    expect(text).toContain('Quarterly chart');
    expect(text).toContain('Revenue by quarter');
    expect(text).toContain('Q1 growth');
  });
});

describe('extractXlsx (real workbook)', () => {
  it('lists sheets and reads typed tables', () => {
    const out = extractXlsx(makeXlsx());
    expect(out.sheets).toEqual(['Sales']);
    const t = out.tables[0];
    expect(t.headers).toEqual(['Quarter', 'Revenue']);
    expect(t.rows[0]).toEqual(['Q1', 100]);
    expect(t.rows[2][1]).toBeNull();
    expect(t.columnTypes).toEqual(['string', 'number']);
  });
});

describe('extractDocx (real DOCX bytes)', () => {
  it('extracts headings as sections and tables', async () => {
    const out = await extractDocx(makeDocx());
    const text = out.blocks.map((b) => b.text).join('\n');
    expect(text).toContain('Quarterly Performance');
    expect(text).toContain('Revenue grew twelve percent');
    const section = out.blocks.find((b) => b.section === 'Quarterly Performance');
    expect(section).toBeTruthy();
    expect(out.tables[0].headers).toEqual(['Revenue', 'Growth']);
    expect(out.tables[0].rows[0]).toEqual(['100', '12%']);
  });
});

describe('extractPdf (real PDF bytes)', () => {
  it('extracts per-page text', async () => {
    const out = await extractPdf(makePdf());
    const text = out.blocks.map((b) => b.text).join(' ');
    expect(text).toContain('Quarterly Report');
    expect(out.metadata.pages).toBe(1);
  });
});

describe('extractFile dispatcher', () => {
  it('routes by MIME', async () => {
    const csv = await extractFile(Buffer.from(CSV_SAMPLE), 'text/csv');
    expect(csv.ok).toBe(true);
    const bad = await extractFile(Buffer.from('x'), 'application/unknown');
    expect(bad.ok).toBe(false);
  });

  it('reports image dimensions for PNG', async () => {
    const png = Buffer.alloc(33);
    png.writeUInt32BE(0x89504e47, 0);
    png.writeUInt32BE(800, 16);
    png.writeUInt32BE(600, 20);
    const out = await extractFile(png, 'image/png');
    expect(out.ok).toBe(true);
    if (out.ok) expect(out.extraction.metadata).toMatchObject({ width: 800, height: 600 });
  });
});
