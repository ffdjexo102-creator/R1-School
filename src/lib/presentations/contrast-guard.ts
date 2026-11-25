/**
 * WCAG 2.1 contrast calculation, auditing, and deterministic contrast repair
 * for R1 Presentation Studio slides (`slide.source` HTML/CSS and v3 elements).
 *
 * Designed as a dependency-free leaf module (`import type { Presentation }`) so
 * both `themes.ts`, `design-review.ts`, `quality.ts`, and the agent route can
 * enforce accessible ink without circular dependencies.
 */

import type { Presentation } from './schema';

export interface RgbColor {
  r: number;
  g: number;
  b: number;
  a: number;
}

const NAMED_COLORS: Record<string, string> = {
  white: '#ffffff',
  black: '#000000',
  ivory: '#fffff0',
  snow: '#fffafa',
  whitesmoke: '#f5f5f5',
  aliceblue: '#f0f8ff',
  ghostwhite: '#f8f8ff',
  linen: '#faf0e6',
  beige: '#f5f5dc',
  floralwhite: '#fffaf0',
  seashell: '#fff5ee',
  oldlace: '#fdf5e6',
  cornsilk: '#fff8dc',
  honeydew: '#f0fff0',
  mintcream: '#f5fffa',
  azure: '#f0ffff',
  lavender: '#e6e6fa',
  gainsboro: '#dcdcdc',
  lightgray: '#d3d3d3',
  lightgrey: '#d3d3d3',
  silver: '#c0c0c0',
  darkgray: '#a9a9a9',
  darkgrey: '#a9a9a9',
  gray: '#808080',
  grey: '#808080',
  dimgray: '#696969',
  dimgrey: '#696969',
  slategray: '#708090',
  slategrey: '#708090',
  lightslategray: '#778899',
  lightslategrey: '#778899',
  darkslategray: '#2f4f4f',
  darkslategrey: '#2f4f4f',
  navy: '#000080',
  midnightblue: '#191970',
  transparent: 'rgba(0,0,0,0)',
};

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function hslToRgb(h: number, sPct: number, lPct: number, a: number): RgbColor {
  const s = Math.max(0, Math.min(1, sPct / 100));
  const l = Math.max(0, Math.min(1, lPct / 100));
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const hh = (((h % 360) + 360) % 360) / 60;
  const x = c * (1 - Math.abs((hh % 2) - 1));
  let r1 = 0;
  let g1 = 0;
  let b1 = 0;
  if (hh < 1) [r1, g1, b1] = [c, x, 0];
  else if (hh < 2) [r1, g1, b1] = [x, c, 0];
  else if (hh < 3) [r1, g1, b1] = [0, c, x];
  else if (hh < 4) [r1, g1, b1] = [0, x, c];
  else if (hh < 5) [r1, g1, b1] = [x, 0, c];
  else [r1, g1, b1] = [c, 0, x];
  const m = l - c / 2;
  return {
    r: clampByte((r1 + m) * 255),
    g: clampByte((g1 + m) * 255),
    b: clampByte((b1 + m) * 255),
    a,
  };
}

function parsePercentOrNumber(raw: string, scale: number): number {
  const s = raw.trim();
  if (s.endsWith('%')) {
    return (Number(s.slice(0, -1)) / 100) * scale;
  }
  return Number(s);
}

/**
 * Parse hex, rgb/rgba, hsl/hsla, named CSS colors, and `var(--name, fallback)`
 * expressions up to 5 variable indirection hops.
 */
export function parseCssColorValue(
  raw: unknown,
  vars: Record<string, string> = {},
  depth = 0,
): RgbColor | null {
  if (typeof raw !== 'string' || depth > 5) return null;
  const cleaned = raw.replace(/\s*!important\s*$/i, '').trim();
  const lower = cleaned.toLowerCase();
  if (!lower || lower === 'inherit' || lower === 'initial' || lower === 'unset' || lower === 'currentcolor') {
    return null;
  }

  // CSS custom property: var(--foo) or var(--foo, fallback)
  if (lower.startsWith('var(') && lower.endsWith(')')) {
    const inner = cleaned.slice(4, -1).trim();
    const commaIdx = inner.indexOf(',');
    const varName = (commaIdx >= 0 ? inner.slice(0, commaIdx) : inner).trim();
    const fallback = commaIdx >= 0 ? inner.slice(commaIdx + 1).trim() : '';
    const resolved = vars[varName];
    if (resolved) {
      const parsed = parseCssColorValue(resolved, vars, depth + 1);
      if (parsed) return parsed;
    }
    if (fallback) {
      return parseCssColorValue(fallback, vars, depth + 1);
    }
    return null;
  }

  const hex = /^#([0-9a-f]{3,4}|[0-9a-f]{6}|[0-9a-f]{8})$/i.exec(lower);
  if (hex) {
    const h = hex[1];
    const full =
      h.length <= 4
        ? h
            .split('')
            .map((c) => c + c)
            .join('')
        : h;
    return {
      r: parseInt(full.slice(0, 2), 16),
      g: parseInt(full.slice(2, 4), 16),
      b: parseInt(full.slice(4, 6), 16),
      a: full.length === 8 ? parseInt(full.slice(6, 8), 16) / 255 : 1,
    };
  }

  const rgbMatch = /^rgba?\(\s*([^)]+)\s*\)$/i.exec(lower);
  if (rgbMatch) {
    const parts = rgbMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      const r = parsePercentOrNumber(parts[0], 255);
      const g = parsePercentOrNumber(parts[1], 255);
      const b = parsePercentOrNumber(parts[2], 255);
      const a = parts[3] !== undefined ? Math.max(0, Math.min(1, parsePercentOrNumber(parts[3], 1))) : 1;
      if ([r, g, b, a].every(Number.isFinite)) {
        return { r: clampByte(r), g: clampByte(g), b: clampByte(b), a };
      }
    }
  }

  const hslMatch = /^hsla?\(\s*([^)]+)\s*\)$/i.exec(lower);
  if (hslMatch) {
    const parts = hslMatch[1].replace(/\//g, ' ').split(/[\s,]+/).filter(Boolean);
    if (parts.length >= 3) {
      const h = parseFloat(parts[0]);
      const s = parseFloat(parts[1]);
      const l = parseFloat(parts[2]);
      const a = parts[3] !== undefined ? Math.max(0, Math.min(1, parsePercentOrNumber(parts[3], 1))) : 1;
      if ([h, s, l, a].every(Number.isFinite)) {
        return hslToRgb(h, s, l, a);
      }
    }
  }

  const named = NAMED_COLORS[lower];
  if (named) return parseCssColorValue(named, vars, depth + 1);

  return null;
}

export function compositeOver(fg: RgbColor, bg: RgbColor): RgbColor {
  const a = Math.max(0, Math.min(1, fg.a));
  return {
    r: clampByte(fg.r * a + bg.r * (1 - a)),
    g: clampByte(fg.g * a + bg.g * (1 - a)),
    b: clampByte(fg.b * a + bg.b * (1 - a)),
    a: 1,
  };
}

export function relativeLuminance(rgb: Pick<RgbColor, 'r' | 'g' | 'b'>): number {
  const chan = (c: number) => {
    const s = Math.max(0, Math.min(255, c)) / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * chan(rgb.r) + 0.7152 * chan(rgb.g) + 0.0722 * chan(rgb.b);
}

/** WCAG contrast ratio with alpha compositing of foreground over opaque background. */
export function contrastRatio(fg: RgbColor, bg: RgbColor): number {
  const resolvedFg = fg.a < 0.999 ? compositeOver(fg, bg) : fg;
  const l1 = relativeLuminance(resolvedFg);
  const l2 = relativeLuminance(bg);
  const [hi, lo] = l1 > l2 ? [l1, l2] : [l2, l1];
  return (hi + 0.05) / (lo + 0.05);
}

export function isLightRgb(rgb: Pick<RgbColor, 'r' | 'g' | 'b'>): boolean {
  return relativeLuminance(rgb) >= 0.4;
}

function buildEffectiveVars(
  css: string,
  themeTokens?: Record<string, string> | null,
): Record<string, string> {
  const t = themeTokens ?? {};
  const vars: Record<string, string> = {
    '--r1-bg': t.bg || '#FAF7F1',
    '--r1-surface': t.surface || '#FFFFFF',
    '--r1-text': t.text || '#1C1917',
    '--r1-muted': t.muted || '#57534E',
    '--r1-accent': t.accent || '#047857',
    '--r1-line': t.line || '#E7E0D3',
    '--r1-stage-ink': t.text || '#1C1917',
    '--r1-diagram-accent': t.accent || '#047857',
    '--r1-diagram-muted': t.muted || '#57534E',
    '--r1-diagram-surface': t.surface || '#FFFFFF',
    '--r1-diagram-text': t.text || '#1C1917',
    '--r1-diagram-line': t.line || '#E7E0D3',
  };

  // Extract stylesheet-defined `--var: value` definitions outside `@keyframes`.
  const stripped = stripComments(css);
  const varDeclRe = /(--[a-zA-Z0-9_-]+)\s*:\s*([^;}{]+);/g;
  for (const m of stripped.matchAll(varDeclRe)) {
    const name = m[1].trim();
    const val = m[2].trim();
    if (!name.startsWith('--r1-') && val) {
      vars[name] = val;
    }
  }
  return vars;
}

function stripComments(css: string): string {
  return css.replace(/\/\*[\s\S]*?\*\//g, '');
}

/** Extract solid or gradient background color from a CSS background/background-color value. */
function parseBackgroundColor(
  rawValue: string,
  vars: Record<string, string>,
  fallbackBg?: RgbColor | null,
): RgbColor | null {
  const clean = rawValue.replace(/\s*!important\s*$/i, '').trim();
  const lower = clean.toLowerCase();
  if (!lower || lower === 'none' || lower === 'transparent' || lower === 'inherit' || lower === 'initial') {
    return null;
  }
  if (/url\s*\(/i.test(lower)) return null;

  const direct = parseCssColorValue(clean, vars);
  if (direct) {
    if (direct.a <= 0.05) return null;
    return direct.a < 0.99 && fallbackBg ? compositeOver(direct, fallbackBg) : direct;
  }

  if (lower.includes('gradient(')) {
    const stopMatches = clean.match(
      /#[0-9a-f]{3,8}|rgba?\([^)]+\)|hsla?\([^)]+\)|var\([^)]+\)|\b(?:white|black|ivory|snow)\b/gi,
    );
    if (!stopMatches || stopMatches.length === 0) return null;
    const parsedStops = stopMatches
      .map((s) => parseCssColorValue(s, vars))
      .filter((c): c is RgbColor => Boolean(c && c.a > 0.2));
    if (parsedStops.length === 0) return null;
    const allLight = parsedStops.every((c) => relativeLuminance(c) >= 0.45);
    const allDark = parsedStops.every((c) => relativeLuminance(c) < 0.25);
    if (!allLight && !allDark) return null;
    const sum = parsedStops.reduce(
      (acc, c) => ({ r: acc.r + c.r, g: acc.g + c.g, b: acc.b + c.b }),
      { r: 0, g: 0, b: 0 },
    );
    return {
      r: clampByte(sum.r / parsedStops.length),
      g: clampByte(sum.g / parsedStops.length),
      b: clampByte(sum.b / parsedStops.length),
      a: 1,
    };
  }
  return null;
}

const ROOT_SELECTOR_RE = /^(?:html|body|:root|\.r1-stage|\.slide|\.slide-root|\.scene|section\.slide|main\.slide|\[data-slide-stage\])/i;

interface CssRuleSpan {
  selector: string;
  bodyStart: number;
  bodyEnd: number;
  body: string;
  insideKeyframes: boolean;
}

/** Top-level & nested rule block walker that marks `@keyframes` blocks as skip. */
function scanCssRules(css: string): CssRuleSpan[] {
  const rules: CssRuleSpan[] = [];
  const len = css.length;
  let i = 0;

  function scanBlock(start: number, limit: number, inKeyframes: boolean): number {
    let cursor = start;
    while (cursor < limit) {
      // Skip whitespace & comments
      while (cursor < limit && (/\s/.test(css[cursor]) || (css[cursor] === '/' && css[cursor + 1] === '*'))) {
        if (css[cursor] === '/' && css[cursor + 1] === '*') {
          const endComment = css.indexOf('*/', cursor + 2);
          cursor = endComment < 0 ? limit : endComment + 2;
        } else {
          cursor += 1;
        }
      }
      if (cursor >= limit) break;
      if (css[cursor] === '}') return cursor + 1;

      const headerStart = cursor;
      let braceIdx = -1;
      let semiIdx = -1;
      for (let k = cursor; k < limit; k += 1) {
        if (css[k] === '{') {
          braceIdx = k;
          break;
        }
        if (css[k] === '}') {
          semiIdx = k;
          break;
        }
        if (css[k] === ';' && braceIdx < 0 && css[cursor] === '@') {
          semiIdx = k;
          break;
        }
      }
      if (braceIdx < 0) {
        cursor = semiIdx >= 0 ? semiIdx + 1 : limit;
        continue;
      }

      const header = css.slice(headerStart, braceIdx).trim();
      const bodyStart = braceIdx + 1;

      // Match closing brace of this block
      let depth = 1;
      let p = bodyStart;
      while (p < limit && depth > 0) {
        if (css[p] === '{') depth += 1;
        else if (css[p] === '}') depth -= 1;
        p += 1;
      }
      const blockEnd = depth === 0 ? p - 1 : limit;
      const isAtRuleContainer = /^@(?:media|supports|layer|container|-webkit-keyframes|keyframes)/i.test(header);
      const isKf = inKeyframes || /^@(?:-webkit-)?keyframes/i.test(header);

      if (isAtRuleContainer) {
        scanBlock(bodyStart, blockEnd, isKf);
      } else if (header && !header.startsWith('@')) {
        rules.push({
          selector: header,
          bodyStart,
          bodyEnd: blockEnd,
          body: css.slice(bodyStart, blockEnd),
          insideKeyframes: inKeyframes,
        });
      }
      cursor = blockEnd + 1;
    }
    return limit;
  }

  scanBlock(0, len, false);
  return rules;
}

function findDecl(decls: string, propRe: RegExp): { fullMatch: string; value: string; index: number } | null {
  const clean = stripComments(decls);
  const m = propRe.exec(clean);
  if (!m) return null;
  return { fullMatch: m[0], value: m[1].trim(), index: m.index };
}

const FG_COLOR_RE = /(?:^|;)\s*color\s*:\s*([^;]+)/i;
const BG_DECL_RE = /(?:^|;)\s*background(?:-color)?\s*:\s*([^;]+)/i;
const FONT_SIZE_RE = /(?:^|;)\s*font-size\s*:\s*(\d+(?:\.\d+)?)px/i;
const FONT_WEIGHT_RE = /(?:^|;)\s*font-weight\s*:\s*([^;]+)/i;
const OPACITY_RE = /(?:^|;)\s*opacity\s*:\s*(\d*\.?\d+)/i;

function requiredContrastForRule(selector: string, decls: string): number {
  const sizeMatch = FONT_SIZE_RE.exec(decls);
  const weightMatch = FONT_WEIGHT_RE.exec(decls);
  const px = sizeMatch ? Number(sizeMatch[1]) : 0;
  const weightVal = weightMatch?.[1]?.trim().toLowerCase() ?? '';
  const isBold = weightVal === 'bold' || Number(weightVal) >= 700;
  if (px >= 24 || (px >= 18.66 && isBold)) return 3.2;
  if (/(?:^|\s|\.)(?:h1|h2|hero|headline|title|metric|kpi|stat-value|display)\b/i.test(selector) && !px) {
    return 3.2;
  }
  return 4.5;
}

function pickAccessibleInk(
  bg: RgbColor,
  selector: string,
  origFg: RgbColor,
  vars: Record<string, string>,
): string {
  const lightBg = isLightRgb(bg);
  const mutedIntent =
    /(?:muted|sub|caption|meta|label|footer|note|eyebrow|kicker|hint|secondary)/i.test(selector) ||
    origFg.a < 0.85;

  const themeText = parseCssColorValue(vars['--r1-text'], vars);
  const themeMuted = parseCssColorValue(vars['--r1-muted'], vars);

  if (lightBg) {
    if (mutedIntent && themeMuted && contrastRatio(themeMuted, bg) >= 4.5) {
      return vars['--r1-muted'] || '#57534E';
    }
    if (themeText && contrastRatio(themeText, bg) >= 4.5) {
      return vars['--r1-text'] || '#1C1917';
    }
    return mutedIntent ? '#475569' : '#1C1917';
  }

  if (mutedIntent && themeMuted && contrastRatio(themeMuted, bg) >= 4.5) {
    return vars['--r1-muted'] || '#CBD5E1';
  }
  if (themeText && contrastRatio(themeText, bg) >= 4.5) {
    return vars['--r1-text'] || '#F8FAFC';
  }
  return mutedIntent ? '#CBD5E1' : '#F8FAFC';
}

function selectorContainerKey(selector: string): string {
  return selector.split(',')[0].trim();
}

function resolveInheritedRuleBackground(
  selector: string,
  containerBgs: Map<string, RgbColor>,
  slideBaseBg: RgbColor | null,
): RgbColor | null {
  const firstSel = selector.split(',')[0].trim();
  const tokens = firstSel.split(/\s+/);
  // Check ancestor/container selectors from closest outward (e.g. `.card h3` -> check `.card`)
  for (let i = tokens.length - 1; i >= 0; i -= 1) {
    const candidate = tokens[i];
    if (containerBgs.has(candidate)) {
      return containerBgs.get(candidate) ?? null;
    }
    // Check dot-class suffix on same selector (e.g. `div.hero` -> `.hero`)
    const dotIdx = candidate.lastIndexOf('.');
    if (dotIdx >= 0) {
      const cls = candidate.slice(dotIdx);
      if (containerBgs.has(cls)) return containerBgs.get(cls) ?? null;
    }
  }
  return slideBaseBg;
}

export interface ContrastAuditOptions {
  themeTokens?: Record<string, string> | null;
  slideBackgroundFill?: string | null;
}

export interface SourceContrastResult {
  findings: string[];
  fixedCss?: string;
  fixedHtml?: string;
  hasOpaqueRootBg: boolean;
}

function inspectAndRepairSource(
  source: { html?: string; css?: string },
  options: ContrastAuditOptions,
  repair: boolean,
): SourceContrastResult {
  const html = source.html ?? '';
  const css = source.css ?? '';
  const vars = buildEffectiveVars(css, options.themeTokens);
  const rules = scanCssRules(css);

  // 1. Determine root slide background if declared in CSS, else caller's slideBackgroundFill.
  let rootCssBg: RgbColor | null = null;
  const containerBgs = new Map<string, RgbColor>();

  for (const rule of rules) {
    if (rule.insideKeyframes) continue;
    const bgDecl = findDecl(rule.body, BG_DECL_RE);
    if (!bgDecl) continue;
    const bgParsed = parseBackgroundColor(bgDecl.value, vars, rootCssBg);
    if (!bgParsed) continue;
    for (const part of rule.selector.split(',')) {
      const s = part.trim();
      if (ROOT_SELECTOR_RE.test(s)) {
        rootCssBg = bgParsed;
      }
      containerBgs.set(selectorContainerKey(s), bgParsed);
    }
  }

  const callerBg =
    options.slideBackgroundFill && parseCssColorValue(options.slideBackgroundFill, vars);
  const slideBaseBg = rootCssBg ?? (callerBg && callerBg.a > 0.2 ? callerBg : null);

  const findings: string[] = [];
  const edits: { start: number; end: number; replacement: string }[] = [];

  for (const rule of rules) {
    if (rule.insideKeyframes) continue;
    const fgDecl = findDecl(rule.body, FG_COLOR_RE);
    if (!fgDecl) continue;

    let fg = parseCssColorValue(fgDecl.value, vars);
    if (!fg || fg.a <= 0.05) continue;

    const opDecl = findDecl(rule.body, OPACITY_RE);
    if (opDecl) {
      const op = Math.max(0, Math.min(1, Number(opDecl.value)));
      if (Number.isFinite(op)) fg = { ...fg, a: fg.a * op };
    }

    const ownBgDecl = findDecl(rule.body, BG_DECL_RE);
    const ownBg = ownBgDecl ? parseBackgroundColor(ownBgDecl.value, vars, slideBaseBg) : null;
    const effectiveBg =
      ownBg ?? resolveInheritedRuleBackground(rule.selector, containerBgs, slideBaseBg);
    if (!effectiveBg) continue;

    const threshold = requiredContrastForRule(rule.selector, rule.body);
    const ratio = contrastRatio(fg, effectiveBg);
    if (ratio < threshold) {
      findings.push(
        `poor contrast: text ${fgDecl.value} at ${ratio.toFixed(1)}:1 contrast in “${rule.selector.slice(0, 60)}” (needs ${threshold}:1)`,
      );
      if (repair) {
        const replacementColor = pickAccessibleInk(effectiveBg, rule.selector, fg, vars);
        const matchInBody = rule.body.match(FG_COLOR_RE);
        if (matchInBody && matchInBody.index !== undefined) {
          const valStart = rule.bodyStart + matchInBody.index + matchInBody[0].indexOf(':') + 1;
          const valEnd = rule.bodyStart + matchInBody.index + matchInBody[0].length;
          edits.push({ start: valStart, end: valEnd, replacement: ` ${replacementColor}` });
        }
      }
    }
  }

  let fixedCss = css;
  if (repair && edits.length > 0) {
    edits.sort((a, b) => b.start - a.start);
    for (const edit of edits) {
      fixedCss = fixedCss.slice(0, edit.start) + edit.replacement + fixedCss.slice(edit.end);
    }
  }

  // 2. Inspect and optionally repair inline `style="..."` colors in HTML.
  let fixedHtml = html;
  if (html && slideBaseBg) {
    fixedHtml = html.replace(/style\s*=\s*(["'])([\s\S]*?)\1/gi, (full, quote: string, styleBody: string) => {
      const fgMatch = /(?:^|;)\s*color\s*:\s*([^;]+)/i.exec(styleBody);
      if (!fgMatch) return full;
      let fg = parseCssColorValue(fgMatch[1], vars);
      if (!fg || fg.a <= 0.05) return full;
      const opMatch = OPACITY_RE.exec(styleBody);
      if (opMatch) {
        const op = Math.max(0, Math.min(1, Number(opMatch[1])));
        if (Number.isFinite(op)) fg = { ...fg, a: fg.a * op };
      }
      const bgMatch = BG_DECL_RE.exec(styleBody);
      const inlineBg = bgMatch ? parseBackgroundColor(bgMatch[1], vars, slideBaseBg) : null;
      const effectiveBg = inlineBg ?? slideBaseBg;
      const threshold = requiredContrastForRule('', styleBody);
      const ratio = contrastRatio(fg, effectiveBg);
      if (ratio >= threshold) return full;

      findings.push(`poor contrast: inline style text ${fgMatch[1]} at ${ratio.toFixed(1)}:1 contrast`);
      if (!repair) return full;

      const ink = pickAccessibleInk(effectiveBg, '', fg, vars);
      const updated = styleBody.replace(
        /((?:^|;)\s*color\s*:\s*)([^;]+)/i,
        `$1${ink}`,
      );
      return `style=${quote}${updated}${quote}`;
    });
  }

  return {
    findings,
    ...(repair ? { fixedCss, fixedHtml } : {}),
    hasOpaqueRootBg: rootCssBg !== null,
  };
}

/**
 * Audit a `slide.source` HTML/CSS scene for low-contrast text, resolving CSS
 * custom properties (`--r1-*`), gradients, `rgba`, and container backgrounds.
 */
export function auditSlideSourceContrast(
  source: { html?: string; css?: string } | null | undefined,
  options: ContrastAuditOptions = {},
): string[] {
  if (!source || (!source.html && !source.css)) return [];
  return inspectAndRepairSource(source, options, false).findings;
}

/**
 * Deterministically repair any unreadable (< WCAG AA / 3:1 large) foreground
 * text colors across `slide.source` and native `slide.elements[]` on a deck
 * while leaving all already-readable colors and deliberate dark cards intact.
 */
export function enforceDocumentContrast(
  doc: Presentation,
  fallbackTokens?: Record<string, string> | null,
): Presentation {
  const themeTokens = {
    ...(fallbackTokens ?? {}),
    ...(doc.theme?.tokens ?? {}),
  };
  let changed = false;

  const nextSlides = doc.slides.map((slide) => {
    let slideOut = slide;
    const bgFill = slide.background?.fill || themeTokens.bg || '#ffffff';

    if (slide.source && (slide.source.html || slide.source.css)) {
      const pass = inspectAndRepairSource(
        slide.source,
        { themeTokens, slideBackgroundFill: bgFill },
        true,
      );
      // If theme specifies dark/light surface without an opaque root scene bg,
      // sync slide.background.fill when white default contradicts dark theme.
      let effectiveFill = bgFill;
      if (!pass.hasOpaqueRootBg && themeTokens.bg) {
        const themeBgRgb = parseCssColorValue(themeTokens.bg);
        const curBgRgb = parseCssColorValue(bgFill);
        if (themeBgRgb && curBgRgb && isLightRgb(themeBgRgb) !== isLightRgb(curBgRgb)) {
          effectiveFill = themeTokens.bg;
          slideOut = { ...slideOut, background: { ...slideOut.background, fill: effectiveFill } };
          changed = true;
        }
      }

      const secondPass =
        effectiveFill !== bgFill
          ? inspectAndRepairSource(
              { html: pass.fixedHtml, css: pass.fixedCss },
              { themeTokens, slideBackgroundFill: effectiveFill },
              true,
            )
          : pass;

      if (
        secondPass.fixedCss !== slide.source.css ||
        secondPass.fixedHtml !== slide.source.html
      ) {
        changed = true;
        slideOut = {
          ...slideOut,
          source: {
            ...slide.source,
            css: secondPass.fixedCss ?? slide.source.css,
            html: secondPass.fixedHtml ?? slide.source.html,
          },
        };
      }
    }

    if (Array.isArray(slideOut.elements) && slideOut.elements.length > 0) {
      const slideBgRgb = parseCssColorValue(slideOut.background?.fill || themeTokens.bg || '#ffffff');
      if (slideBgRgb) {
        let elsChanged = false;
        const nextElements = slideOut.elements.map((el) => {
          if (!el.text) return el;
          const ownFill =
            typeof el.appearance?.fill === 'string'
              ? parseCssColorValue(el.appearance.fill)
              : null;
          const effectiveBg = ownFill && ownFill.a > 0.4 ? compositeOver(ownFill, slideBgRgb) : slideBgRgb;
          let paraChanged = false;
          const nextParas = el.text.paragraphs.map((p) => {
            let runChanged = false;
            const nextRuns = p.runs.map((r) => {
              if (!r.color) return r;
              const fg = parseCssColorValue(r.color);
              if (!fg || fg.a <= 0.05) return r;
              const ratio = contrastRatio(fg, effectiveBg);
              const threshold =
                (r.fontSize ?? 16) >= 24 || (r.weight === 'bold' && (r.fontSize ?? 16) >= 18.66)
                  ? 3.0
                  : 3.5;
              if (ratio < threshold) {
                runChanged = true;
                paraChanged = true;
                elsChanged = true;
                changed = true;
                return {
                  ...r,
                  color: isLightRgb(effectiveBg)
                    ? themeTokens.text || '#1C1917'
                    : themeTokens.text && !isLightRgb(parseCssColorValue(themeTokens.text) ?? effectiveBg)
                      ? '#F8FAFC'
                      : themeTokens.text || '#F8FAFC',
                };
              }
              return r;
            });
            return runChanged ? { ...p, runs: nextRuns } : p;
          });
          return paraChanged ? { ...el, text: { ...el.text, paragraphs: nextParas } } : el;
        });
        if (elsChanged) {
          slideOut = { ...slideOut, elements: nextElements };
        }
      }
    }

    return slideOut;
  });

  if (!changed) return doc;
  return { ...doc, slides: nextSlides };
}
