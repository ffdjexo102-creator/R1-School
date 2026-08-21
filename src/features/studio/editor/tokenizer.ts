/**
 * R1 Studio — syntax tokenizer.
 *
 * A dependency-free, CSP-safe tokenizer for the Studio editor (Monaco/
 * CodeMirror cannot be loaded under R1 University's strict Content-Security-
 * Policy and were unavailable as local packages). Produces per-line token
 * arrays consumed by highlight.ts to render the code layer behind the
 * editing textarea.
 *
 * Pure module — unit-tested in tokenizer.test.ts.
 */

import type { EditorLanguage } from '@/features/studio/storage/path-utils';

export type TokenType =
  | 'plain'
  | 'comment'
  | 'string'
  | 'number'
  | 'keyword'
  | 'literal'
  | 'tag'
  | 'attr'
  | 'punct'
  | 'func'
  | 'prop'
  | 'selector'
  | 'atrule'
  | 'heading'
  | 'quote'
  | 'link'
  | 'bold'
  | 'inlineCode';

export interface Token {
  type: TokenType;
  value: string;
}

export interface LineTokenizer {
  tokenizeLine(line: string): Token[];
}

const JS_KEYWORDS = new Set([
  'abstract', 'async', 'await', 'break', 'case', 'catch', 'class', 'const', 'continue',
  'debugger', 'default', 'delete', 'do', 'else', 'enum', 'export', 'extends', 'false',
  'finally', 'for', 'function', 'from', 'get', 'if', 'implements', 'import', 'in',
  'instanceof', 'interface', 'let', 'new', 'null', 'of', 'private', 'protected',
  'public', 'readonly', 'return', 'set', 'static', 'super', 'switch', 'this', 'throw',
  'true', 'try', 'type', 'typeof', 'undefined', 'var', 'void', 'while', 'with', 'yield',
]);
const JS_LITERALS = new Set(['true', 'false', 'null', 'undefined', 'NaN', 'Infinity']);

class JsTokenizer implements LineTokenizer {
  private state: 'normal' | 'blockComment' | 'template' = 'normal';

  tokenizeLine(line: string): Token[] {
    const tokens: Token[] = [];
    const push = (type: TokenType, value: string) => {
      if (value) tokens.push({ type, value });
    };
    let rest = line;

    if (this.state === 'blockComment') {
      const end = rest.indexOf('*/');
      if (end === -1) {
        push('comment', rest);
        return tokens;
      }
      push('comment', rest.slice(0, end + 2));
      rest = rest.slice(end + 2);
      this.state = 'normal';
    }

    if (this.state === 'template') {
      const end = this.findTemplateEnd(rest);
      if (end === -1) {
        push('string', rest);
        return tokens;
      }
      push('string', rest.slice(0, end + 1));
      rest = rest.slice(end + 1);
      this.state = 'normal';
    }

    let i = 0;
    let buffer = '';
    let bufferType: TokenType = 'plain';
    const flush = () => {
      push(bufferType, buffer);
      buffer = '';
      bufferType = 'plain';
    };

    while (i < rest.length) {
      const ch = rest[i];
      const next = rest[i + 1];

      // Comments
      if (ch === '/' && next === '/') {
        flush();
        push('comment', rest.slice(i));
        return tokens;
      }
      if (ch === '/' && next === '*') {
        flush();
        const end = rest.indexOf('*/', i + 2);
        if (end === -1) {
          push('comment', rest.slice(i));
          this.state = 'blockComment';
          return tokens;
        }
        push('comment', rest.slice(i, end + 2));
        i = end + 2;
        continue;
      }

      // Strings
      if (ch === '"' || ch === "'") {
        flush();
        const end = this.findStringEnd(rest, i, ch);
        if (end === -1) {
          push('string', rest.slice(i));
          return tokens;
        }
        push('string', rest.slice(i, end + 1));
        i = end + 1;
        continue;
      }
      if (ch === '`') {
        flush();
        const end = this.findTemplateEnd(rest, i);
        if (end === -1) {
          push('string', rest.slice(i));
          this.state = 'template';
          return tokens;
        }
        push('string', rest.slice(i, end + 1));
        i = end + 1;
        continue;
      }

      // Numbers
      if (/[0-9]/.test(ch)) {
        flush();
        let j = i + 1;
        while (j < rest.length && /[0-9a-fA-FxXoObB._]/.test(rest[j])) j += 1;
        push('number', rest.slice(i, j));
        i = j;
        continue;
      }

      // Identifiers / keywords
      if (/[A-Za-z_$]/.test(ch)) {
        flush();
        let j = i + 1;
        while (j < rest.length && /[A-Za-z0-9_$]/.test(rest[j])) j += 1;
        const word = rest.slice(i, j);
        let k = j;
        while (k < rest.length && rest[k] === ' ') k += 1;
        if (JS_LITERALS.has(word)) {
          push('literal', word);
        } else if (JS_KEYWORDS.has(word)) {
          push('keyword', word);
        } else if (rest[k] === '(') {
          push('func', word);
        } else {
          push('plain', word);
        }
        i = j;
        continue;
      }

      // Everything else accumulates as punctuation/plain.
      if (bufferType !== 'punct') flush();
      bufferType = 'punct';
      buffer += ch;
      i += 1;
    }
    flush();
    return tokens;
  }

  private findStringEnd(line: string, start: number, quote: string): number {
    for (let i = start + 1; i < line.length; i += 1) {
      if (line[i] === '\\') {
        i += 1;
        continue;
      }
      if (line[i] === quote) return i;
    }
    return -1;
  }

  private findTemplateEnd(line: string, start = -1): number {
    for (let i = start + 1; i < line.length; i += 1) {
      if (line[i] === '\\') {
        i += 1;
        continue;
      }
      if (line[i] === '`') return i;
    }
    return -1;
  }
}

// ─── CSS ─────────────────────────────────────────────────────────────────────

class CssTokenizer implements LineTokenizer {
  private depth = 0;
  private inBlockComment = false;

  tokenizeLine(line: string): Token[] {
    const tokens: Token[] = [];
    const push = (type: TokenType, value: string) => {
      if (value) tokens.push({ type, value });
    };

    let i = 0;
    let buffer = '';
    let bufferType: TokenType = 'plain';
    const flush = () => {
      push(bufferType, buffer);
      buffer = '';
      bufferType = 'plain';
    };

    while (i < line.length) {
      const ch = line[i];
      const next = line[i + 1];

      if (this.inBlockComment) {
        const end = line.indexOf('*/', i);
        if (end === -1) {
          push('comment', line.slice(i));
          return tokens;
        }
        push('comment', line.slice(i, end + 2));
        i = end + 2;
        this.inBlockComment = false;
        continue;
      }
      if (ch === '/' && next === '*') {
        flush();
        const end = line.indexOf('*/', i + 2);
        if (end === -1) {
          push('comment', line.slice(i));
          this.inBlockComment = true;
          return tokens;
        }
        push('comment', line.slice(i, end + 2));
        i = end + 2;
        continue;
      }

      if (ch === '"' || ch === "'") {
        flush();
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === ch) break;
          j += 1;
        }
        push('string', line.slice(i, Math.min(j + 1, line.length)));
        i = j + 1;
        continue;
      }

      if (ch === '{') {
        flush();
        push('punct', '{');
        this.depth += 1;
        i += 1;
        continue;
      }
      if (ch === '}') {
        flush();
        push('punct', '}');
        this.depth = Math.max(0, this.depth - 1);
        i += 1;
        continue;
      }

      if (this.depth === 0) {
        // Selector / at-rule context.
        if (ch === '@') {
          flush();
          let j = i + 1;
          while (j < line.length && /[a-zA-Z-]/.test(line[j])) j += 1;
          push('atrule', line.slice(i, j));
          i = j;
          continue;
        }
        if (bufferType !== 'selector' && buffer.trim().length === 0 && ch.trim().length === 0) {
          bufferType = 'plain';
        } else if (!/[\s,>+~()=:.[\]]/.test(ch)) {
          if (bufferType !== 'selector') flush();
          bufferType = 'selector';
          buffer += ch;
          i += 1;
          continue;
        }
        bufferType = bufferType === 'selector' ? 'selector' : 'plain';
        buffer += ch;
        i += 1;
        continue;
      }

      // Declaration context: property before ':', value after.
      if (ch === ':') {
        const isProp = bufferType === 'prop' || (buffer.length > 0 && !buffer.includes(':'));
        flush();
        push(isProp ? 'attr' : 'punct', ':');
        i += 1;
        continue;
      }
      if (ch === ';') {
        flush();
        push('punct', ';');
        i += 1;
        continue;
      }
      if (/[a-zA-Z-]/.test(ch) && bufferType === 'plain' && buffer.trim().length === 0) {
        bufferType = 'prop';
        buffer += ch;
        i += 1;
        continue;
      }
      if (/[-a-zA-Z0-9%.,#() ]/.test(ch)) {
        if (bufferType === 'plain') bufferType = 'plain';
        buffer += ch;
        i += 1;
        continue;
      }

      flush();
      push('punct', ch);
      i += 1;
    }
    flush();
    return tokens;
  }
}

// ─── HTML ────────────────────────────────────────────────────────────────────

class HtmlTokenizer implements LineTokenizer {
  private js = new JsTokenizer();
  private css = new CssTokenizer();
  /** Active embedded language between <script>/<style> and their close tag. */
  private embed: 'js' | 'css' | null = null;

  tokenizeLine(line: string): Token[] {
    if (this.embed) {
      const closePattern = this.embed === 'js' ? /<\/script/i : /<\/style/i;
      const match = closePattern.exec(line);
      if (!match) {
        return this.embed === 'js' ? this.js.tokenizeLine(line) : this.css.tokenizeLine(line);
      }
      const before = line.slice(0, match.index);
      const rest = line.slice(match.index);
      const embedded =
        this.embed === 'js' ? this.js.tokenizeLine(before) : this.css.tokenizeLine(before);
      this.embed = null;
      return [...embedded, ...this.tokenizeRest(rest)];
    }
    return this.tokenizeRest(line);
  }

  /** Tokenize text/tag content until the line ends. */
  private tokenizeRest(line: string): Token[] {
    const tokens: Token[] = [];
    const push = (type: TokenType, value: string) => {
      if (value) tokens.push({ type, value });
    };
    let i = 0;

    while (i < line.length) {
      const lt = line.indexOf('<', i);
      if (lt === -1) {
        push('plain', line.slice(i));
        break;
      }
      push('plain', line.slice(i, lt));

      if (line.startsWith('<!--', lt)) {
        const end = line.indexOf('-->', lt + 4);
        if (end === -1) {
          push('comment', line.slice(lt));
          break;
        }
        push('comment', line.slice(lt, end + 3));
        i = end + 3;
        continue;
      }

      const gt = line.indexOf('>', lt);
      if (gt === -1) {
        // Unterminated tag — treat remainder as tag content.
        this.tokenizeTagBody(line.slice(lt), push, false);
        break;
      }
      const tagSource = line.slice(lt, gt + 1);
      this.tokenizeTagBody(tagSource, push, true);
      i = gt + 1;
    }
    return tokens;
  }

  private tokenizeTagBody(source: string, push: (t: TokenType, v: string) => void, terminated: boolean): void {
    const tagMatch = /^<\/?\s*([a-zA-Z][a-zA-Z0-9-]*)/.exec(source);
    if (!tagMatch) {
      push('plain', source);
      return;
    }
    const tagName = tagMatch[1].toLowerCase();

    // Emit "<" + tag name.
    const openEnd = tagMatch[0].length;
    push('punct', source.slice(0, tagMatch[0].length - tagName.length));
    push('tag', tagName);

    // Attributes.
    let i = openEnd;
    const bodyEnd = terminated ? source.length - 1 : source.length;
    while (i < bodyEnd) {
      const attrMatch = /\s*([a-zA-Z_:][-a-zA-Z0-9_:.]*)\s*(=\s*("([^"]*)"|'([^']*)'))?/.exec(source.slice(i));
      if (!attrMatch || attrMatch.index === undefined) break;
      i += attrMatch.index + attrMatch[0].length;
      push('attr', attrMatch[1]);
      const value = attrMatch[4] ?? attrMatch[5];
      if (value !== undefined) {
        const quote = attrMatch[3]?.trim()[0] ?? '"';
        push('punct', '=');
        push('string', `${quote}${value}${quote}`);
      }
    }

    if (terminated) {
      push('punct', source.slice(bodyEnd));
    }

    if (tagName === 'script' && !source.startsWith('</')) this.embed = 'js';
    if (tagName === 'style' && !source.startsWith('</')) this.embed = 'css';
  }
}

// ─── JSON ────────────────────────────────────────────────────────────────────

class JsonTokenizer implements LineTokenizer {
  tokenizeLine(line: string): Token[] {
    const tokens: Token[] = [];
    const push = (type: TokenType, value: string) => {
      if (value) tokens.push({ type, value });
    };
    let expectKey = false; // inside an object, waiting for "key"
    let i = 0;

    while (i < line.length) {
      const ch = line[i];

      if (ch === '"' || ch === "'") {
        let j = i + 1;
        while (j < line.length) {
          if (line[j] === '\\') {
            j += 2;
            continue;
          }
          if (line[j] === ch) break;
          j += 1;
        }
        const raw = line.slice(i, Math.min(j + 1, line.length));
        push(expectKey ? 'prop' : 'string', raw);
        i = j + 1;
        continue;
      }
      if (/[0-9-]/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /[0-9.eE+-]/.test(line[j])) j += 1;
        push('number', line.slice(i, j));
        i = j;
        continue;
      }
      if (/[a-z]/.test(ch)) {
        let j = i + 1;
        while (j < line.length && /[a-z]/.test(line[j])) j += 1;
        push('literal', line.slice(i, j));
        i = j;
        continue;
      }
      if (ch === '{' || ch === '[') {
        expectKey = ch === '{';
        push('punct', ch);
        i += 1;
        continue;
      }
      if (ch === '}') {
        expectKey = false;
        push('punct', ch);
        i += 1;
        continue;
      }
      if (ch === ':') {
        expectKey = false;
        push('punct', ch);
        i += 1;
        continue;
      }
      if (ch === ',') {
        push('punct', ch);
        i += 1;
        continue;
      }
      push('plain', ch);
      i += 1;
    }
    return tokens;
  }
}

// ─── Markdown ────────────────────────────────────────────────────────────────

class MarkdownTokenizer implements LineTokenizer {
  private inFence = false;

  tokenizeLine(line: string): Token[] {
    if (this.inFence) {
      if (/^```/.test(line.trim())) {
        this.inFence = false;
        return [{ type: 'inlineCode', value: line }];
      }
      return [{ type: 'inlineCode', value: line }];
    }
    if (/^```/.test(line.trim())) {
      this.inFence = true;
      return [{ type: 'inlineCode', value: line }];
    }

    const heading = /^(#{1,6}\s)(.*)$/.exec(line);
    if (heading) {
      return [
        { type: 'heading', value: heading[1] },
        { type: 'heading', value: heading[2] },
      ];
    }
    if (/^\s*>/.test(line)) return [{ type: 'quote', value: line }];

    const tokens: Token[] = [];
    let rest = line;
    const linkPattern = /(\[[^\]]*\]\([^)]*\))|(\*\*[^*]+\*\*)|(`[^`]+`)/g;
    let lastIndex = 0;
    let match: RegExpExecArray | null;
    while ((match = linkPattern.exec(rest))) {
      if (match.index > lastIndex) {
        tokens.push({ type: 'plain', value: rest.slice(lastIndex, match.index) });
      }
      if (match[1]) tokens.push({ type: 'link', value: match[1] });
      else if (match[2]) tokens.push({ type: 'bold', value: match[2] });
      else tokens.push({ type: 'inlineCode', value: match[3] ?? '' });
      lastIndex = match.index + match[0].length;
    }
    if (lastIndex < rest.length) tokens.push({ type: 'plain', value: rest.slice(lastIndex) });
    return tokens;
  }
}

// ─── Factory ─────────────────────────────────────────────────────────────────

export function createTokenizer(lang: EditorLanguage): LineTokenizer {
  switch (lang) {
    case 'html':
      return new HtmlTokenizer();
    case 'css':
      return new CssTokenizer();
    case 'json':
      return new JsonTokenizer();
    case 'markdown':
      return new MarkdownTokenizer();
    case 'javascript':
    case 'typescript':
      return new JsTokenizer();
    default:
      return { tokenizeLine: (line: string) => (line ? [{ type: 'plain' as TokenType, value: line }] : []) };
  }
}

/** Tokenize a whole document into per-line token arrays. */
export function tokenizeDocument(content: string, lang: EditorLanguage): Token[][] {
  const tokenizer = createTokenizer(lang);
  return content.split('\n').map((line) => tokenizer.tokenizeLine(line));
}
