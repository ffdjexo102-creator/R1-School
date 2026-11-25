/**
 * Normalize LaTeX delimiters (`\[...\]` and `\(...\)`) into standard
 * `remark-math` delimiters (`$$...$$` and `$...$`) without mutating
 * fenced code blocks or inline code spans, and safely handle unclosed
 * trailing display math during token streaming.
 */

function normalizeNonCodeSegment(segment: string): string {
  // 1. Convert complete display blocks: \[ ... \] -> \n$$\n...\n$$\n
  let out = segment.replace(/\\\[([\s\S]*?)\\\]/g, (_full, inner: string) => {
    const trimmed = inner.trim();
    return `\n$$\n${trimmed}\n$$\n`;
  });

  // 1b. Promote standalone single-line $$...$$ paragraphs to multiline display
  // blocks so remark-math v6 renders them as `.katex-display` rather than inline.
  out = out.replace(/^[ \t]*\$\$([^\n$]+?)\$\$[ \t]*$/gm, (_full, inner: string) => {
    return `\n$$\n${inner.trim()}\n$$\n`;
  });

  // 2. Convert complete inline math: \( ... \) -> $...$
  out = out.replace(/\\\(([\s\S]*?)\\\)/g, (_full, inner: string) => {
    const trimmed = inner.trim().replace(/\s*\n\s*/g, ' ');
    return `$${trimmed}$`;
  });

  // 3. Gracefully close an unclosed trailing \[ during live streaming
  const openBracketIdx = out.lastIndexOf('\\[');
  if (openBracketIdx !== -1 && out.indexOf('\\]', openBracketIdx + 2) === -1) {
    const before = out.slice(0, openBracketIdx);
    const trailing = out.slice(openBracketIdx + 2).trim();
    if (trailing.length > 0) {
      out = `${before}\n$$\n${trailing}\n$$\n`;
    }
  }

  return out;
}

/**
 * Normalize LaTeX delimiters in a Markdown string while preserving fenced code
 * blocks and inline code spans intact.
 */
export function normalizeMathMarkdown(raw: string): string {
  if (!raw) return '';
  if (!raw.includes('\\[') && !raw.includes('\\(') && !raw.includes('$$')) {
    return raw;
  }

  // Split by fenced code blocks (```...```) and inline code spans (`...`)
  // so code examples containing \[ or \( are never altered.
  const codePattern = /(```[\s\S]*?(?:```|$)|`[^`\n]+`)/g;
  let result = '';
  let lastIndex = 0;
  let match: RegExpExecArray | null;

  while ((match = codePattern.exec(raw)) !== null) {
    if (match.index > lastIndex) {
      result += normalizeNonCodeSegment(raw.slice(lastIndex, match.index));
    }
    result += match[0];
    lastIndex = match.index + match[0].length;
  }

  if (lastIndex < raw.length) {
    result += normalizeNonCodeSegment(raw.slice(lastIndex));
  }

  return result;
}
