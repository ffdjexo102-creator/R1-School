// ─── R1 Presentation Studio: source diagnostics ───────────────────────────────
// Turns the sanitizer and the behaviour policy into positioned, per-file
// diagnostics for the Coding Mode Problems panel.
//
// Two rules govern this module:
//   1. Nothing is invented. Every message comes from a real check the write
//      path already performs (`sanitizeSlideSource`, `checkCustomJs`), and a
//      position is only reported when one was actually measured.
//   2. `precise: false` means "we know the problem, not the place". Consumers
//      must not render a line number as if it were measured, and must not jump
//      the caret to a made-up offset.
//
// V8 does not attach a line or column to a `new Function` SyntaxError, so
// JavaScript syntax errors are reported without a position. That is a real
// limit of the platform, not an oversight here.

import {
  ERASED_SCENE_ERROR,
  SLIDE_SOURCE_LIMITS,
  erasedScene,
  jsSyntaxErrorMessage,
  locateClosingScriptTag,
  locateJsPolicyHits,
  sanitizeCustomCss,
  sanitizeCustomHtml,
  sanitizeSlideSource,
  type CustomCode,
} from './custom-code';

export type SourceFile = 'html' | 'css' | 'js';
export type DiagnosticSeverity = 'error' | 'warning';

export interface SourceDiagnostic {
  /** Stable key so React and CodeMirror can track a diagnostic across edits. */
  id: string;
  file: SourceFile;
  severity: DiagnosticSeverity;
  /** Human-readable, already safe to render. */
  message: string;
  /** 1-based. Only meaningful when `precise` is true. */
  line: number;
  /** 1-based. Only meaningful when `precise` is true. */
  column: number;
  /** True only when the position was measured, not inferred. */
  precise: boolean;
  /** True when this diagnostic blocks Apply. */
  blocking: boolean;
}

export interface SlideSourceAnalysis {
  diagnostics: SourceDiagnostic[];
  /** True when at least one diagnostic blocks the write. */
  blocked: boolean;
  /** Canonical sanitized value, or null when the write is rejected. */
  sanitized: CustomCode | null;
  /** Warnings the sanitizer recorded, flattened into diagnostics above. */
  notes: string[];
}

/** The virtual IDE file names, used for labels and messages. */
export const SOURCE_FILES: Record<SourceFile, string> = {
  html: 'index.html',
  css: 'styles.css',
  js: 'script.js',
};

/** The language token a file is written in, for test ids and messages. */
export const SOURCE_FILE_LANGUAGE: Record<SourceFile, string> = {
  html: 'html',
  css: 'css',
  js: 'js',
};

export function sourceFileLanguage(file: SourceFile): string {
  return SOURCE_FILE_LANGUAGE[file];
}

const LIMITS: Record<SourceFile, number> = {
  html: SLIDE_SOURCE_LIMITS.html,
  css: SLIDE_SOURCE_LIMITS.css,
  js: SLIDE_SOURCE_LIMITS.js,
};

/** Offset → 1-based line/column. `offset` past the end clamps to the last line. */
export function positionOf(text: string, offset: number): { line: number; column: number } {
  const clamped = Math.max(0, Math.min(offset, text.length));
  let line = 1;
  let lastBreak = -1;
  for (let i = 0; i < clamped; i += 1) {
    if (text.charCodeAt(i) === 10) {
      line += 1;
      lastBreak = i;
    }
  }
  return { line, column: clamped - lastBreak };
}

function at(
  file: SourceFile,
  text: string,
  severity: DiagnosticSeverity,
  message: string,
  offset: number,
  blocking: boolean,
): SourceDiagnostic {
  const { line, column } = positionOf(text, offset);
  return {
    id: `${file}:${offset}:${message}`,
    file,
    severity,
    message,
    line,
    column,
    precise: true,
    blocking,
  };
}

function unlocated(
  file: SourceFile,
  severity: DiagnosticSeverity,
  message: string,
  blocking: boolean,
): SourceDiagnostic {
  return { id: `${file}:0:${message}`, file, severity, message, line: 1, column: 1, precise: false, blocking };
}

/**
 * Sanitizer note → the file it came from and the text that caused it, so a
 * caret can be pointed at the occurrence. The position is only claimed when the
 * trigger occurs exactly once: several matches mean we cannot honestly say
 * which one the note is about.
 */
function notePattern(note: string): { file: SourceFile; pattern: RegExp } | null {
  // A dropped element matches its OPENING tag; a dropped orphan closer matches
  // the closing tag. Matching either would count one element as two hits and
  // wrongly report the note as ambiguous.
  const element = /^dropped <([a-z0-9-]+)> element$/i.exec(note);
  if (element) return { file: 'html', pattern: new RegExp(`<${escapeRe(element[1])}\\b`, 'gi') };

  const orphan = /^dropped <\/([a-z0-9-]+)> tag$/i.exec(note);
  if (orphan) return { file: 'html', pattern: new RegExp(`<\\/${escapeRe(orphan[1])}\\s*>`, 'gi') };

  const atRule = /^dropped @([a-z-]+)(?:\s.*)?$/i.exec(note);
  if (atRule) return { file: 'css', pattern: new RegExp(`@${escapeRe(atRule[1])}\\b`, 'gi') };

  const handler = /^dropped event handler ([a-z0-9-]+)$/i.exec(note);
  if (handler) return { file: 'html', pattern: new RegExp(`\\b${escapeRe(handler[1])}\\s*=`, 'gi') };

  const attr = /^dropped attribute ([a-z0-9:_-]+)$/i.exec(note);
  if (attr) return { file: 'html', pattern: new RegExp(`\\b${escapeRe(attr[1])}\\s*=`, 'gi') };

  const href = /^dropped external\/executable ([a-z0-9:-]+)$/i.exec(note);
  if (href) return { file: 'html', pattern: new RegExp(`\\b${escapeRe(href[1])}\\s*=`, 'gi') };

  if (/^dropped invalid data-r1-id$/i.test(note)) {
    return { file: 'html', pattern: /data-r1-id\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi };
  }
  if (/^dropped executable css declaration$/i.test(note)) {
    return { file: 'css', pattern: /(?:behavior|expression|-moz-binding|filter)\s*:/gi };
  }
  if (/^dropped remote url\(\)$/i.test(note)) {
    return { file: 'css', pattern: /url\(\s*(?:"[^"]*"|'[^']*'|[^)]*)\s*\)/gi };
  }
  return null;
}

function locateNote(note: string, sources: Record<SourceFile, string>): SourceDiagnostic | null {
  const found = notePattern(note);
  if (!found) return null;
  const { file, pattern } = found;
  const text = sources[file];
  const first = text.search(pattern);
  if (first < 0) return unlocated(file, 'warning', note, false);
  pattern.lastIndex = 0;
  const second = text.slice(first + 1).search(pattern);
  // Exactly one occurrence: the position is measured, so it can be claimed.
  if (second < 0) return at(file, text, 'warning', note, first, false);
  return unlocated(file, 'warning', note, false);
}

/** The sanitizer's messages name the language they are about. */
function fileForSanitizerError(message: string): SourceFile {
  if (/^js\b/i.test(message)) return 'js';
  if (/^css\b/i.test(message)) return 'css';
  if (/^html\b/i.test(message)) return 'html';
  return 'html';
}

function escapeRe(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
}

/**
 * Analyse a slide-source draft. Runs the same sanitizer the Apply path runs, so
 * the Problems panel and the write decision can never disagree.
 */
export function analyzeSlideSource(
  raw: { html?: unknown; css?: unknown; js?: unknown },
  scope: string,
): SlideSourceAnalysis {
  const html = typeof raw.html === 'string' ? raw.html : '';
  const css = typeof raw.css === 'string' ? raw.css : '';
  const js = typeof raw.js === 'string' ? raw.js : '';
  const sources: Record<SourceFile, string> = { html, css, js };
  const diagnostics: SourceDiagnostic[] = [];

  // Per-field size limits. The sanitizer merges these into one message, so the
  // IDE attributes them itself while running the same numbers it will enforce.
  for (const file of ['html', 'css', 'js'] as SourceFile[]) {
    const limit = LIMITS[file];
    const len = sources[file].length;
    if (len > limit) {
      diagnostics.push(
        unlocated(
          file,
          'error',
          `${SOURCE_FILES[file]} is ${len} characters — the limit for slide source is ${limit}`,
          true,
        ),
      );
    }
  }

  // Behaviour policy, positioned.
  for (const hit of locateJsPolicyHits(js)) {
    diagnostics.push(
      at(
        'js',
        js,
        'error',
        `Unsafe operation \`${hit.token}\` — slide scripts stay offline and inert`,
        hit.index,
        true,
      ),
    );
  }
  const closing = locateClosingScriptTag(js);
  if (closing >= 0) {
    diagnostics.push(at('js', js, 'error', 'A closing script tag may not appear in slide source', closing, true));
  }
  const syntax = jsSyntaxErrorMessage(js);
  if (syntax) {
    // V8 gives us the message but no position. Report it honestly.
    diagnostics.push(unlocated('js', 'error', `JavaScript syntax error: ${syntax}`, true));
  }

  // Now the sanitizer, for the authoritative pass/fail decision and its notes.
  const res = sanitizeSlideSource({ html, css, js }, scope);
  // The author wrote markup but the allowlist refused all of it: writing that
  // would store an empty scene and erase the slide's content. Blocking here is
  // the same decision `set_slide_source` makes, made where Apply asks for it.
  const erased = res.ok && erasedScene(html, res.value.html);

  if (!res.ok) {
    // The sanitizer reports its failures as flat strings with no field, so
    // attribute each to the language its message names. Anything unrecognised
    // is reported without a position rather than pointed at the wrong file.
    for (const err of res.errors) {
      if (/size limits/.test(err) && diagnostics.some((d) => d.blocking)) continue;
      diagnostics.push(unlocated(fileForSanitizerError(err), 'error', err, true));
    }
  }

  // `sanitizeSlideSource` carries no notes on the error path, so a JavaScript
  // policy block would otherwise hide every markup warning. Run the two
  // sanitizers directly to keep the Problems list complete either way.
  const notes = res.ok
    ? res.notes
    : [...sanitizeCustomHtml(html).notes, ...sanitizeCustomCss(css, scope).notes];

  for (const note of notes) {
    const located = locateNote(note, sources);
    diagnostics.push(located ?? unlocated('html', 'warning', note, false));
  }

  if (erased) {
    diagnostics.push(unlocated('html', 'error', ERASED_SCENE_ERROR, true));
  }

  return {
    diagnostics,
    blocked: diagnostics.some((d) => d.blocking),
    sanitized: res.ok && !erased ? res.value : null,
    notes,
  };
}

/** Errors first, then warnings, each ordered by position — Problems order. */
export function sortDiagnostics(list: SourceDiagnostic[]): SourceDiagnostic[] {
  const rank: Record<DiagnosticSeverity, number> = { error: 0, warning: 1 };
  return [...list].sort(
    (a, b) => rank[a.severity] - rank[b.severity] || a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column,
  );
}

export function countBySeverity(list: SourceDiagnostic[]): { errors: number; warnings: number } {
  let errors = 0;
  let warnings = 0;
  for (const d of list) {
    if (d.severity === 'error') errors += 1;
    else warnings += 1;
  }
  return { errors, warnings };
}
