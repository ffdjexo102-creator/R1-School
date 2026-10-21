// ─── Lenient JSON escape repair for LLM responses ───────────────────────────
// Gemini (and OpenAI-compatible) models frequently emit lesson JSON whose
// string values contain RAW backslashes instead of the JSON-escaped
// backslashes the grammar requires. Lesson content is the worst case: LaTeX
// math is written as \frac, \sqrt, \alpha, \theta, \beta, \nu ... and code or
// Windows paths add more bare backslashes (C:\Users\...).
//
// Two distinct failure modes:
//   1. INVALID escapes (`\s`, `\a`, `\p`, `\l`, `\d`, ...) make JSON.parse
//      throw: SyntaxError: Bad escaped character in JSON.
//   2. VALID-but-poorly-chosen escapes silently corrupt content:
//      `\frac` parses as a form feed + "rac", `\text` as a tab + "ext",
//      `\beta` as a backspace + "eta", `\nu` as a newline + "u". The parse
//      "succeeds" and corrupted math is stored in the lesson.
//
// repairJsonText() is a bounded single-pass scanner that fixes BOTH without
// ever removing or rewriting educational content: it only ever inserts the
// escape character(s) the JSON grammar requires and preserves every other
// byte verbatim. It never uses eval, never rewrites math semantics, and it
// keeps already-valid sequences (\\, \", \n, \uXXXX) untouched.

/** Single-letter JSON escapes that can masquerade as raw LaTeX commands. */
const VALID_JSON_ESCAPES = new Set(['"', '\\', '/', 'b', 'f', 'n', 'r', 't', 'u']);

/**
 * Known LaTeX command names (case-sensitive, lowercase) that GEMINI-CLASS
 * models write as raw `\command` inside JSON strings. Only commands whose
 * first letter collides with a valid JSON control escape (b, f, n, r, t)
 * need this list — every other command (`\sqrt`, `\alpha`, `\delta`, ...)
 * already produces an INVALID escape that is doubled by rule 1 below.
 *
 * The name is matched against the FULL letter run after the backslash, so
 * `\n` + "Next line" (run "nNext") can never match: the real word letters
 * glue onto the escape letter and the run stops being exactly a command.
 */
const LATEX_COMMANDS = new Set([
  // b
  'begin', 'beta', 'binom', 'bmatrix', 'bm', 'bmod', 'boldsymbol', 'bot', 'boxed', 'bullet',
  'big', 'bigcap', 'bigcup', 'bigg', 'biggl', 'bigl', 'bigm', 'bigr', 'bigoplus', 'bigotimes',
  // f
  'frac', 'forall',
  // n
  'nabla', 'natural', 'ne', 'neg', 'neq', 'nexists', 'newline', 'ni', 'nmid', 'notin', 'nu',
  // r
  'rho', 'rgroup', 'rangle', 'rbrace', 'rbrack', 'rceil', 'rfloor', 'right', 'rightarrow', 'rightleftharpoons',
  // t
  'tan', 'tanh', 'tau', 'tfrac', 'text', 'textbf', 'textit', 'textrm', 'textstyle', 'texttt',
  'theta', 'thickspace', 'thinspace', 'tilde', 'times', 'to', 'top',
]);

function isAsciiLetter(ch: string | undefined): boolean {
  return typeof ch === 'string' && ((ch >= 'a' && ch <= 'z') || (ch >= 'A' && ch <= 'Z'));
}

/** Maximal ASCII letter run starting at `from`. */
function letterRun(text: string, from: number): string {
  let end = from;
  while (end < text.length && isAsciiLetter(text[end])) end += 1;
  return text.slice(from, end);
}

function controlEscape(ch: string): string {
  switch (ch) {
    case '\n': return '\\n';
    case '\r': return '\\r';
    case '\t': return '\\t';
    case '\b': return '\\b';
    case '\f': return '\\f';
    default: {
      const hex = ch.charCodeAt(0).toString(16).padStart(4, '0');
      return `\\u${hex}`;
    }
  }
}

/**
 * Repair malformed JSON escapes while preserving content byte-for-byte
 * wherever the text is already valid. This is content-neutral: it never
 * strips notation, never rewrites math, never substitutes words.
 */
export function repairJsonText(raw: string): string {
  const out: string[] = [];
  let inString = false;
  // Path mode: after "X:\\" inside a string value the model is almost surely
  // writing a Windows path ("C:\\Users\\student\\r1\\..."), where every
  // backslash — including \new, \r1, \temp — is a literal separator. It ends
  // at whitespace, punctuation, or the closing quote, so LaTeX math or code
  // elsewhere in the same string is never affected.
  let pathMode = false;
  const PATH_BREAK = new Set([' ', '\t', '\n', '\r', '(', ')', ';', ',', '<', '>']);

  for (let i = 0; i < raw.length; i += 1) {
    const ch = raw[i];
    if (!inString) {
      out.push(ch);
      if (ch === '"') inString = true;
      continue;
    }

    if (ch === '"') {
      inString = false;
      pathMode = false;
      out.push(ch);
      continue;
    }

    // Rule 5 (path mode) — every lone backslash is a literal path separator.
    // An already-escaped pair (\\) is kept verbatim so previously valid JSON
    // is never re-expanded.
    if (pathMode && ch === '\\') {
      const next = raw[i + 1];
      if (next === '\\') {
        out.push(ch, next);
        i += 1;
        continue;
      }
      out.push('\\\\', next ?? '');
      i += next === undefined ? 0 : 1;
      continue;
    }
    if (pathMode && PATH_BREAK.has(ch)) {
      pathMode = false;
    }

    if (ch === '\\') {
      const next = raw[i + 1];
      // Rule 1 — invalid escape (`\s`, `\a`, `\d`, C:\Users, ...): double the
      // backslash so the string gains a literal backslash instead of throwing
      // "Bad escaped character in JSON".
      if (next === undefined || !VALID_JSON_ESCAPES.has(next)) {
        out.push('\\\\', next ?? '');
        i += next === undefined ? 0 : 1;
        continue;
      }

      // Rule 2 — valid control escape that is really a LaTeX command word:
      // `\frac` (form feed + "rac"), `\theta` (tab + "heta"), `\beta`,
      // `\nu`, `\tan` ... Distinguishing heuristic: the WHOLE letter run
      // after the backslash must be exactly a known LaTeX command name. A
      // genuine `\n` escape followed by a real word glues the word onto the
      // escape letter ("n" + "Next" = "nNext"), which never equals a command
      // name — so real newlines survive.
      if ((next === 'b' || next === 'f' || next === 'n' || next === 'r' || next === 't') && isAsciiLetter(raw[i + 2])) {
        const run = letterRun(raw, i + 1);
        if (LATEX_COMMANDS.has(run)) {
          out.push('\\\\', run);
          i += run.length;
          continue;
        }
      }

      // Rule 3 — `\u` that is not followed by four hex digits is not a real
      // escape either (`\uparrow`, `\unlhd`): make it a literal backslash.
      if (next === 'u' && !/^[0-9a-fA-F]{4}/.test(raw.slice(i + 2, i + 6))) {
        out.push('\\\\', next);
        i += 1;
        continue;
      }

      // Genuine escape (\\, \", \/, \b, \f, \n, \r, \t, \uXXXX): keep pair.
      out.push(ch, next);
      i += 1;
      continue;
    }

    // Rule 4 — literal control characters inside a string (raw newline, tab,
    // carriage return that models emit inside long markdown/code content)
    // must be escaped or JSON.parse rejects the string outright.
    if (ch.charCodeAt(0) < 0x20) {
      out.push(controlEscape(ch));
      continue;
    }

    // Detect a Windows drive prefix ("C:\") while staying inside the string.
    if (/[A-Za-z]/.test(ch) && raw[i + 1] === ':' && raw[i + 2] === '\\') {
      pathMode = true;
    }

    out.push(ch);
  }

  return out.join('');
}
