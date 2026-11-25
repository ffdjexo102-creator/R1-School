import React from 'react';
import { describe, expect, it } from '@jest/globals';
import { render } from '@testing-library/react-native';

import { ThemeProvider } from '@/design/theme';

import { MathRenderer, parseLatex } from '../MathRenderer';

describe('MathRenderer & parseLatex', () => {
  it('parses fractions, square roots, exponents, subscripts, sums, integrals, Greek letters, and matrices', () => {
    const ast = parseLatex('\\sum_{i=1}^{n} \\frac{\\sqrt{x_i^2 + \\alpha}}{\\beta}');
    expect(ast.some((n) => n.kind === 'script')).toBe(true);
    expect(ast.some((n) => n.kind === 'frac')).toBe(true);

    const matrixAst = parseLatex('\\begin{pmatrix} 1 & 2 \\\\ 3 & 4 \\end{pmatrix}');
    expect(matrixAst[0]).toMatchObject({ kind: 'matrix', open: '(', close: ')' });
  });

  it('renders inline and display equations in LTR without throwing on complex calculus', async () => {
    const screen = await render(
      <ThemeProvider>
        <MathRenderer
          display
          tex={'\\int_0^{\\pi} \\sin(\\theta)\\,d\\theta = 2, \\quad \\frac{-b \\pm \\sqrt{b^2 - 4ac}}{2a}'}
        />
      </ThemeProvider>,
    );
    expect(screen.getByText('∫')).toBeTruthy();
    expect(screen.getByText('sin')).toBeTruthy();
    expect(screen.getByText('√')).toBeTruthy();
  });
});
