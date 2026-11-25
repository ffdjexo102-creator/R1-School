/**
 * AssistantMarkdown tests — blocks, inline styling, fenced code copy, and RTL/streaming resilience.
 */

import React from 'react';
import { describe, expect, it, jest } from '@jest/globals';
import { fireEvent, render } from '@testing-library/react-native';
import * as Clipboard from 'expo-clipboard';

import { ThemeProvider } from '@/design/theme';
import { I18nProvider } from '@/lib/i18n/provider';

import { AssistantMarkdown, parseMarkdownBlocks, tokenizeInline } from '../AssistantMarkdown';

function Providers({ children }: { children: React.ReactNode }) {
  return (
    <ThemeProvider>
      <I18nProvider>{children}</I18nProvider>
    </ThemeProvider>
  );
}

describe('parseMarkdownBlocks', () => {
  it('parses headings, lists, blockquotes, tables, and unclosed streaming fences safely', () => {
    const sample = [
      '# Thermodynamics',
      '',
      'Here is **important** `E = mc^2` context:',
      '',
      '- First item',
      '- Second item',
      '',
      '> Key insight',
      '',
      '| Law | Name |',
      '| --- | --- |',
      '| 1st | Conservation |',
      '',
      '```python',
      'def solve():',
      '    return 42',
    ].join('\n');

    const blocks = parseMarkdownBlocks(sample);
    expect(blocks.map((b) => b.kind)).toEqual([
      'heading',
      'paragraph',
      'list',
      'quote',
      'table',
      'code',
    ]);
    const code = blocks[5];
    expect(code.kind === 'code' && code.language).toBe('python');
    expect(code.kind === 'code' && code.code).toContain('return 42');
  });

  it('tokenizes inline bold, italic, code, and links without losing text', () => {
    const tokens = tokenizeInline('Read **Gauss** and *Faraday* via `V=IR` on [Wiki](https://example.com).');
    expect(tokens.map((t) => t.kind)).toEqual([
      'text',
      'bold',
      'text',
      'italic',
      'text',
      'code',
      'text',
      'link',
      'text',
    ]);
  });
});

describe('AssistantMarkdown component', () => {
  it('renders formatted markdown and copies code snippets', async () => {
    const md = [
      '## Quick Answer',
      '',
      'Use **Ohm’s law** (`V = I * R`):',
      '',
      '```ts',
      'const voltage = 12;',
      '```',
      '',
      '1. Measure current',
      '2. Multiply by resistance',
    ].join('\n');

    const { getByText, getByLabelText } = await render(
      <Providers>
        <AssistantMarkdown content={md} />
      </Providers>,
    );

    expect(getByText('Quick Answer')).toBeTruthy();
    expect(getByText('Ohm’s law')).toBeTruthy();
    expect(getByText('const voltage = 12;')).toBeTruthy();
    expect(getByText('ts')).toBeTruthy();

    await fireEvent.press(getByLabelText('Copy code'));
    expect(jest.mocked(Clipboard.setStringAsync)).toHaveBeenCalledWith('const voltage = 12;');
  });

  it('parses block and inline LaTeX math while leaving currency amounts untouched', async () => {
    const md = [
      'Price is $10 and $20, while $x^2 + y^2 = r^2$ or \\(\\alpha + \\beta\\).',
      '',
      '$$\\frac{a}{b} = \\sqrt{c}$$',
    ].join('\n');
    const blocks = parseMarkdownBlocks(md);
    expect(blocks.map((b) => b.kind)).toEqual(['paragraph', 'math']);

    const inlineTokens = tokenizeInline(
      'Price is $10 and $20, while $x^2 + y^2 = r^2$ or \\(\\alpha + \\beta\\).',
    );
    expect(inlineTokens.filter((t) => t.kind === 'math')).toHaveLength(2);
    expect(inlineTokens.some((t) => t.kind === 'text' && t.text.includes('$10 and $20'))).toBe(true);

    const { getByText } = await render(
      <Providers>
        <AssistantMarkdown content={md} />
      </Providers>,
    );
    expect(getByText('√')).toBeTruthy();
  });
});
