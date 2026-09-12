/**
 * R1 Preview Engine — renders browser-native projects (HTML/CSS/JS) directly
 * in the browser, isolated from the R1 application.
 *
 * Isolation model:
 *   * Preview HTML is served from Blob URLs (opaque origin).
 *   * The iframe uses sandbox="allow-scripts" ONLY — no allow-same-origin,
 *     so preview code gets a fresh opaque origin every load: no access to
 *     R1 cookies, localStorage, Supabase sessions, or any credentials.
 *   * Errors are reported via postMessage (validated against the iframe's
 *     contentWindow by the host component).
 *   * Relative asset references (scripts, stylesheets, images) are rewritten
 *     to per-file Blob URLs. Remote https: CDN scripts (e.g. opt-in React
 *     runtime) keep working; page-to-R1 communication stays impossible.
 */

export interface PreviewInputFile {
  path: string;
  content: string;
}

export interface PreviewOptions {
  /** Entry document. Defaults to index.html. */
  entry?: string;
  /** Inject a React 18 importmap (esm.sh) for JSX-free React projects. */
  reactCdn?: boolean;
}

export type PreviewBuild =
  | { ok: true; html: string; entry: string; warnings: string[] }
  | { ok: false; error: string };

export const PREVIEW_SANDBOX = 'allow-scripts';

const ABS_URL = /^(?:[a-z][a-z0-9+.-]*:|\/\/|#|data:|blob:)/i;

function normalize(p: string): string {
  return p.replace(/\\/g, '/').replace(/^\.\//, '').replace(/^\/+/, '');
}

/** Resolve a relative asset reference against the entry document's folder. */
export function resolveRelative(entryPath: string, ref: string): string | null {
  const clean = ref.split('#')[0].split('?')[0].trim();
  if (!clean || ABS_URL.test(clean)) return null;
  if (clean.startsWith('/')) return normalize(clean);
  const dir = entryPath.includes('/') ? entryPath.slice(0, entryPath.lastIndexOf('/')) : '';
  const parts: string[] = [...(dir ? dir.split('/') : []), ...clean.split('/')];
  const out: string[] = [];
  for (const part of parts) {
    if (!part || part === '.') continue;
    if (part === '..') {
      if (out.length === 0) return null;
      out.pop();
      continue;
    }
    out.push(part);
  }
  return out.join('/');
}

const ERROR_HOOK = `<script>(function(){function send(m){try{parent.postMessage({source:'r1-preview-error',message:String(m&&m.message||m).slice(0,500)},'*');}catch(e){}}window.addEventListener('error',function(e){send(e.error||e.message);});window.addEventListener('unhandledrejection',function(e){send(e.reason);});})();</script>`;

const REACT_IMPORTMAP = `<script type="importmap">{"imports":{"react":"https://esm.sh/react@18.3.1","react-dom":"https://esm.sh/react-dom@18.3.1","react-dom/client":"https://esm.sh/react-dom@18.3.1/client","react/jsx-runtime":"https://esm.sh/react@18.3.1/jsx-runtime"}}</script>`;

/**
 * Rewrite relative asset URLs in an HTML document.
 * `toUrl` maps a resolved project path to its Blob URL (or null to keep).
 */
export function rewriteAssetUrls(html: string, entryPath: string, toUrl: (resolved: string) => string | null): string {
  return html.replace(
    /((?:src|href)\s*=\s*["'])([^"']+)(["'])/gi,
    (match, open: string, ref: string, close: string) => {
      const resolved = resolveRelative(entryPath, ref);
      if (!resolved) return match;
      const url = toUrl(resolved);
      return url ? `${open}${url}${close}` : match;
    }
  );
}

function generatedShell(files: Map<string, string>): string | null {
  const hasCss = [...files.keys()].some((p) => p.toLowerCase().endsWith('.css'));
  const js = [...files.keys()].find((p) => /^(script|main|app|index)\.(m?js)$/i.test(p));
  if (!hasCss && !js) return null;
  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>Preview</title>
${hasCss ? '<link rel="stylesheet" href="STYLES_PLACEHOLDER" />' : ''}
</head>
<body>
<div id="root"></div>
<div id="app"></div>
${js ? `<script type="module" src="${js}"></script>` : ''}
</body>
</html>`;
}

export function buildPreviewDocument(
  files: PreviewInputFile[],
  options: PreviewOptions = {}
): PreviewBuild {
  const byPath = new Map<string, string>();
  for (const f of files) byPath.set(normalize(f.path), f.content);
  if (byPath.size === 0) return { ok: false, error: 'This project has no files yet.' };

  const warnings: string[] = [];
  const entryName = normalize(options.entry || 'index.html');
  let entry = byPath.get(entryName);
  let entryPath = entryName;
  let generated = false;

  if (entry === undefined) {
    const firstHtml = [...byPath.keys()].find((p) => p.toLowerCase().endsWith('.html'));
    if (firstHtml) {
      entry = byPath.get(firstHtml);
      entryPath = firstHtml;
      warnings.push(`No index.html — previewing ${firstHtml}.`);
    } else {
      const shell = generatedShell(byPath);
      if (!shell) {
        return {
          ok: false,
          error: 'Preview needs an index.html (or a script.js / styles.css to wrap).',
        };
      }
      // Fill the stylesheet placeholder with the first css file found.
      const css = [...byPath.keys()].find((p) => p.toLowerCase().endsWith('.css'));
      entry = css ? shell.replace('STYLES_PLACEHOLDER', css) : shell.replace(/<link[^>]*STYLES_PLACEHOLDER[^>]*>\n?/, '');
      entryPath = '__r1_generated__.html';
      generated = true;
    }
  }

  let html = entry as string;
  // Inject the error hook as early as possible.
  if (/<head[^>]*>/i.test(html)) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}${ERROR_HOOK}`);
  } else if (/<html[^>]*>/i.test(html)) {
    html = html.replace(/<html[^>]*>/i, (m) => `${m}<head>${ERROR_HOOK}</head>`);
  } else {
    html = `<head>${ERROR_HOOK}</head>${html}`;
  }
  if (options.reactCdn) {
    html = html.replace(/<head[^>]*>/i, (m) => `${m}${REACT_IMPORTMAP}`);
  }
  if (generated) warnings.push('Entry document was generated from project scripts/styles.');
  return { ok: true, html, entry: entryPath, warnings };
}
