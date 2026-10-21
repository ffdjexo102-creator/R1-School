// ─── JSON escape repair: LaTeX/code/path corruption regression tests ────────
// The production failure was `[lessons:llm] SyntaxError: Bad escaped character
// in JSON` — models write lesson content with RAW backslashes (LaTeX \frac,
// \sqrt, \alpha, Windows paths, code). \sqrt-style sequences throw;
// \frac-style sequences parse "successfully" but silently corrupt the lesson
// (form feed + "rac"). Both must come back as the real content, and already
// valid content must pass through unchanged.
import { describe, expect, it } from 'vitest';
import { extractJson } from './llm';
import { repairJsonText } from './json-repair';

/**
 * Build the RAW model text for a minimal lesson part whose formula content is
 * `content`. Every string in this test file is written byte-for-byte the way
 * the model would emit it (raw single backslashes), NOT as valid JSON.
 */
function rawPart(content: string): string {
  return '{"partNumber":3,"partTitle":"Test part","summary":"s","sections":[{"type":"formula","title":"Formula","content":"' + content + '"}]}';
}

describe('repairJsonText', () => {
  it('doubles invalid escapes (\\sqrt, \\alpha, C:\\Users) without touching the content', () => {
    expect(repairJsonText('"$\\sqrt{x} + \\alpha$"')).toBe('"$\\\\sqrt{x} + \\\\alpha$"');
    expect(repairJsonText('"C:\\Users\\you\\docs"')).toBe('"C:\\\\Users\\\\you\\\\docs"');
  });

  it('doubles valid-but-misused escape letters when they name LaTeX commands', () => {
    // \frac parses as form-feed+"rac", \theta as tab+"heta": silent corruption.
    // (Enclosed in quotes: repair only operates inside JSON string values.)
    expect(repairJsonText('"$\\frac{a}{b} = \\theta_1 + \\nu$"')).toBe(
      '"$\\\\frac{a}{b} = \\\\theta_1 + \\\\nu$"',
    );
  });

  it('keeps genuine \\n escapes and pre-escaped backslashes untouched', () => {
    const genuine = '"line one\\nNext item\\n2. \\\\frac stays"';
    expect(repairJsonText(genuine)).toBe(genuine);
  });

  it('escapes literal control characters (raw newlines/tabs inside a string)', () => {
    expect(repairJsonText('"first line\nsecond\tindented"')).toBe('"first line\\nsecond\\tindented"');
  });

  it('path mode: an entire Windows path keeps every segment verbatim', () => {
    expect(repairJsonText('"C:\\Users\\student\\r1\\report.txt"')).toBe(
      '"C:\\\\Users\\\\student\\\\r1\\\\report.txt"',
    );
    // Already-escaped segments are not re-expanded.
    expect(repairJsonText('"C:\\\\Temp\\\\logs"')).toBe('"C:\\\\Temp\\\\logs"');
    // Path mode ends at whitespace — later backslashes use the normal rules.
    expect(repairJsonText('"C:\\Temp and $\\theta$ here"')).toBe(
      '"C:\\\\Temp and $\\\\theta$ here"',
    );
  });

  it('keeps real \\uXXXX escapes and repairs bare \\uparrow', () => {
    expect(repairJsonText('"caf\\u00e9"')).toBe('"caf\\u00e9"');
    expect(repairJsonText('"$\\uparrow$"')).toBe('"$\\\\uparrow$"');
  });
});

describe('extractJson — raw LaTeX backslashes (the production failure)', () => {
  it('parses \\sqrt / \\alpha / \\int / \\neq that break JSON.parse', () => {
    const out = extractJson(rawPart('$\\sqrt{x} + \\alpha y \\int dx \\neq 1$')) as {
      sections: { content: string }[];
    };
    expect(out.sections[0].content).toBe('$\\sqrt{x} + \\alpha y \\int dx \\neq 1$');
  });

  it('parses \\frac / \\theta / \\beta / \\nu that would SILENTLY corrupt content', () => {
    const raw = rawPart('$\\frac{a}{b} \\theta! \\beta_1 \\nu$');
    expect(() => JSON.parse(raw)).not.toThrow(); // corruption happens silently
    const out = extractJson(raw) as { sections: { content: string }[] };
    expect(out.sections[0].content).toBe('$\\frac{a}{b} \\theta! \\beta_1 \\nu$');
  });

  it('recovers a full calculus part where every LaTeX backslash is raw', () => {
    const intended = 'Entering \\(x_0\\): describe $\\frac{d}{dx}$, then $\\lim_{h \\to 0}\\frac{f(x+h)-f(x)}{h}$, Windows path C:\\Temp.';
    const raw = rawPart(intended);
    const out = extractJson(raw) as { sections: { content: string }[] };
    expect(out.sections[0].content).toBe(intended);
  });

  it('handles fenced JSON with raw LaTeX inside', () => {
    const inner = rawPart('$\\alpha\\beta$');
    const out = extractJson('```json\n' + inner + '\n```') as { sections: { content: string }[] };
    expect(out.sections[0].content).toBe('$\\alpha\\beta$');
  });
});

describe('extractJson — quotes, Unicode, multilingual, code stays intact', () => {
  it('keeps quotes, Arabic, French, and fenced code exactly as the model wrote them', () => {
    // Raw model bytes: the model escapes quotes properly but not backslashes,
    // and emits LITERAL newlines inside long content (also repaired).
    const rawModelText = rawPart(
      'En français: « dérivée ». بالعربية: القيمة. She said \\"bonjour\\". Code:\n'
      + '```python\nx = 1  # plain line\n``` Entering at C:\\Users\\you.',
    );
    const out = extractJson(rawModelText) as { sections: { content: string }[] };
    expect(out.sections[0].content).toBe(
      'En français: « dérivée ». بالعربية: القيمة. She said "bonjour". Code:\n'
      + '```python\nx = 1  # plain line\n``` Entering at C:\\Users\\you.',
    );
  });

  it('does not double-strip already-valid responses (no behavior change for good JSON)', () => {
    const good = '{"title":"T","subject":"S","parts":[{"title":"A","summary":"B"},{"title":"C","summary":"D"}]}';
    expect(extractJson(good)).toEqual(JSON.parse(good));
  });
});

describe('extractJson — truncated response with raw LaTeX', () => {
  it('closes the truncated payload and repairs the escapes it can still see', () => {
    const truncated = '{"sections":[{"type":"formula","title":"F","content":"$\\sqrt{x} + \\alpha';
    const out = extractJson(truncated) as { sections: { type: string; content: string }[] };
    expect(out.sections[0].type).toBe('formula');
    expect(out.sections[0].content).toBe('$\\sqrt{x} + \\alpha');
  });
});
