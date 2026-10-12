'use client';

/**
 * R1 University — Quick Note math / physics symbol catalog.
 *
 * Input strategy: single symbols insert as plain characters (fast
 * note-taking); anything structural — fractions, roots, sums, integrals,
 * super/subscripts, vectors — inserts a LaTeX snippet. The note preview
 * reuses the existing R1 rendering stack (remark-math + rehype-katex via
 * MarkdownRenderer), so `$…$` snippets render as real mathematics instead
 * of random Unicode.
 */

export interface SymbolEntry {
  /** Glyph shown on the toolbar button. */
  display: string;
  /** Text inserted into the note. `structured` entries are LaTeX. */
  insert: string;
  /** Chars to move the caret back after insert (to land inside braces). */
  cursorBack: number;
  hint: string;
  structured: boolean;
}

export interface SymbolGroup {
  id: string;
  label: string;
  entries: SymbolEntry[];
}

function ch(display: string, insert: string = display, hint?: string): SymbolEntry {
  return { display, insert, cursorBack: 0, hint: hint ?? display, structured: false };
}

function tex(display: string, insert: string, cursorBack: number, hint: string): SymbolEntry {
  return { display, insert, cursorBack, hint, structured: true };
}

export const MATH_GROUPS: SymbolGroup[] = [
  {
    id: 'operators',
    label: 'Operators',
    entries: [
      ch('+'), ch('−'), ch('×', '\\times ', 'times'), ch('÷', '\\div ', 'divided by'),
      ch('±'), ch('⋅'), ch('='), ch('≠'), ch('≈'), ch('<'), ch('>'), ch('≤'), ch('≥'),
    ],
  },
  {
    id: 'structures',
    label: 'Structures',
    entries: [
      tex('x²', '$x^{2}$', 1, 'squared'),
      tex('x³', '$x^{3}$', 1, 'cubed'),
      tex('xⁿ', '$x^{n}$', 1, 'power'),
      tex('x₁', '$x_{1}$', 1, 'subscript 1'),
      tex('xᵢ', '$x_{i}$', 1, 'subscript i'),
      tex('a⁄b', '$\\frac{}{}$', 4, 'fraction'),
      tex('√', '$\\sqrt{}$', 2, 'square root'),
      tex('∑', '$\\sum_{}^{}$', 6, 'summation'),
      tex('∫', '$\\int_{}^{}$', 6, 'integral'),
      tex('lim', '$\\lim_{}$', 2, 'limit'),
    ],
  },
  {
    id: 'greek',
    label: 'Greek',
    entries: [
      ch('α'), ch('β'), ch('γ'), ch('Δ'), ch('θ'), ch('π'),
      ch('Σ'), ch('∞'), ch('∂'),
    ],
  },
];

export const PHYSICS_GROUPS: SymbolGroup[] = [
  {
    id: 'constants',
    label: 'Constants & units',
    entries: [
      ch('μ', 'μ', 'micro / mu'), ch('Ω', 'Ω', 'ohm'), ch('λ', 'λ', 'lambda'),
      ch('ρ', 'ρ', 'rho'), ch('η'), ch('ε', 'ε', 'epsilon'),
      ch('σ', 'σ', 'sigma'), ch('ω', 'ω', 'omega'), ch('Φ', 'Φ', 'Phi'),
      ch('°', '°', 'degree'),
    ],
  },
  {
    id: 'notation',
    label: 'Notation',
    entries: [
      ch('Δ', 'Δ', 'delta / change in'), ch('θ'), ch('→', '\\to ', 'to / toward'),
      ch('⇒', '\\Rightarrow ', 'implies'), ch('∝', '\\propto ', 'proportional to'),
      tex('v⃗', '$\\vec{v}$', 2, 'vector v'),
      tex('x̄', '$\\bar{x}$', 2, 'mean x'),
      tex('Δx⁄Δt', '$\\frac{\\Delta x}{\\Delta t}$', 1, 'delta x over delta t'),
      tex('°', '$^{\\circ}$', 1, 'degree symbol'),
    ],
  },
];

export type SymbolTab = 'math' | 'physics';

export function getSymbolGroups(tab: SymbolTab): SymbolGroup[] {
  return tab === 'math' ? MATH_GROUPS : PHYSICS_GROUPS;
}
