/**
 * Pure React Native structured LaTeX math renderer.
 *
 * Parses and lays out LaTeX expressions natively using flex views & typography
 * (fractions, exponents, subscripts, square/nth roots, big operators with
 * limits, matrices, cases, Greek letters, and operators) with guaranteed LTR
 * `writingDirection` so mixed Arabic RTL prose never reverses equations,
 * horizontal scrolling for wide display formulas on mobile, and zero WebView overhead.
 */

import React, { useMemo } from 'react';
import { ScrollView, StyleSheet, Text, View } from 'react-native';

import { useTheme } from '@/design/theme';
import { radius, spacing } from '@/design/tokens';

export type MathNode =
  | { kind: 'text'; value: string }
  | { kind: 'operator'; value: string }
  | { kind: 'group'; children: MathNode[] }
  | { kind: 'frac'; num: MathNode[]; den: MathNode[] }
  | { kind: 'sqrt'; index: MathNode[] | null; body: MathNode[] }
  | { kind: 'script'; base: MathNode; sub: MathNode[] | null; sup: MathNode[] | null }
  | { kind: 'matrix'; open: string; close: string; rows: MathNode[][][] }
  | { kind: 'accent'; symbol: string; body: MathNode[] };

const GREEK_AND_SYMBOLS: Record<string, string> = {
  alpha: 'α',
  beta: 'β',
  gamma: 'γ',
  delta: 'δ',
  epsilon: 'ε',
  varepsilon: 'ε',
  zeta: 'ζ',
  eta: 'η',
  theta: 'θ',
  vartheta: 'ϑ',
  iota: 'ι',
  kappa: 'κ',
  lambda: 'λ',
  mu: 'μ',
  nu: 'ν',
  xi: 'ξ',
  pi: 'π',
  varpi: 'ϖ',
  rho: 'ρ',
  sigma: 'σ',
  varsigma: 'ς',
  tau: 'τ',
  upsilon: 'υ',
  phi: 'φ',
  varphi: 'φ',
  chi: 'χ',
  psi: 'ψ',
  omega: 'ω',
  Gamma: 'Γ',
  Delta: 'Δ',
  Theta: 'Θ',
  Lambda: 'Λ',
  Xi: 'Ξ',
  Pi: 'Π',
  Sigma: 'Σ',
  Upsilon: 'Υ',
  Phi: 'Φ',
  Psi: 'Ψ',
  Omega: 'Ω',
  pm: '±',
  mp: '∓',
  times: '×',
  div: '÷',
  cdot: '·',
  ast: '∗',
  star: '⋆',
  circ: '∘',
  bullet: '•',
  leq: '≤',
  le: '≤',
  geq: '≥',
  ge: '≥',
  neq: '≠',
  ne: '≠',
  approx: '≈',
  equiv: '≡',
  cong: '≅',
  simeq: '≃',
  sim: '∼',
  propto: '∝',
  ll: '≪',
  gg: '≫',
  infty: '∞',
  partial: '∂',
  nabla: '∇',
  in: '∈',
  notin: '∉',
  ni: '∋',
  subset: '⊂',
  subseteq: '⊆',
  supset: '⊃',
  supseteq: '⊇',
  cup: '∪',
  cap: '∩',
  emptyset: '∅',
  varnothing: '∅',
  forall: '∀',
  exists: '∃',
  nexists: '∄',
  neg: '¬',
  land: '∧',
  lor: '∨',
  to: '→',
  rightarrow: '→',
  leftarrow: '←',
  leftrightarrow: '↔',
  Rightarrow: '⇒',
  Leftarrow: '⇐',
  Leftrightarrow: '⇔',
  implies: '⟹',
  iff: '⟺',
  mapsto: '↦',
  sum: '∑',
  prod: '∏',
  coprod: '∐',
  int: '∫',
  iint: '∬',
  iiint: '∭',
  oint: '∮',
  bigcup: '⋃',
  bigcap: '⋂',
  lim: 'lim',
  sup: 'sup',
  inf: 'inf',
  max: 'max',
  min: 'min',
  sin: 'sin',
  cos: 'cos',
  tan: 'tan',
  cot: 'cot',
  sec: 'sec',
  csc: 'csc',
  arcsin: 'arcsin',
  arccos: 'arccos',
  arctan: 'arctan',
  sinh: 'sinh',
  cosh: 'cosh',
  tanh: 'tanh',
  log: 'log',
  ln: 'ln',
  exp: 'exp',
  det: 'det',
  dim: 'dim',
  ker: 'ker',
  therefore: '∴',
  because: '∵',
  angle: '∠',
  degree: '°',
  perp: '⊥',
  parallel: '∥',
  triangle: '△',
  square: '□',
  ell: 'ℓ',
  hbar: 'ℏ',
  Re: 'ℜ',
  Im: 'ℑ',
  aleph: 'ℵ',
  cdots: '⋯',
  ldots: '…',
  vdots: '⋮',
  ddots: '⋱',
  langle: '⟨',
  rangle: '⟩',
  lceil: '⌈',
  rceil: '⌉',
  lfloor: '⌊',
  rfloor: '⌋',
  mid: '∣',
  quad: '  ',
  qquad: '    ',
};

const BLACKBOARD_BOLD: Record<string, string> = {
  R: 'ℝ',
  N: 'ℕ',
  Z: 'ℤ',
  Q: 'ℚ',
  C: 'ℂ',
  F: '𝔽',
  P: 'ℙ',
  E: '𝔼',
};

const BIG_OPS = new Set(['∑', '∏', '∐', '∫', '∬', '∭', '∮', '⋃', '⋂', 'lim']);

const MATRIX_DELIMS: Record<string, [string, string]> = {
  pmatrix: ['(', ')'],
  bmatrix: ['[', ']'],
  Bmatrix: ['{', '}'],
  vmatrix: ['|', '|'],
  Vmatrix: ['‖', '‖'],
  matrix: ['', ''],
  smallmatrix: ['', ''],
  cases: ['{', ''],
  aligned: ['', ''],
  align: ['', ''],
};

class LatexParser {
  private i = 0;

  constructor(private readonly src: string) {}

  parse(stopTokens: string[] = []): MathNode[] {
    const out: MathNode[] = [];
    while (this.i < this.src.length) {
      if (stopTokens.some((tok) => this.src.startsWith(tok, this.i))) {
        break;
      }
      const ch = this.src[this.i];
      if (ch === '}') {
        break;
      }
      if (/\s/.test(ch)) {
        this.i += 1;
        continue;
      }
      if (ch === '^' || ch === '_') {
        const base: MathNode = out.pop() ?? { kind: 'text', value: '' };
        let sub: MathNode[] | null = null;
        let sup: MathNode[] | null = null;
        while (this.i < this.src.length && (this.src[this.i] === '^' || this.src[this.i] === '_')) {
          const isSup = this.src[this.i] === '^';
          this.i += 1;
          const arg = this.readAtomAsArray();
          if (isSup) sup = arg;
          else sub = arg;
          this.skipSpaces();
        }
        out.push({ kind: 'script', base, sub, sup });
        continue;
      }
      out.push(this.readAtom());
    }
    return out;
  }

  private skipSpaces() {
    while (this.i < this.src.length && /\s/.test(this.src[this.i])) {
      this.i += 1;
    }
  }

  private readRawBraceGroup(): string {
    this.skipSpaces();
    if (this.i >= this.src.length) return '';
    if (this.src[this.i] !== '{') {
      const ch = this.src[this.i];
      this.i += 1;
      return ch;
    }
    this.i += 1;
    let depth = 1;
    const start = this.i;
    while (this.i < this.src.length && depth > 0) {
      if (this.src[this.i] === '\\' && this.i + 1 < this.src.length) {
        this.i += 2;
        continue;
      }
      if (this.src[this.i] === '{') depth += 1;
      else if (this.src[this.i] === '}') depth -= 1;
      this.i += 1;
    }
    const end = depth === 0 ? this.i - 1 : this.i;
    return this.src.slice(start, end);
  }

  private readBracketGroup(): MathNode[] | null {
    this.skipSpaces();
    if (this.src[this.i] !== '[') return null;
    this.i += 1;
    const start = this.i;
    let depth = 1;
    while (this.i < this.src.length && depth > 0) {
      if (this.src[this.i] === '[') depth += 1;
      else if (this.src[this.i] === ']') depth -= 1;
      this.i += 1;
    }
    const end = depth === 0 ? this.i - 1 : this.i;
    return new LatexParser(this.src.slice(start, end)).parse();
  }

  private readAtomAsArray(): MathNode[] {
    this.skipSpaces();
    if (this.i >= this.src.length) return [];
    if (this.src[this.i] === '{') {
      this.i += 1;
      const children = this.parse();
      if (this.src[this.i] === '}') this.i += 1;
      return children;
    }
    return [this.readAtom()];
  }

  private readAtom(): MathNode {
    this.skipSpaces();
    if (this.i >= this.src.length) return { kind: 'text', value: '' };
    const ch = this.src[this.i];

    if (ch === '{') {
      this.i += 1;
      const children = this.parse();
      if (this.src[this.i] === '}') this.i += 1;
      return { kind: 'group', children };
    }

    if (ch === '\\') {
      this.i += 1;
      if (this.i >= this.src.length) return { kind: 'text', value: '\\' };
      const next = this.src[this.i];
      if (!/[a-zA-Z]/.test(next)) {
        this.i += 1;
        if (next === ',' || next === ';' || next === '!' || next === ':') {
          return { kind: 'text', value: ' ' };
        }
        if (next === '\\') {
          return { kind: 'text', value: '\n' };
        }
        return { kind: 'text', value: next };
      }

      const start = this.i;
      while (this.i < this.src.length && /[a-zA-Z]/.test(this.src[this.i])) {
        this.i += 1;
      }
      const cmd = this.src.slice(start, this.i);

      if (cmd === 'left' || cmd === 'right') {
        this.skipSpaces();
        if (this.i < this.src.length) {
          const d = this.src[this.i];
          if (d === '.') {
            this.i += 1;
            return { kind: 'text', value: '' };
          }
          if (d === '\\') {
            return this.readAtom();
          }
          this.i += 1;
          return { kind: 'text', value: d };
        }
        return { kind: 'text', value: '' };
      }

      if (cmd === 'displaystyle' || cmd === 'textstyle' || cmd === 'scriptstyle') {
        return { kind: 'text', value: '' };
      }

      if (cmd === 'frac' || cmd === 'dfrac' || cmd === 'tfrac') {
        const num = this.readAtomAsArray();
        const den = this.readAtomAsArray();
        return { kind: 'frac', num, den };
      }

      if (cmd === 'sqrt') {
        const index = this.readBracketGroup();
        const body = this.readAtomAsArray();
        return { kind: 'sqrt', index, body };
      }

      if (cmd === 'vec' || cmd === 'bar' || cmd === 'overline' || cmd === 'hat' || cmd === 'tilde') {
        const body = this.readAtomAsArray();
        const accentMap: Record<string, string> = {
          vec: '→',
          bar: '¯',
          overline: '¯',
          hat: '^',
          tilde: '~',
        };
        return { kind: 'accent', symbol: accentMap[cmd] ?? '¯', body };
      }

      if (cmd === 'text' || cmd === 'textrm' || cmd === 'mathrm' || cmd === 'mathbf' || cmd === 'textbf' || cmd === 'operatorname') {
        const raw = this.readRawBraceGroup();
        return { kind: 'text', value: raw };
      }

      if (cmd === 'mathbb') {
        const raw = this.readRawBraceGroup().trim();
        return {
          kind: 'text',
          value: raw
            .split('')
            .map((c) => BLACKBOARD_BOLD[c] ?? c)
            .join(''),
        };
      }

      if (cmd === 'begin') {
        const env = this.readRawBraceGroup().trim();
        const endToken = `\\end{${env}}`;
        const endIdx = this.src.indexOf(endToken, this.i);
        const rawBody = endIdx === -1 ? this.src.slice(this.i) : this.src.slice(this.i, endIdx);
        this.i = endIdx === -1 ? this.src.length : endIdx + endToken.length;
        const [open, close] = MATRIX_DELIMS[env] ?? ['', ''];
        const rows = rawBody
          .split(/\\\\/)
          .map((row) => row.trim())
          .filter((row) => row.length > 0)
          .map((row) => row.split('&').map((cell) => new LatexParser(cell.trim()).parse()));
        return { kind: 'matrix', open, close, rows };
      }

      const sym = GREEK_AND_SYMBOLS[cmd];
      if (sym !== undefined) {
        if (BIG_OPS.has(sym)) {
          return { kind: 'operator', value: sym };
        }
        return { kind: 'text', value: sym };
      }

      return { kind: 'text', value: cmd };
    }

    this.i += 1;
    if (ch === '-') return { kind: 'text', value: '−' };
    return { kind: 'text', value: ch };
  }
}

export function parseLatex(tex: string): MathNode[] {
  return new LatexParser(tex.trim()).parse();
}

function renderInlineSpacedText(val: string): string {
  if (!val) return '';
  if (val === '+' || val === '=' || val === '−' || val === '<' || val === '>') {
    return ` ${val} `;
  }
  return val;
}

function MathNodes({
  nodes,
  fontSize,
  color,
  mutedColor,
}: {
  nodes: MathNode[];
  fontSize: number;
  color: string;
  mutedColor: string;
}) {
  return (
    <View style={styles.row}>
      {nodes.map((node, idx) => (
        <MathNodeView
          key={idx}
          node={node}
          fontSize={fontSize}
          color={color}
          mutedColor={mutedColor}
        />
      ))}
    </View>
  );
}

function MathNodeView({
  node,
  fontSize,
  color,
  mutedColor,
}: {
  node: MathNode;
  fontSize: number;
  color: string;
  mutedColor: string;
}) {
  if (node.kind === 'text') {
    if (!node.value) return null;
    return (
      <Text
        selectable
        style={[
          styles.mathText,
          { fontSize, lineHeight: Math.round(fontSize * 1.3), color },
        ]}>
        {renderInlineSpacedText(node.value)}
      </Text>
    );
  }

  if (node.kind === 'operator') {
    return (
      <Text
        selectable
        style={[
          styles.opText,
          { fontSize: Math.round(fontSize * 1.25), color },
        ]}>
        {node.value}
      </Text>
    );
  }

  if (node.kind === 'group') {
    return (
      <MathNodes
        nodes={node.children}
        fontSize={fontSize}
        color={color}
        mutedColor={mutedColor}
      />
    );
  }

  if (node.kind === 'frac') {
    const childSize = Math.max(11, Math.round(fontSize * 0.82));
    return (
      <View style={styles.fracBox}>
        <View style={styles.fracHalf}>
          <MathNodes nodes={node.num} fontSize={childSize} color={color} mutedColor={mutedColor} />
        </View>
        <View style={[styles.fracBar, { backgroundColor: color }]} />
        <View style={styles.fracHalf}>
          <MathNodes nodes={node.den} fontSize={childSize} color={color} mutedColor={mutedColor} />
        </View>
      </View>
    );
  }

  if (node.kind === 'sqrt') {
    const indexSize = Math.max(10, Math.round(fontSize * 0.65));
    return (
      <View style={styles.sqrtWrap}>
        {node.index ? (
          <View style={styles.sqrtIndex}>
            <MathNodes nodes={node.index} fontSize={indexSize} color={color} mutedColor={mutedColor} />
          </View>
        ) : null}
        <Text style={[styles.sqrtSign, { fontSize: Math.round(fontSize * 1.15), color }]}>√</Text>
        <View style={[styles.sqrtBody, { borderTopColor: color }]}>
          <MathNodes nodes={node.body} fontSize={fontSize} color={color} mutedColor={mutedColor} />
        </View>
      </View>
    );
  }

  if (node.kind === 'accent') {
    return (
      <View style={styles.accentWrap}>
        <Text style={[styles.accentMark, { fontSize: Math.max(10, fontSize * 0.65), color }]}>
          {node.symbol}
        </Text>
        <MathNodes nodes={node.body} fontSize={fontSize} color={color} mutedColor={mutedColor} />
      </View>
    );
  }

  if (node.kind === 'script') {
    const scriptSize = Math.max(10, Math.round(fontSize * 0.72));
    const isBigOp = node.base.kind === 'operator';
    if (isBigOp) {
      return (
        <View style={styles.bigOpStack}>
          {node.sup ? (
            <MathNodes nodes={node.sup} fontSize={scriptSize} color={color} mutedColor={mutedColor} />
          ) : null}
          <MathNodeView node={node.base} fontSize={fontSize} color={color} mutedColor={mutedColor} />
          {node.sub ? (
            <MathNodes nodes={node.sub} fontSize={scriptSize} color={color} mutedColor={mutedColor} />
          ) : null}
        </View>
      );
    }

    return (
      <View style={styles.scriptRow}>
        <MathNodeView node={node.base} fontSize={fontSize} color={color} mutedColor={mutedColor} />
        <View style={styles.scriptCol}>
          {node.sup ? (
            <View style={styles.supBox}>
              <MathNodes nodes={node.sup} fontSize={scriptSize} color={color} mutedColor={mutedColor} />
            </View>
          ) : null}
          {node.sub ? (
            <View style={styles.subBox}>
              <MathNodes nodes={node.sub} fontSize={scriptSize} color={color} mutedColor={mutedColor} />
            </View>
          ) : null}
        </View>
      </View>
    );
  }

  if (node.kind === 'matrix') {
    const cellSize = Math.max(12, Math.round(fontSize * 0.88));
    return (
      <View style={styles.matrixOuter}>
        {node.open ? (
          <View
            style={[
              styles.matrixBracket,
              {
                borderColor: color,
                borderLeftWidth: 2,
                borderTopWidth: node.open === '[' || node.open === '(' ? 2 : 0,
                borderBottomWidth: node.open === '[' || node.open === '(' ? 2 : 0,
                borderTopLeftRadius: node.open === '(' ? 8 : 0,
                borderBottomLeftRadius: node.open === '(' ? 8 : 0,
              },
            ]}>
            {node.open === '{' ? (
              <Text style={[styles.braceGlyph, { color }]}>{'{'}</Text>
            ) : null}
          </View>
        ) : null}
        <View style={styles.matrixGrid}>
          {node.rows.map((row, rIdx) => (
            <View key={rIdx} style={styles.matrixRow}>
              {row.map((cell, cIdx) => (
                <View key={cIdx} style={styles.matrixCell}>
                  <MathNodes nodes={cell} fontSize={cellSize} color={color} mutedColor={mutedColor} />
                </View>
              ))}
            </View>
          ))}
        </View>
        {node.close ? (
          <View
            style={[
              styles.matrixBracket,
              {
                borderColor: color,
                borderRightWidth: 2,
                borderTopWidth: node.close === ']' || node.close === ')' ? 2 : 0,
                borderBottomWidth: node.close === ']' || node.close === ')' ? 2 : 0,
                borderTopRightRadius: node.close === ')' ? 8 : 0,
                borderBottomRightRadius: node.close === ')' ? 8 : 0,
              },
            ]}
          />
        ) : null}
      </View>
    );
  }

  return null;
}

export interface MathRendererProps {
  tex: string;
  display?: boolean;
  fontSize?: number;
}

export function MathRenderer({ tex, display = false, fontSize }: MathRendererProps) {
  const theme = useTheme().theme;
  const nodes = useMemo(() => parseLatex(tex), [tex]);
  const size = fontSize ?? (display ? 17 : 15);

  if (nodes.length === 0) return null;

  if (display) {
    return (
      <View
        accessibilityRole="text"
        accessibilityLabel={tex}
        style={[
          styles.displayCard,
          { backgroundColor: theme.surfaceSunken, borderColor: theme.border },
        ]}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.displayScroll}>
          <MathNodes
            nodes={nodes}
            fontSize={size}
            color={theme.text}
            mutedColor={theme.textMuted}
          />
        </ScrollView>
      </View>
    );
  }

  return (
    <View accessibilityRole="text" accessibilityLabel={tex} style={styles.inlineWrap}>
      <MathNodes
        nodes={nodes}
        fontSize={size}
        color={theme.text}
        mutedColor={theme.textMuted}
      />
    </View>
  );
}

const styles = StyleSheet.create({
  row: {
    flexDirection: 'row',
    alignItems: 'center',
    flexWrap: 'nowrap',
    writingDirection: 'ltr',
  },
  inlineWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    writingDirection: 'ltr',
    marginHorizontal: 2,
  },
  displayCard: {
    borderRadius: radius.md,
    borderWidth: StyleSheet.hairlineWidth,
    marginVertical: spacing.xs,
    writingDirection: 'ltr',
  },
  displayScroll: {
    paddingHorizontal: spacing.md,
    paddingVertical: spacing.sm,
    alignItems: 'center',
    justifyContent: 'center',
    minWidth: '100%',
  },
  mathText: {
    fontFamily: 'serif',
    writingDirection: 'ltr',
  },
  opText: {
    fontFamily: 'serif',
    marginHorizontal: 2,
    writingDirection: 'ltr',
  },
  fracBox: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
  },
  fracHalf: {
    paddingHorizontal: 3,
    paddingVertical: 1,
    alignItems: 'center',
  },
  fracBar: {
    width: '100%',
    minWidth: 14,
    height: 1.25,
  },
  sqrtWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    marginHorizontal: 2,
  },
  sqrtIndex: {
    marginRight: -3,
    marginBottom: 8,
  },
  sqrtSign: {
    fontFamily: 'serif',
    marginRight: -1,
  },
  sqrtBody: {
    borderTopWidth: 1.25,
    paddingHorizontal: 3,
    paddingTop: 1,
  },
  accentWrap: {
    alignItems: 'center',
  },
  accentMark: {
    lineHeight: 10,
    marginBottom: -3,
  },
  scriptRow: {
    flexDirection: 'row',
    alignItems: 'center',
  },
  scriptCol: {
    justifyContent: 'space-between',
    marginLeft: 1,
  },
  supBox: {
    marginBottom: 4,
  },
  subBox: {
    marginTop: 4,
  },
  bigOpStack: {
    alignItems: 'center',
    justifyContent: 'center',
    marginHorizontal: 3,
  },
  matrixOuter: {
    flexDirection: 'row',
    alignItems: 'stretch',
    marginHorizontal: 3,
  },
  matrixBracket: {
    width: 6,
    justifyContent: 'center',
  },
  braceGlyph: {
    fontSize: 22,
    lineHeight: 24,
  },
  matrixGrid: {
    paddingHorizontal: 6,
    paddingVertical: 2,
    gap: 4,
  },
  matrixRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-around',
    gap: 10,
  },
  matrixCell: {
    minWidth: 16,
    alignItems: 'center',
  },
});
