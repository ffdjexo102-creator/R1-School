import { describe, expect, it } from 'vitest';
import { normalizeMathMarkdown } from './normalize-math';

describe('normalizeMathMarkdown', () => {
  it('converts display \\[...\\] and inline \\(...\\) to dollar delimiters', () => {
    const input = 'Solve \\( x^2 - 5x + 6 = 0 \\):\n\\[\nx = \\frac{5 \\pm \\sqrt{25 - 24}}{2}\n\\]';
    const out = normalizeMathMarkdown(input);
    expect(out).toContain('$x^2 - 5x + 6 = 0$');
    expect(out).toContain('\n$$\nx = \\frac{5 \\pm \\sqrt{25 - 24}}{2}\n$$\n');
  });

  it('never alters fenced code blocks or inline code containing LaTeX delimiters', () => {
    const input = 'Code: `\\[a + b\\]`\n```tex\n\\[x = y\\]\n\\(a = b\\)\n```\nReal math: \\( E = mc^2 \\)';
    const out = normalizeMathMarkdown(input);
    expect(out).toContain('`\\[a + b\\]`');
    expect(out).toContain('```tex\n\\[x = y\\]\n\\(a = b\\)\n```');
    expect(out).toContain('$E = mc^2$');
  });

  it('handles unclosed trailing \\[ during live token streaming', () => {
    const partial = 'Step 1:\n\\[\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}';
    const out = normalizeMathMarkdown(partial);
    expect(out).toContain('$$\n\\int_0^1 x^2 \\, dx = \\frac{1}{3}\n$$');
  });
});
