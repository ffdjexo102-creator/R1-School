const FORBIDDEN_ELEMENTS = [
  'script',
  'foreignobject',
  'iframe',
  'object',
  'embed',
  'link',
  'meta',
  'style',
  'animate',
  'animatetransform',
  'set',
];

export interface SvgSanitizeResult {
  sanitizedSvg: string;
  strippedElements: string[];
  strippedAttributes: string[];
  safe: boolean;
}

/**
 * Strict SVG sanitizer removing script execution, foreignObject, event handlers,
 * javascript:/vbscript:/data:text/html URLs, and external network references.
 */
export function sanitizeSvg(rawSvg: string): SvgSanitizeResult {
  const strippedElements: string[] = [];
  const strippedAttributes: string[] = [];
  let svg = rawSvg;

  // Strip comments (can hide conditional payloads or obfuscated tags)
  svg = svg.replace(/<!--[\s\S]*?-->/g, '');

  // Strip forbidden paired elements and self-closing elements
  for (const tag of FORBIDDEN_ELEMENTS) {
    const pairedRe = new RegExp(`<\\s*${tag}\\b[^>]*>[\\s\\S]*?<\\s*\\/\\s*${tag}\\s*>`, 'gi');
    const selfCloseRe = new RegExp(`<\\s*${tag}\\b[^>]*\\/?>`, 'gi');
    if (pairedRe.test(svg)) {
      strippedElements.push(tag);
      svg = svg.replace(pairedRe, '');
    }
    if (selfCloseRe.test(svg)) {
      if (!strippedElements.includes(tag)) strippedElements.push(tag);
      svg = svg.replace(selfCloseRe, '');
    }
  }

  // Strip inline event handler attributes (on*="...", on*='...', on*=unquoted)
  svg = svg.replace(/\s+(on[a-z0-9_-]+)\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, (_m, attr: string) => {
    strippedAttributes.push(attr.toLowerCase());
    return '';
  });

  // Strip dangerous or external href / xlink:href / src / data attributes
  svg = svg.replace(
    /\s+((?:xlink:)?href|src|data)\s*=\s*("([^"]*)"|'([^']*)'|([^\s>]+))/gi,
    (match, attr: string, _full: string, dq?: string, sq?: string, uq?: string) => {
      const value = (dq ?? sq ?? uq ?? '').trim();
      const lower = value.toLowerCase();
      // Only allow same-document fragment references (#id)
      if (value.startsWith('#')) return match;
      if (
        lower.startsWith('javascript:') ||
        lower.startsWith('vbscript:') ||
        lower.startsWith('http://') ||
        lower.startsWith('https://') ||
        lower.startsWith('//') ||
        lower.startsWith('data:')
      ) {
        strippedAttributes.push(attr.toLowerCase());
        return '';
      }
      strippedAttributes.push(attr.toLowerCase());
      return '';
    },
  );

  // Strip @import or external url(...) inside inline style attributes
  svg = svg.replace(/\sstyle\s*=\s*("([^"]*)"|'([^']*)')/gi, (match, _full: string, dq?: string, sq?: string) => {
    const val = dq ?? sq ?? '';
    if (/@import|url\s*\(\s*['"]?\s*(?:https?:|\/\/|javascript:|data:)/i.test(val)) {
      strippedAttributes.push('style');
      return '';
    }
    return match;
  });

  return {
    sanitizedSvg: svg.trim(),
    strippedElements,
    strippedAttributes,
    safe: strippedElements.length === 0 && strippedAttributes.length === 0,
  };
}
