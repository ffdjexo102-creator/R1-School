import { describe, expect, it } from 'vitest';
import { prepareReferenceContext, type ContextFileInput } from './context';
import { extractCsv } from './extractors/csv';
import { chunkBlocks, withCitations } from './chunking';

describe('prepareReferenceContext', () => {
  it('packages multiple files with citations and tables', () => {
    const csvExtraction = extractCsv(Buffer.from('Q,Rev\nQ1,100'));
    const files: ContextFileInput[] = [
      { fileId: 'f-csv', fileName: 'sales.csv', version: 1, extraction: csvExtraction },
      {
        fileId: 'f-doc',
        fileName: 'notes.docx',
        version: 2,
        extraction: {
          blocks: [{ text: 'The sales team grew revenue in Q1', section: 'Summary' }],
          tables: [],
          images: 0,
          sheets: [],
          warnings: [],
          metadata: {},
        },
      },
    ];
    const pkg = prepareReferenceContext(files, 'sales revenue', { maxTotalTokens: 5000 });
    expect(pkg.chunks.length).toBeGreaterThan(0);
    expect(pkg.chunks.every((c) => c.citation)).toBe(true);
    expect(pkg.tables.length).toBe(1);
    expect(pkg.tables[0].headers).toEqual(['Q', 'Rev']);
    expect(pkg.totalTokens).toBeGreaterThan(0);
    expect(pkg.perFile['f-csv']).toBeGreaterThan(0);
  });

  it('ranks task-relevant chunks first within budget', () => {
    const blocks = [
      { text: 'Cats are wonderful animals', section: 'A' },
      { text: 'Revenue grew 12 percent in Q3', section: 'B' },
      { text: 'Dogs are loyal animals', section: 'C' },
    ];
    const pkg = prepareReferenceContext(
      [{ fileId: 'f1', fileName: 'doc.docx', version: 1, extraction: { blocks, tables: [], images: 0, sheets: [], warnings: [], metadata: {} } }],
      'revenue growth',
      { maxChunksPerFile: 2, maxTotalTokens: 5000 }
    );
    expect(pkg.chunks.length).toBeLessThanOrEqual(2);
    expect(pkg.chunks.map((c) => c.text).join()).toContain('Revenue grew');
  });

  it('enforces the total token budget', () => {
    const blocks = Array.from({ length: 30 }, (_, i) => ({ text: `block ${i} ${'x'.repeat(40)}`, section: null }));
    const pkg = prepareReferenceContext(
      [{ fileId: 'f1', fileName: 'big.docx', version: 1, extraction: { blocks, tables: [], images: 0, sheets: [], warnings: [], metadata: {} } }],
      '',
      { maxChunksPerFile: 60, maxTotalTokens: 200 }
    );
    expect(pkg.totalTokens).toBeLessThanOrEqual(200);
  });

  it('flags empty files', () => {
    const pkg = prepareReferenceContext(
      [{ fileId: 'f-empty', fileName: 'empty.csv', version: 1, extraction: { blocks: [], tables: [], images: 0, sheets: [], warnings: [], metadata: {} } }],
      'anything'
    );
    expect(pkg.chunks).toEqual([]);
    expect(pkg.emptyFiles).toEqual(['f-empty']);
  });

  it('chunks preserve page provenance end-to-end (context level)', () => {
    const chunks = withCitations(chunkBlocks([{ text: 'page two text', page: 2 }]), 'f2');
    expect(chunks[0].citation).toContain('p.2');
  });
});
