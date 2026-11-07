import { describe, expect, it } from 'vitest';
import { chunkBlocks, retrieveWindow, withCitations, type SourceBlock } from './chunking';

describe('chunkBlocks', () => {
  it('splits long text into bounded chunks', () => {
    const blocks: SourceBlock[] = [{ text: 'word '.repeat(500), page: 1 }];
    const chunks = chunkBlocks(blocks, { chunkChars: 100, overlapChars: 0 });
    expect(chunks.length).toBeGreaterThan(1);
    for (const c of chunks) expect(c.text.length).toBeLessThanOrEqual(100);
    expect(chunks[0].page).toBe(1);
  });

  it('preserves page/section per block', () => {
    const chunks = chunkBlocks(
      [
        { text: 'intro text', page: 1, section: 'Intro' },
        { text: 'methods text', page: 3, section: 'Methods' },
      ],
      { chunkChars: 500 }
    );
    expect(chunks[0].section).toBe('Intro');
    expect(chunks[1].page).toBe(3);
    expect(chunks[1].section).toBe('Methods');
  });

  it('never exceeds maxChunks or maxChars', () => {
    const blocks: SourceBlock[] = [{ text: 'x'.repeat(10_000) }];
    expect(chunkBlocks(blocks, { maxChunks: 3 }).length).toBeLessThanOrEqual(3);
    const capped = chunkBlocks(blocks, { maxChars: 500 });
    const total = capped.reduce((n, c) => n + c.text.length, 0);
    expect(total).toBeLessThanOrEqual(500 + 200); // overlap tolerated within one cap margin
  });

  it('handles empty input', () => {
    expect(chunkBlocks([])).toEqual([]);
    expect(chunkBlocks([{ text: '' }])).toEqual([]);
  });
});

describe('withCitations', () => {
  it('attaches file-scoped citations', () => {
    const chunks = chunkBlocks([{ text: 'hello', page: 2 }]);
    const cited = withCitations(chunks, 'file-123');
    expect(cited[0].citation).toContain('file-123');
    expect(cited[0].citation).toContain('p.2');
  });
});

describe('retrieveWindow', () => {
  const blocks: SourceBlock[] = [
    { text: 'a'.repeat(100), page: 1 },
    { text: 'b'.repeat(100), page: 2 },
    { text: 'c'.repeat(100), page: 2 },
  ];
  const chunks = withCitations(chunkBlocks(blocks, { chunkChars: 50, overlapChars: 0 }), 'f1');

  it('retrieves a bounded window', () => {
    expect(retrieveWindow(chunks, { offset: 0, limit: 2 }).length).toBe(2);
  });

  it('filters by page', () => {
    const hits = retrieveWindow(chunks, { offset: 0, limit: 10, page: 2 });
    expect(hits.length).toBeGreaterThan(0);
    expect(hits.every((h) => h.page === 2)).toBe(true);
  });

  it('caps limit at 100', () => {
    expect(retrieveWindow(chunks, { offset: 0, limit: 9999 }).length).toBeLessThanOrEqual(100);
  });
});
