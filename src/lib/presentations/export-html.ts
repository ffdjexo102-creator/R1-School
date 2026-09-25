// ─── R1 Presentation Studio: standalone HTML exporter (M1) ───────────────────
// Pure function: Presentation State → self-contained .html document.
// Works with JS disabled (slides are anchor-navigable); a tiny progressive
// enhancement script adds keyboard navigation when JS is available.

import type { Presentation } from './schema';
import { SLIDE_HEIGHT, SLIDE_WIDTH } from './schema';
import { escapeHtml, renderSlidesHtml } from './html-mapping';
import { MOTION_KEYFRAMES_CSS } from './motion';

export interface ExportOptions {
  title?: string;
  startIndex?: number;
}

export function exportStandaloneHtml(doc: Presentation, opts: ExportOptions = {}): string {
  const title = escapeHtml(opts.title ?? doc.title ?? 'Presentation');
  const slides = renderSlidesHtml(doc);
  const theme = doc.theme ?? {};
  const tokens = theme.tokens ?? {};
  const fontBody = String(theme.fontPair?.body ?? 'Inter, system-ui, sans-serif');
  const fontDisplay = String(theme.fontPair?.display ?? 'Charter, Georgia, serif');
  const cssVars = Object.entries(tokens)
    .map(([k, v]) => `  --r1-${k.replace(/[^a-z0-9-]/gi, '')}: ${escapeHtml(String(v))};`)
    .join('\n');
  // M6: speaker notes travel with the deck as escaped, non-visual presenter
  // metadata (print + reduced-motion never show them).
  const notesBlocks = doc.slides
    .map((s, i) => `<aside class="r1-notes" data-notes-for="${i + 1}" hidden>${escapeHtml(s.notes ?? '')}</aside>`)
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
}
* { box-sizing: border-box; }
body { margin: 0; font-family: var(--r1-font-body); background: #0a0a0a; color: #111; }
.r1-deck { max-width: ${SLIDE_WIDTH}px; margin: 0 auto; padding: 24px; }
section[data-slide-id] {
  position: relative; width: 100%; aspect-ratio: ${SLIDE_WIDTH} / ${SLIDE_HEIGHT};
  background: #fff; border-radius: 12px; overflow: hidden; margin: 0 0 24px;
  box-shadow: 0 8px 30px rgba(0,0,0,.35);
}
section[data-slide-id] > div[data-element-id] { position: absolute; }
.r1-img-slot { width: 100%; height: 100%; display: flex; align-items: center; justify-content: center;
  border: 2px dashed #9ca3af; background: #f9fafb; color: #4b5563; font-size: 20px; text-align: center; padding: 16px; }
.r1-nav { position: sticky; bottom: 12px; display: flex; gap: 8px; justify-content: center; padding: 8px; }
.r1-nav a { color: #fff; text-decoration: none; background: #1d4ed8; padding: 8px 14px; border-radius: 8px; font-size: 14px; }
h1, h2, h3 { font-family: var(--r1-font-display); margin: 0 0 .4em; }
p, ul, ol, blockquote { margin: 0 0 .5em; }
figure { margin: 0; } img { max-width: 100%; height: auto; display: block; }
table { border-collapse: collapse; width: 100%; } th, td { border: 1px solid #d1d5db; padding: 6px 10px; font-size: 14px; }
@media print { body { background: #fff; } .r1-nav, .r1-enhance, .r1-notes { display: none; } section[data-slide-id] { box-shadow: none; border: 1px solid #e5e7eb; break-inside: avoid; } section[data-slide-id] [data-element-id] { display: block !important; } }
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
<nav class="r1-nav" aria-label="Slides">
${doc.slides.map((s, i) => `<a href="#slide-${i + 1}">${i + 1}</a>`).join('')}
</nav>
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
