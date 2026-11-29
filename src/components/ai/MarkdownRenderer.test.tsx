// @vitest-environment jsdom
import { describe, expect, it } from 'vitest';
import { render } from '@testing-library/react';
import { MarkdownRenderer } from './MarkdownRenderer';

describe('MarkdownRenderer KaTeX support', () => {
  it('renders inline and display equations including fractions, roots, integrals, and matrices', () => {
    const md = [
      'Quadratic solution \\( x = \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a} \\).',
      '',
      '\\[',
      '\\int_0^{\\infty} e^{-x^2}\\,dx = \\frac{\\sqrt{\\pi}}{2}, \\quad A = \\begin{pmatrix} \\alpha & \\beta \\\\ \\gamma & \\theta \\end{pmatrix}',
      '\\]',
    ].join('\n');

    const { container } = render(<MarkdownRenderer content={md} />);
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.katex-display')).toBeTruthy();
    const htmlText = Array.from(container.querySelectorAll('.katex-html'))
      .map((el) => el.textContent ?? '')
      .join(' ');
    expect(htmlText.length).toBeGreaterThan(0);
    expect(htmlText).not.toContain('\\frac');
    expect(container.querySelectorAll('.katex-error')).toHaveLength(0);
  });

  it('keeps Arabic RTL prose direction while rendering KaTeX equations cleanly', () => {
    const md = [
      'احسب قيمة التكامل والمجموع التالي:',
      '',
      '$$\\sum_{k=1}^{n} k^2 = \\frac{n(n+1)(2n+1)}{6}$$',
    ].join('\n');

    const { container } = render(<MarkdownRenderer content={md} language="ar" />);
    const root = container.firstElementChild as HTMLElement;
    expect(root.getAttribute('dir')).toBe('rtl');
    expect(container.querySelector('.katex-display')).toBeTruthy();
    expect(container.querySelector('.katex')).toBeTruthy();
  });

  it('does not crash when streaming incomplete LaTeX', () => {
    const partial = 'Step 1:\n\\[\n\\frac{a + b';
    const { container } = render(<MarkdownRenderer content={partial} />);
    expect(container.textContent?.length).toBeGreaterThan(0);
  });

  it('renders superscripts, subscripts, large operators, math symbols, and nested expressions cleanly', () => {
    const md = [
      'Quantifiers and sets: $\\forall x \\in \\mathbb{R},\\ \\exists n \\ge 1 : a_{i,j}^{2n+1} \\le \\infty$.',
      '',
      '$$\\lim_{N \\to \\infty} \\prod_{k=1}^{N} \\left(1 + \\frac{\\Delta x_k}{k^2 + \\Omega_0}\\right) = \\sum_{m=0}^{\\infty} \\frac{\\lambda^m}{m!}$$',
    ].join('\n');

    const { container } = render(<MarkdownRenderer content={md} />);
    expect(container.querySelectorAll('.katex').length).toBeGreaterThanOrEqual(2);
    expect(container.querySelector('.katex-display')).toBeTruthy();
    expect(container.querySelectorAll('.katex-error')).toHaveLength(0);
  });
});
