import { describe, expect, it } from 'vitest';
import { searchFiles, searchChunks } from './search';
import { chunkBlocks, withCitations } from './chunking';
import type { R1File } from './types';

function fakeFile(id: string, name: string, kind: R1File['kind'] = 'document', deleted = false): R1File {
  return {
    id,
    ownerId: 'u1',
    originalName: name,
    sanitizedName: name,
    mimeType: 'application/pdf',
    extension: 'pdf',
    kind,
    sizeBytes: 100,
    bucket: 'r1-files',
    objectKey: `u1/${id}/v1/${name}`,
    currentVersion: 1,
    processingStatus: 'ready',
    processingError: null,
    sha256: null,
    createdAt: '2026-11-07T00:00:00Z',
    updatedAt: '2026-11-07T00:00:00Z',
    deletedAt: deleted ? '2026-11-07T00:00:00Z' : null,
  };
}

describe('searchFiles', () => {
  const files = [
    fakeFile('1', 'Quarterly Report.pdf'),
    fakeFile('2', 'Annual budget spreadsheet.xlsx', 'spreadsheet'),
    fakeFile('3', 'Report figures.png', 'image'),
    fakeFile('4', 'Old Report.pdf', 'document', true),
  ];

  it('ranks filename matches, best first', () => {
    const hits = searchFiles(files, { query: 'report' });
    expect(hits.length).toBe(2); // id 2 has no "report", id 4 excluded (deleted)
    expect(hits[0].file.id).toBe('3'); // starts-with wins
    expect(hits[0].score).toBeGreaterThanOrEqual(hits[1].score);
  });

  it('exact match scores 100', () => {
    const hits = searchFiles(files, { query: 'Quarterly Report.pdf' });
    expect(hits[0].score).toBe(100);
  });

  it('filters by kind and excludes deleted by default', () => {
    expect(searchFiles(files, { kind: 'image' }).map((h) => h.file.id)).toEqual(['3']);
    expect(searchFiles(files, { includeDeleted: true }).length).toBe(4);
    expect(searchFiles(files, {}).length).toBe(3);
  });

  it('no query returns all (unranked)', () => {
    expect(searchFiles(files, { query: '' }).length).toBe(3);
    expect(searchFiles(files, { query: 'zzz-no-match' })).toEqual([]);
  });
});

describe('searchChunks', () => {
  const chunks = withCitations(
    chunkBlocks(
      [
        { text: 'The quick brown fox jumps over the lazy dog', page: 1 },
        { text: 'Quarterly sales grew by twelve percent', page: 2 },
      ],
      { chunkChars: 500 }
    ),
    'f1'
  );

  it('finds literal matches with citations', () => {
    const hits = searchChunks(chunks, 'sales');
    expect(hits.length).toBe(1);
    expect(hits[0].citation).toContain('f1');
    expect(hits[0].text).toContain('sales');
  });

  it('matches by token when phrase absent', () => {
    const hits = searchChunks(chunks, 'quick fox');
    expect(hits.length).toBeGreaterThan(0);
  });

  it('returns empty for no query / no match', () => {
    expect(searchChunks(chunks, '')).toEqual([]);
    expect(searchChunks(chunks, 'zzz-no-match-zzz')).toEqual([]);
  });

  it('bounds results', () => {
    expect(searchChunks(chunks, 'e', 500).length).toBeLessThanOrEqual(50);
  });
});
