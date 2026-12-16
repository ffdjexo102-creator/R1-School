// ─── R1 Presentation Studio 4.0: Standalone Double-Click Offline HTML Exporter ─
// Pure TypeScript (browser & Node safe, zero `node:*` imports).
// Converts any verified `.r1pt` package into a single self-contained `.html`
// file that opens directly over `file://` in Brave, Chrome, Edge, Firefox, or
// Safari on a simple double-click with zero server, zero app install, and zero
// external network calls (`connect-src 'none'`).

import { AssetRefSchema, type AssetCategory } from './asset-registry';
import { detectSlideRtl } from './font-packs';
import { R1PT_OFFLINE_PLAYER_PATH } from './package-contract';
import type { VerifiedOfflineR1ptBundle } from './r1pt-web-verifier';
import { STAGE_BASELINE_CSS } from '../stage-baseline';
import { customCodeScope, slideSourceScope } from '../custom-code';

export interface StandaloneHtmlExportOptions {
  /** Optional `data:image/...` icon URI for browser tab / desktop shortcut favicon. */
  faviconDataUrl?: string;
}

export interface StandaloneHtmlExportResult {
  html: string;
  fileName: string;
  byteLength: number;
}

const STANDALONE_OFFLINE_CSP =
  "default-src 'none'; script-src 'unsafe-inline'; style-src 'unsafe-inline'; img-src data: blob:; font-src data:; media-src data: blob:; connect-src 'none'; frame-src 'none'; object-src 'none'; base-uri 'none'; form-action 'none'";

const B64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64Portable(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.byteLength; i += 3) {
    const b0 = bytes[i];
    const hasB1 = i + 1 < bytes.byteLength;
    const hasB2 = i + 2 < bytes.byteLength;
    const b1 = hasB1 ? bytes[i + 1] : 0;
    const b2 = hasB2 ? bytes[i + 2] : 0;
    const triplet = (b0 << 16) | (b1 << 8) | b2;
    out += B64_CHARS[(triplet >>> 18) & 0x3f];
    out += B64_CHARS[(triplet >>> 12) & 0x3f];
    out += hasB1 ? B64_CHARS[(triplet >>> 6) & 0x3f] : '=';
    out += hasB2 ? B64_CHARS[triplet & 0x3f] : '=';
  }
  return out;
}

function escapeHtmlText(v: string): string {
  return v
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

function escapeCloseTag(source: string, tagName: string): string {
  return source.replace(new RegExp(`<\\/${tagName}`, 'gi'), `<\\/${tagName}`);
}

function safeJsonForInlineScript(data: unknown): string {
  return JSON.stringify(data)
    .replace(/</g, '\\u003c')
    .replace(/\u2028/g, '\\u2028')
    .replace(/\u2029/g, '\\u2029');
}

function sanitizeSafeFavicon(url: string | undefined): string | null {
  if (!url) return null;
  const trimmed = url.trim();
  if (/^data:image\/(?:png|x-icon|jpeg|webp);base64,[A-Za-z0-9+/=]+$/i.test(trimmed)) {
    return trimmed;
  }
  return null;
}

function sanitizeSlugFilename(titleOrId: string): string {
  const ascii = titleOrId
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '')
    .slice(0, 64);
  return `${ascii || 'r1-presentation'}-offline.html`;
}

function injectHeadPreamble(html: string, preamble: string): string {
  const stripped = html
    .replace(/<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy["']?[^>]*>\s*/gi, '')
    .replace(/<link\b[^>]*rel\s*=\s*["']?icon["']?[^>]*>\s*/gi, '');
  if (/<head\b[^>]*>/i.test(stripped)) {
    return stripped.replace(/<head\b[^>]*>/i, (match) => `${match}\n${preamble}`);
  }
  if (/<html\b[^>]*>/i.test(stripped)) {
    return stripped.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>\n${preamble}\n</head>`);
  }
  return `<!DOCTYPE html><html><head>${preamble}</head><body>${stripped}</body></html>`;
}

export function buildStandaloneInteractiveBundleHtml(
  playerHtml: string,
  inlineAssetsBase64: Readonly<Record<string, string>>,
  options: { fontFaceCss?: string; faviconDataUrl?: string } = {},
): string {
  const safeFavicon = sanitizeSafeFavicon(options.faviconDataUrl);
  const faviconTag = safeFavicon ? `<link rel="icon" href="${escapeHtmlText(safeFavicon)}">` : '';
  const fontBlock = options.fontFaceCss
    ? `<style data-r1-embedded-fonts>${escapeCloseTag(options.fontFaceCss, 'style')}</style>`
    : '';
  const preamble = [
    `<meta http-equiv="Content-Security-Policy" content="${escapeHtmlText(STANDALONE_OFFLINE_CSP)}">`,
    faviconTag,
    fontBlock,
    `<script>window.__R1_INLINE_ASSETS_B64__=${safeJsonForInlineScript(inlineAssetsBase64)};</script>`,
  ]
    .filter(Boolean)
    .join('\n');

  return injectHeadPreamble(playerHtml, preamble);
}

function stripRemoteRefs(input: string): string {
  return input
    .replace(/<script\b[^>]*>[\s\S]*?<\/script>/gi, '')
    .replace(/\son[a-z]+\s*=\s*(?:"[^"]*"|'[^']*'|[^\s>]+)/gi, '')
    .replace(/javascript:/gi, '')
    .replace(/https?:\/\/[^\s"'<>)]+/gi, '');
}

function stripRemoteCss(input: string): string {
  return input.replace(/@import[^;]*;/gi, '').replace(/https?:\/\/[^\s"'<>)]+/gi, '');
}

/**
 * Convert a verified in-memory Studio 4.0 `.r1pt` bundle into a completely
 * self-contained single-file HTML presentation ready for double-clicking
 * offline in any modern browser over `file://`.
 */
export function exportBundleToStandaloneOfflineHtml(
  bundle: VerifiedOfflineR1ptBundle,
  options: StandaloneHtmlExportOptions = {},
): StandaloneHtmlExportResult {
  const fileName = sanitizeSlugFilename(bundle.presentation.title || bundle.presentation.id);
  const loadedFonts = bundle.assetLoader.loadThemeFonts(bundle.compiledTheme.spec, {
    preferDataUrl: true,
    registerDocumentFonts: false,
  });

  // Path A: Interactive 3D / bundled player package (`extensions.r1InteractiveBundle`)
  const ext = bundle.presentation.extensions?.r1InteractiveBundle;
  if (ext && typeof ext === 'object' && !Array.isArray(ext)) {
    const rec = ext as Record<string, unknown>;
    if (
      rec.entrypoint === R1PT_OFFLINE_PLAYER_PATH &&
      bundle.manifest.entrypoints.offlinePlayer === R1PT_OFFLINE_PLAYER_PATH
    ) {
      const playerBytes = bundle.extractedFiles.get(R1PT_OFFLINE_PLAYER_PATH);
      if (playerBytes) {
        const playerHtml = new TextDecoder('utf-8', { fatal: false }).decode(playerBytes);
        const inlineB64: Record<string, string> = {};
        const assetsRaw = rec.assets;
        if (assetsRaw && typeof assetsRaw === 'object' && !Array.isArray(assetsRaw)) {
          for (const [assetKey, rawRef] of Object.entries(assetsRaw)) {
            const parsedRef = AssetRefSchema.safeParse(rawRef);
            if (!parsedRef.success) continue;
            const resolved = bundle.registry.resolveLocalRef(
              { assetId: parsedRef.data.assetId, category: parsedRef.data.category as AssetCategory },
              { verifyHash: true },
            );
            if (!resolved.ok) {
              throw new Error(`Cannot embed standalone asset "${assetKey}": ${resolved.message}`);
            }
            inlineB64[assetKey] = bytesToBase64Portable(resolved.bytes);
          }
        }
        const html = buildStandaloneInteractiveBundleHtml(playerHtml, inlineB64, {
          fontFaceCss: loadedFonts.fontFaceCss,
          faviconDataUrl: options.faviconDataUrl,
        });
        return {
          html,
          fileName,
          byteLength: new TextEncoder().encode(html).byteLength,
        };
      }
    }
  }

  // Path B: Standard Studio 4.0 Slide Deck -> Self-Contained Offline Browser Player
  const stageW = bundle.presentation.stage.width || 1280;
  const stageH = bundle.presentation.stage.height || 720;
  const colors = bundle.compiledTheme.spec.colors;
  const fonts = bundle.compiledTheme.spec.typography.fontPair;
  const palette = colors.chartPalette?.length
    ? colors.chartPalette
    : [colors.accent, '#0ea5e9', '#d97706', '#8b5cf6', '#ec4899'];

  const assetDataUrls = new Map<string, string>();
  for (const assetRec of bundle.registry.listRecords()) {
    const res = bundle.assetLoader.resolveAssetUrl(
      { assetId: assetRec.assetId, category: assetRec.category },
      { preferDataUrl: true, verifyHash: true },
    );
    if (res.ok) {
      assetDataUrls.set(assetRec.assetId, res.url);
    }
  }

  const visibleSlides = bundle.presentation.slides.filter((s) => !s.hidden);
  const slidesPayload = visibleSlides.map((slide) => {
    const bgDataUrl = slide.backgroundAssetRef?.assetId
      ? assetDataUrls.get(slide.backgroundAssetRef.assetId) ?? null
      : null;
    const rtl = detectSlideRtl(slide);
    return {
      id: slide.id,
      name: slide.name || '',
      notes: slide.notes || '',
      scopeClass: slideSourceScope(slide.id),
      rtl,
      bgFill: slide.background?.fill || colors.bg,
      bgDataUrl,
      sceneHtml: slide.scene?.source?.html ? stripRemoteRefs(slide.scene.source.html) : null,
      sceneCss: slide.scene?.source?.css ? stripRemoteCss(slide.scene.source.css) : null,
      fragments: slide.animation?.fragments ?? [],
      elements: [...slide.elements]
        .filter((e) => !e.hidden)
        .sort((a, b) => a.layerIndex - b.layerIndex)
        .map((el) => {
          const refId = el.assetRef?.assetId ?? el.imageSlot?.assetId;
          const mediaDataUrl = refId ? assetDataUrls.get(refId) ?? null : null;
          return {
            id: el.id,
            scopeClass: customCodeScope(el.id),
            kind: el.kind,
            x: el.x,
            y: el.y,
            w: el.w,
            h: el.h,
            rotation: el.rotation ?? 0,
            fill: el.appearance?.fill ?? null,
            stroke: el.appearance?.stroke ?? null,
            strokeWidth: el.appearance?.strokeWidth ?? 0,
            radius: el.appearance?.radius ?? 0,
            sides: el.appearance?.sides ?? 6,
            opacity: el.appearance?.opacity ?? 1,
            fit: el.fit ?? 'fill',
            mediaDataUrl,
            mediaMeta: (el.metadata?.media as Record<string, unknown> | undefined) ?? null,
            text: el.text ?? null,
            codeHtml: el.code?.html ? stripRemoteRefs(el.code.html) : null,
            codeCss: el.code?.css ? stripRemoteCss(el.code.css) : null,
            tableData: el.tableData ?? null,
            chartData: el.chartData ?? null,
            timelineData: el.timelineData ?? null,
            diagramData: el.diagramData ?? null,
          };
        }),
    };
  });

  const deckRtl = slidesPayload.some((s) => s.rtl);
  const safeFavicon = sanitizeSafeFavicon(options.faviconDataUrl);
  const faviconTag = safeFavicon ? `<link rel="icon" href="${escapeHtmlText(safeFavicon)}">` : '';
  const safeBaseline = escapeCloseTag(STAGE_BASELINE_CSS, 'style');
  const safeThemeCss = escapeCloseTag(bundle.themeCss, 'style');
  const safeFontsCss = escapeCloseTag(loadedFonts.fontFaceCss, 'style');

  const html = `<!doctype html>
<html lang="${deckRtl ? 'ar' : 'en'}" dir="${deckRtl ? 'rtl' : 'ltr'}" style="color-scheme: dark;">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1, viewport-fit=cover" />
<meta http-equiv="Content-Security-Policy" content="${escapeHtmlText(STANDALONE_OFFLINE_CSP)}" />
${faviconTag}
<title>${escapeHtmlText(bundle.presentation.title || 'R1 Presentation')}</title>
<style>
${safeFontsCss}
:root, .r1-stage {
  --r1-bg: ${escapeHtmlText(colors.bg)};
  --r1-surface: ${escapeHtmlText(colors.surface)};
  --r1-text: ${escapeHtmlText(colors.text)};
  --r1-muted: ${escapeHtmlText(colors.muted)};
  --r1-accent: ${escapeHtmlText(colors.accent)};
  --r1-line: ${escapeHtmlText(colors.line)};
  --r1-stage-ink: ${escapeHtmlText(colors.text)};
  --r1-font-display: ${escapeHtmlText(fonts.display)};
  --r1-font-body: ${escapeHtmlText(fonts.body)};
  --r1-diagram-accent: ${escapeHtmlText(colors.accent)};
  --r1-diagram-muted: ${escapeHtmlText(colors.muted)};
  --r1-diagram-surface: ${escapeHtmlText(colors.surface)};
  --r1-diagram-text: ${escapeHtmlText(colors.text)};
  --r1-diagram-line: ${escapeHtmlText(colors.line)};
}
${safeBaseline}
${safeThemeCss}
* { box-sizing: border-box; }
html, body {
  margin: 0; padding: 0; width: 100%; height: 100%;
  background: #0a0d0c; color: #f3efe6;
  font-family: ${escapeHtmlText(fonts.body)};
  overflow: hidden;
}
.r1s-shell {
  display: flex; flex-direction: column; width: 100%; height: 100%;
}
.r1s-viewport {
  flex: 1; min-height: 0; display: flex; align-items: center; justify-content: center;
  padding: 16px;
}
.r1s-stage {
  position: relative; width: ${stageW}px; height: ${stageH}px;
  transform-origin: center center; overflow: hidden; flex-shrink: 0;
  border-radius: 10px; box-shadow: 0 24px 60px rgba(0,0,0,0.55);
}
.r1-el { position: absolute; unicode-bidi: plaintext; }
[data-r1-frag-visible="false"] { opacity: 0 !important; visibility: hidden !important; pointer-events: none; }
.r1s-bar {
  display: flex; align-items: center; justify-content: space-between; gap: 12px;
  padding: 10px 16px; background: #111614; border-top: 1px solid rgba(244,240,232,0.1);
  flex-wrap: wrap;
}
.r1s-group { display: flex; align-items: center; gap: 8px; }
.r1s-btn {
  background: #1b231f; color: #f3efe6; border: 1px solid rgba(244,240,232,0.14);
  border-radius: 8px; padding: 6px 12px; font-size: 12px; font-weight: 600; cursor: pointer;
}
.r1s-btn:hover { background: #24302a; }
.r1s-btn--primary { background: #059669; border-color: #10b981; color: #fff; }
.r1s-btn--primary:hover { background: #047857; }
.r1s-meta { font-size: 12px; color: #9aa5a0; font-variant-numeric: tabular-nums; }
.r1s-notes {
  padding: 10px 16px; background: #141a17; border-top: 1px solid rgba(244,240,232,0.1);
  font-size: 12px; color: #cbd5e1; white-space: pre-wrap; max-height: 150px; overflow: auto;
}
</style>
</head>
<body>
<div class="r1s-shell">
  <div class="r1s-viewport" id="r1s-vp">
    <div id="r1s-stage" class="r1-stage r1s-stage"></div>
  </div>
  <div id="r1s-notes" class="r1s-notes" hidden></div>
  <footer class="r1s-bar">
    <div class="r1s-group">
      <button class="r1s-btn" type="button" id="b-prev-slide">Prev Slide</button>
      <button class="r1s-btn" type="button" id="b-prev-step">Prev Step</button>
      <button class="r1s-btn r1s-btn--primary" type="button" id="b-next-step">Next Step</button>
      <button class="r1s-btn" type="button" id="b-next-slide">Next Slide</button>
    </div>
    <span class="r1s-meta" id="b-status">1 / ${Math.max(1, slidesPayload.length)}</span>
    <div class="r1s-group">
      <button class="r1s-btn" type="button" id="b-notes">Notes</button>
      <button class="r1s-btn" type="button" id="b-fs">Fullscreen</button>
    </div>
  </footer>
</div>
<script>
(function(){
  var DECK = ${safeJsonForInlineScript({ stageW, stageH, palette, slides: slidesPayload })};
  var state = { slide: 0, frag: 0 };
  var vp = document.getElementById('r1s-vp');
  var stage = document.getElementById('r1s-stage');
  var statusEl = document.getElementById('b-status');
  var notesEl = document.getElementById('r1s-notes');

  function fit(){
    var rect = vp.getBoundingClientRect();
    var pad = 32;
    var s = Math.min(Math.max(0.1, (rect.width - pad) / DECK.stageW), Math.max(0.1, (rect.height - pad) / DECK.stageH));
    stage.style.transform = 'scale(' + s + ')';
  }
  function hiddenMap(slide, step){
    var map = Object.create(null);
    var frags = slide.fragments || [];
    for (var i = 0; i < frags.length; i += 1){
      if ((i + 1) > step){
        var ids = frags[i].targetElementIds || [];
        for (var j = 0; j < ids.length; j += 1) map[ids[j]] = true;
      }
    }
    return map;
  }
  function appendRichText(parent, el){
    var t = el.text;
    if (!t || !Array.isArray(t.paragraphs)) return;
    var isList = el.kind === 'list' || el.kind === 'numbered-list';
    var wrap = document.createElement(isList ? (el.kind === 'numbered-list' ? 'ol' : 'ul') : 'div');
    wrap.setAttribute('dir', 'auto');
    wrap.style.width = '100%';
    wrap.style.height = '100%';
    wrap.style.textAlign = t.alignment || 'start';
    wrap.style.lineHeight = String(t.lineHeight || 1.35);
    if (isList) { wrap.style.margin = '0'; wrap.style.paddingInlineStart = '24px'; }
    for (var p = 0; p < t.paragraphs.length; p += 1){
      var row = document.createElement(isList ? 'li' : 'div');
      var runs = (t.paragraphs[p] && t.paragraphs[p].runs) || [];
      for (var r = 0; r < runs.length; r += 1){
        var run = runs[r];
        var span = document.createElement('span');
        span.textContent = run.text || '';
        if (run.fontFamily) span.style.fontFamily = run.fontFamily;
        if (run.fontSize) span.style.fontSize = run.fontSize + 'px';
        if (run.weight === 'bold') span.style.fontWeight = '700';
        if (run.italic) span.style.fontStyle = 'italic';
        if (run.underline) span.style.textDecoration = 'underline';
        if (run.color) span.style.color = run.color;
        row.appendChild(span);
      }
      wrap.appendChild(row);
    }
    parent.appendChild(wrap);
  }
  function render(){
    var s = DECK.slides[state.slide] || DECK.slides[0];
    if (!s) return;
    stage.setAttribute('dir', s.rtl ? 'rtl' : 'ltr');
    stage.style.background = s.bgDataUrl ? 'url("' + s.bgDataUrl + '") center / cover no-repeat, ' + s.bgFill : s.bgFill;
    stage.innerHTML = '';
    if (s.sceneCss){ var st = document.createElement('style'); st.textContent = s.sceneCss; stage.appendChild(st); }
    if (s.sceneHtml){
      var sc = document.createElement('div');
      sc.className = 'r1-stage ' + (s.scopeClass || '');
      sc.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;';
      sc.innerHTML = s.sceneHtml;
      stage.appendChild(sc);
    }
    var hidden = hiddenMap(s, state.frag);
    for (var i = 0; i < s.elements.length; i += 1){
      var el = s.elements[i];
      var node = document.createElement('div');
      node.className = 'r1-el';
      node.setAttribute('data-r1-frag-visible', hidden[el.id] ? 'false' : 'true');
      node.style.left = el.x + 'px'; node.style.top = el.y + 'px';
      node.style.width = el.w + 'px'; node.style.height = el.h + 'px';
      node.style.opacity = String(el.opacity);
      if (el.rotation) node.style.transform = 'rotate(' + el.rotation + 'deg)';
      if (el.fill && el.kind !== 'polygon') node.style.background = el.fill;
      if (el.radius) node.style.borderRadius = el.radius + 'px';
      if (el.kind === 'html' && el.codeHtml){
        if (el.codeCss){ var cs = document.createElement('style'); cs.textContent = el.codeCss; node.appendChild(cs); }
        var inner = document.createElement('div');
        inner.className = 'r1-stage ' + (el.scopeClass || '');
        inner.style.cssText = 'width:100%;height:100%;';
        inner.innerHTML = el.codeHtml;
        node.appendChild(inner);
      } else if (el.mediaDataUrl){
        var isVid = /^data:video\\//i.test(el.mediaDataUrl);
        var isAud = /^data:audio\\//i.test(el.mediaDataUrl);
        if (isVid || isAud){
          var mv = document.createElement(isVid ? 'video' : 'audio');
          mv.src = el.mediaDataUrl; mv.controls = true; mv.style.cssText = 'width:100%;height:100%;';
          node.appendChild(mv);
        } else {
          var im = document.createElement('img');
          im.src = el.mediaDataUrl; im.alt = '';
          im.style.cssText = 'width:100%;height:100%;object-fit:' + (el.fit === 'fit' ? 'contain' : 'cover') + ';';
          node.appendChild(im);
        }
      } else {
        appendRichText(node, el);
      }
      stage.appendChild(node);
    }
    var frCount = (s.fragments || []).length;
    statusEl.textContent = 'Slide ' + (state.slide + 1) + ' / ' + DECK.slides.length + (frCount ? ' · Step ' + state.frag + '/' + frCount : '');
    notesEl.textContent = s.notes || 'No speaker notes on this slide.';
  }
  function nextStep(){
    var s = DECK.slides[state.slide];
    var maxF = (s && s.fragments ? s.fragments.length : 0);
    if (state.frag < maxF){ state.frag += 1; render(); }
    else if (state.slide < DECK.slides.length - 1){ state.slide += 1; state.frag = 0; render(); }
  }
  function prevStep(){
    if (state.frag > 0){ state.frag -= 1; render(); }
    else if (state.slide > 0){ state.slide -= 1; state.frag = 0; render(); }
  }
  function goSlide(idx){
    state.slide = Math.max(0, Math.min(DECK.slides.length - 1, idx));
    state.frag = 0; render();
  }
  document.getElementById('b-prev-slide').onclick = function(){ goSlide(state.slide - 1); };
  document.getElementById('b-next-slide').onclick = function(){ goSlide(state.slide + 1); };
  document.getElementById('b-prev-step').onclick = prevStep;
  document.getElementById('b-next-step').onclick = nextStep;
  document.getElementById('b-notes').onclick = function(){ notesEl.hidden = !notesEl.hidden; };
  document.getElementById('b-fs').onclick = function(){
    if (document.fullscreenElement) document.exitFullscreen && document.exitFullscreen();
    else document.documentElement.requestFullscreen && document.documentElement.requestFullscreen();
  };
  window.addEventListener('keydown', function(e){
    if (e.key === 'ArrowRight' || e.key === ' ') { e.preventDefault(); nextStep(); }
    else if (e.key === 'ArrowLeft') { e.preventDefault(); prevStep(); }
    else if (e.key === 'f' || e.key === 'F') { document.getElementById('b-fs').click(); }
  });
  window.addEventListener('resize', fit);
  fit();
  render();
})();
</script>
</body>
</html>`;

  return {
    html,
    fileName,
    byteLength: new TextEncoder().encode(html).byteLength,
  };
}
