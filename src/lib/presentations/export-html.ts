// ─── R1 Presentation Studio: standalone HTML exporter (M1) ───────────────────
// Pure function: Presentation State → self-contained .html document.
// Works with JS disabled (slides are anchor-navigable); a tiny progressive
// enhancement script adds keyboard navigation when JS is available.

import type { Presentation } from './schema';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from './schema';
import { escapeHtml, renderSlidesHtml } from './html-mapping';
import { customCodeScope, slideSourceScope } from './custom-code';
import { MOTION_KEYFRAMES_CSS } from './motion';
import { STAGE_BASELINE_CSS } from './stage-baseline';

export interface ExportOptions {
  title?: string;
  startIndex?: number;
  /**
   * M9: hidden slides are author-private scaffolding. Present Mode, the
   * presenter and the exported deck therefore agree: they are excluded unless
   * a caller explicitly asks for them.
   */
  includeHidden?: boolean;
}

export function exportStandaloneHtml(doc: Presentation, opts: ExportOptions = {}): string {
  const title = escapeHtml(opts.title ?? doc.title ?? 'Presentation');
  const deck: Presentation = opts.includeHidden ? doc : { ...doc, slides: doc.slides.filter((s) => !s.hidden) };
  const slides = renderSlidesHtml(deck);
  const theme = deck.theme ?? {};
  const tokens = theme.tokens ?? {};
  const fontBody = String(theme.fontPair?.body ?? 'Inter, system-ui, sans-serif');
  const fontDisplay = String(theme.fontPair?.display ?? 'Charter, Georgia, serif');
  const cssVars = Object.entries(tokens)
    .map(([k, v]) => `  --r1-${k.replace(/[^a-z0-9-]/gi, '')}: ${escapeHtml(String(v))};`)
    .join('\n');
  // M6: speaker notes travel with the deck as escaped, non-visual presenter
  // metadata (print + reduced-motion never show them).
  const notesBlocks = deck.slides
    .map((s, i) => `<aside class="r1-notes" data-notes-for="${i + 1}" hidden>${escapeHtml(s.notes ?? '')}</aside>`)
    .join('\n');

  // M10 custom blocks: the exported file is the author's own runtime, so block
  // scripts ship with the deck. Each one is handed the slide API (current
  // index, total, goTo/next/prev) and is guarded so one broken block cannot
  // take the whole presentation down.
  const blockScripts = deck.slides
    .map((slide, index) =>
      slide.elements
        .filter((el) => el.kind === 'html' && (el.code?.js ?? '').trim().length > 0)
        .map((el) => {
          const scope = customCodeScope(el.id);
          return `<script data-r1cc-for="${escapeHtml(slide.id)}">
(function(){
  var host = document.querySelector('[data-slide-id="${escapeHtml(slide.id)}"] .${scope}');
  if (!host) return;
  var api = { slideIndex: ${index}, total: ${deck.slides.length},
    goTo: function(i){ var t = document.getElementById('slide-' + (i + 1)); if (t) t.scrollIntoView({behavior:'smooth'}); },
    next: function(){ this.goTo(${index} + 1); }, prev: function(){ this.goTo(${index} - 1); } };
  try {
${el.code?.js ?? ''}
  } catch (err) {
    host.setAttribute('data-r1cc-error', String((err && err.message) || err));
  }
})();
</script>`;
        })
        .join('\n'),
    )
    .filter((s) => s.length > 0)
    .join('\n');

  // Phase 2 slide source: the exported file is the author's own runtime, so a
  // slide scene script ships with the deck, scoped to its slide root and
  // guarded like block scripts.
  const slideScripts = deck.slides
    .map((slide, index) => {
      const js = (slide.source?.js ?? '').trim();
      if (!js) return '';
      const scope = slideSourceScope(slide.id);
      return `<script data-r1ss-for="${escapeHtml(slide.id)}">
(function(){
  var host = document.querySelector('[data-slide-id="${escapeHtml(slide.id)}"] .${scope}');
  if (!host) return;
  var api = { slideIndex: ${index}, total: ${deck.slides.length},
    goTo: function(i){ var t = document.getElementById('slide-' + (i + 1)); if (t) t.scrollIntoView({behavior:'smooth'}); },
    next: function(){ this.goTo(${index} + 1); }, prev: function(){ this.goTo(${index} - 1); } };
  try {
${js}
  } catch (err) {
    host.setAttribute('data-r1cc-error', String((err && err.message) || err));
  }
})();
</script>`;
    })
    .filter((s) => s.length > 0)
    .join('\n');

  return `<!DOCTYPE html>
<html lang="en">
<head>
<meta charset="utf-8"/>
<meta name="viewport" content="width=device-width, initial-scale=1"/>
<title>${title}</title>
<style>
:root {
${cssVars}
  --r1-font-body: ${escapeHtml(fontBody)};
  --r1-font-display: ${escapeHtml(fontDisplay)};
  --r1-stage-ink: ${escapeHtml(String(tokens.text ?? '#111'))};
}
body { margin: 0; font-family: var(--r1-font-body); background: #0a0a0a; color: #111; }
/* The canonical slide baseline — the SAME string the editor canvas, the
   filmstrip and the Present stage apply, so an authored scene inherits the
   same ink and fonts everywhere instead of only in the export. */
${STAGE_BASELINE_CSS}
.r1-deck { max-width: ${SLIDE_WIDTH}px; margin: 0 auto; padding: 24px; }
.r1-print-hint { color: #94a3b8; font-size: 12px; text-align: center; }
section[data-slide-id] {
  position: relative; width: 100%; aspect-ratio: ${SLIDE_WIDTH} / ${SLIDE_HEIGHT};
  background: #fff; border-radius: 12px; overflow: hidden; margin: 0 0 24px;
  box-shadow: 0 8px 30px rgba(0,0,0,.35);
  container-type: inline-size;
}
/* The scene is authored on a fixed ${SLIDE_WIDTH}x${SLIDE_HEIGHT} stage — px
   geometry and px typography inside %-sized boxes — so it is scaled as one
   unit to the container width. Without this the boxes shrink below 1280px
   while the type does not, and text overflows and overlaps. */
.r1-stage {
  position: absolute; top: 0; left: 0;
  width: ${SLIDE_WIDTH}px; height: ${SLIDE_HEIGHT}px;
  transform-origin: top left;
  transform: scale(calc(100cqw / ${SLIDE_WIDTH}px));
}
section[data-slide-id] [data-r1-slide-source] {
  position: absolute; inset: 0; overflow: hidden;
}
section[data-slide-id] .r1-stage > div[data-element-id] { position: absolute; }
section[data-slide-id] [data-r1cc] { width: 100%; height: 100%; }
.r1-img-slot { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  border: 2px dashed #9ca3af; background: #f9fafb; color: #4b5563; font-size: 20px; text-align: center; padding: 16px; }
.r1-nav { position: sticky; bottom: 12px; display: flex; gap: 8px; justify-content: center; padding: 8px; }
.r1-nav a { color: #fff; text-decoration: none; background: #1d4ed8; padding: 8px 14px; border-radius: 8px; font-size: 14px; }
h1, h2, h3 { font-family: var(--r1-font-display); margin: 0 0 .4em; }
th, td { border: 1px solid #d1d5db; padding: 6px 10px; font-size: 14px; }
/* M9 production print pass: one slide per page at the exact slide size, no
   chrome, every build step in its final visual state, and themes/backgrounds/
   charts printed as authored. The browser's own print engine produces the PDF. */
@page { size: ${SLIDE_WIDTH}px ${SLIDE_HEIGHT}px; margin: 0; }
@media print {
  * { -webkit-print-color-adjust: exact; print-color-adjust: exact; }
  body { background: #fff; }
  .r1-deck { max-width: none; margin: 0; padding: 0; }
  .r1-nav, .r1-enhance, .r1-notes { display: none !important; }
  section[data-slide-id] {
    width: ${SLIDE_WIDTH}px; height: ${SLIDE_HEIGHT}px; max-width: none; aspect-ratio: auto;
    margin: 0; border: 0; border-radius: 0; box-shadow: none;
    break-after: page; page-break-after: always; break-inside: avoid;
  }
  section[data-slide-id]:last-child { break-after: auto; page-break-after: auto; }
  section[data-slide-id] [data-element-id] { display: block !important; animation: none !important; }
}
@media screen { .r1-print-hint { display: none; } }
/* M4 motion (CSS-only; disabled for print + reduced-motion) */
${MOTION_KEYFRAMES_CSS}
@media print { section[data-slide-id] [data-element-id] { animation: none !important; } }
@media (prefers-reduced-motion: reduce) { section[data-slide-id] [data-element-id] { animation: none !important; } }
/* M6 presenter notes */
.r1-notes { position: fixed; left: 0; right: 0; bottom: 0; max-height: 30vh; overflow: auto; margin: 0;
  padding: 12px 16px; background: #0a0a0a; color: #f8fafc; font-size: 14px; line-height: 1.5; white-space: pre-wrap; z-index: 10; }
.r1-notes[hidden] { display: none; }
@media print { .r1-notes { display: none !important; } }
</style>
</head>
<body>
<main class="r1-deck" aria-label="${title}">
${slides}
</main>
${notesBlocks}
${blockScripts}
${slideScripts}
${deck.slides.length === 0 ? '<p class="r1-print-hint">This deck has no visible slides.</p>' : ''}
<nav class="r1-nav" aria-label="Slides">
${deck.slides.map((_, i) => `<a href="#slide-${i + 1}">${i + 1}</a>`).join('')}
</nav>
<p class="r1-print-hint">Printing this deck produces one page per slide. Press <kbd>N</kbd> for speaker notes, <kbd>→</kbd> to advance.</p>
<script class="r1-enhance">
(function(){var i=${opts.startIndex ?? 1}-1;var secs=Array.prototype.slice.call(document.querySelectorAll('section[data-slide-id]'));
var noteEls=Array.prototype.slice.call(document.querySelectorAll('.r1-notes'));var notesOn=false;
// M8: manual build slides reveal one element per advance, in state order.
var builds=secs.map(function(s){var raw=s.getAttribute('data-build');if(!raw){return [];}try{return JSON.parse(raw);}catch(e){return [];}});
var at=builds.map(function(){return 0;});
function paintBuild(k){var ids=builds[k];if(!ids.length){return;}var sec=secs[k];
ids.forEach(function(id,n){var el=sec.querySelector('[data-element-id="'+id+'"]');if(el){el.style.display=(n<at[k])?'':'none';}});}
function show(n){i=(n+secs.length)%secs.length;secs.forEach(function(s,k){s.style.display=k===i?'block':'none';paintBuild(k);});
noteEls.forEach(function(el,k){el.hidden=!(notesOn&&k===i);});location.hash='slide-'+(i+1);}
function advance(){if(at[i]<builds[i].length){at[i]=at[i]+1;paintBuild(i);}else{at[i]=0;show(i+1);}}
addEventListener('keydown',function(e){if(e.key==='ArrowRight'||e.key==='PageDown'||e.key===' '){advance();}if(e.key==='ArrowLeft'||e.key==='PageUp'){if(at[i]>0){at[i]=at[i]-1;paintBuild(i);}else{show(i-1);}}
if(e.key==='n'||e.key==='N'){notesOn=!notesOn;show(i);}});
if(location.hash){var m=location.hash.match(/slide-(\\d+)/);if(m){i=Math.min(secs.length-1,Math.max(0,parseInt(m[1],10)-1));}}
show(i);})();
</script>
</body>
</html>`;
}
