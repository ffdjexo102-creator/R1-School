import { describe, expect, it } from 'vitest';
import {
  DEFAULT_SEARCH_OPTIONS,
  SEARCH_LIMITS,
  offsetToPosition,
  replaceAllInContent,
  replaceMatch,
  resolveBuffer,
  searchContent,
  type ContentMatch,
  type SearchOptions,
} from './search';

/** Narrow the discriminated union — throws on engine errors like a real caller would. */
function expectMatches(result: ContentMatch[] | { error: string }): ContentMatch[] {
  if ('error' in result) throw new Error(result.error);
  return result;
}

const opts = (patch: Partial<SearchOptions> = {}): SearchOptions => ({
  ...DEFAULT_SEARCH_OPTIONS,
  query: 'hello',
  ...patch,
});

describe('searchContent — plain text', () => {
  const content = 'Hello world\nsay hello to hello people\nnope\nHELLO.';

  it('finds every occurrence case-insensitively by default', () => {
    const m = expectMatches(searchContent(content, opts()));
    expect(m.length).toBe(4);
    expect(m[0]).toMatchObject({ line: 1, column: 1, length: 5 });
    expect(m[1]).toMatchObject({ line: 2, column: 5 });
    expect(m[2]).toMatchObject({ line: 2, column: 14 });
    expect(m[3]).toMatchObject({ line: 4, column: 1 });
  });

  it('honors case sensitivity', () => {
    // Lowercase 'hello' exists twice on line 2; capitalized forms don't match.
    const m = expectMatches(searchContent(content, opts({ caseSensitive: true })));
    expect(m.map((x) => x.line)).toEqual([2, 2]);
  });

  it('computes columns per line, not absolute offsets', () => {
    const m = expectMatches(searchContent('one two two', opts({ query: 'two' })));
    expect(m[0].column).toBe(5);
    expect(m[1].column).toBe(9);
  });

  it('returns zero matches for missing terms without error', () => {
    expect(expectMatches(searchContent('nothing here', opts()))).toEqual([]);
  });

  it('reports an error for empty queries', () => {
    const result = searchContent('x', opts({ query: '' }));
    expect('error' in result).toBe(true);
  });

  it('caps matches per file at the configured limit', () => {
    const content = Array.from(
      { length: SEARCH_LIMITS.maxMatchesPerFile + 10 },
      () => 'hello'
    ).join('\n');
    expect(expectMatches(searchContent(content, opts())).length).toBe(
      SEARCH_LIMITS.maxMatchesPerFile
    );
  });
});

describe('searchContent — whole word & regex', () => {
  const content = 'cat category concatenate cat';

  it('whole word matches standalone occurrences only', () => {
    const m = expectMatches(searchContent(content, opts({ query: 'cat', wholeWord: true })));
    expect(m.map((x) => x.column)).toEqual([1, 26]);
  });

  it('supports regex queries', () => {
    const m = expectMatches(
      searchContent('foo123 bar456', opts({ query: '\\d+', regex: true }))
    );
    expect(m.map((x) => ({ column: x.column, length: x.length }))).toEqual([
      { column: 4, length: 3 },
      { column: 11, length: 3 },
    ]);
  });

  it('rejects invalid regex with a helpful error', () => {
    const result = searchContent('x', opts({ query: '([unclosed', regex: true }));
    expect('error' in result).toBe(true);
  });
});

describe('offsetToPosition', () => {
  it('handles multiline content and 1-based coordinates', () => {
    const content = 'ab\ncde\nf';
    expect(offsetToPosition(content, 0)).toEqual({ line: 1, column: 1 });
    expect(offsetToPosition(content, 3)).toEqual({ line: 2, column: 1 });
    expect(offsetToPosition(content, 5)).toEqual({ line: 2, column: 3 });
    expect(offsetToPosition(content, 7)).toEqual({ line: 3, column: 1 });
  });
});

describe('replaceMatch', () => {
  const content = 'alpha beta gamma beta';

  it('replaces exactly one occurrence at the given position', () => {
    const outcome = replaceMatch(content, { line: 1, column: 7 }, opts({ query: 'beta' }), 'BETA');
    if ('error' in outcome) throw new Error(outcome.error);
    expect(outcome.content).toBe('alpha BETA gamma beta');
    expect(outcome.replacements).toBe(1);
  });

  it('preserves sibling matches', () => {
    const outcome = replaceMatch(
      content,
      { line: 1, column: 18 },
      opts({ query: 'beta' }),
      'delta'
    );
    if ('error' in outcome) throw new Error(outcome.error);
    expect(outcome.content).toBe('alpha beta gamma delta');
  });

  it('fails cleanly when the target match no longer exists', () => {
    const outcome = replaceMatch(content, { line: 9, column: 99 }, opts({ query: 'beta' }), 'x');
    expect('error' in outcome).toBe(true);
  });
});

describe('replaceAllInContent', () => {
  it('replaces all occurrences and reports the count', () => {
    const outcome = replaceAllInContent('a-b-a-c-a', opts({ query: 'a' }), 'X');
    if ('error' in outcome) throw new Error(outcome.error);
    expect(outcome.content).toBe('X-b-X-c-X');
    expect(outcome.replacements).toBe(3);
  });

  it('is a no-op with zero matches', () => {
    const outcome = replaceAllInContent('abc', opts(), 'X');
    if ('error' in outcome) throw new Error(outcome.error);
    expect(outcome.content).toBe('abc');
    expect(outcome.replacements).toBe(0);
  });

  it('handles multi-line replacements deterministically', () => {
    const content = 'keep <div>\n</div> keep';
    const outcome = replaceAllInContent(content, opts({ query: '<div>' }), '');
    if ('error' in outcome) throw new Error(outcome.error);
    expect(outcome.content).toContain('</div>');
    expect(outcome.content).not.toContain('<div>');
  });
});

describe('resolveBuffer — dirty-buffer priority seam', () => {
  it('prefers the open tab content even when dirty differs from disk', () => {
    expect(resolveBuffer('user edits', 'saved content')).toBe('user edits');
  });

  it('falls back to repository content when the file is not open', () => {
    expect(resolveBuffer(null, 'saved content')).toBe('saved content');
  });

  it('treats an empty open buffer as authoritative', () => {
    // An intentionally emptied buffer must win over stale repository content.
    expect(resolveBuffer('', 'saved')).toBe('');
  });

  it('returns null when neither source has content', () => {
    expect(resolveBuffer(undefined, null)).toBeNull();
  });
});
