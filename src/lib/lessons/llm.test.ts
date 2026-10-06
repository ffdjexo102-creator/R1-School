// ─── LLM JSON extraction robustness (the reported failure mode) ────────────
// The reported `[lessons:llm] attempt 1 failed Error: Unbalanced JSON in LLM
// response` happened when a model returned valid JSON whose string values
// contained triple-backtick fences (e.g. a lesson ABOUT markdown/code). The
// old naive /```...```/ split inside those strings and captured a fragment
// that was neither JSON nor balanced. extractJson now only strips a fence when
// the whole response is one fenced block, so inline ``` is treated as content.
import { describe, expect, it } from 'vitest';
import { extractJson } from './llm';

describe('extractJson', () => {
  it('parses a plain JSON object', () => {
    expect(extractJson('{"a": 1, "b": [1, 2, {"c": 3}]}')).toEqual({ a: 1, b: [1, 2, { c: 3 }] });
  });

  it('strips a full markdown fence', () => {
    expect(extractJson('```json\n{"a": 1}\n```')).toEqual({ a: 1 });
    expect(extractJson('```\n{"a": 1}\n```')).toEqual({ a: 1 });
  });

  it('does NOT treat ``` inside a string value as a fence (regression)', () => {
    const raw = JSON.stringify({
      type: 'explanation',
      content: 'Use ```python to fence code, e.g. ```python\nx=1\n```',
      title: 'Code blocks',
    });
    expect(extractJson(raw)).toEqual(JSON.parse(raw));
  });

  it('handles ``` inside a fenced response without corrupting content', () => {
    const raw = JSON.stringify({ content: 'Use ```code``` here' });
    expect(extractJson('```json\n' + raw + '\n```')).toEqual(JSON.parse(raw));
  });

  it('recovers a truncated response instead of throwing', () => {
    const truncated = '{"title":"L","parts":[{"title":"P1","summary":"S"},{"title":"P2","summary":"Abc';
    const out = extractJson(truncated) as { parts: { summary: string }[] };
    expect(out.parts).toHaveLength(2);
    expect(out.parts[1].summary).toBe('Abc');
  });

  it('throws on genuine unbalanced payloads', () => {
    expect(() => extractJson('{"a": }')).toThrow();
  });

  it('extracts JSON followed by prose', () => {
    expect(extractJson('Here is the plan: {"a": 1} — done')).toEqual({ a: 1 });
  });
});
