// ─── R1 Presentation Agent: prompt builders (M3) ─────────────────────────────
// Prompts are generated from the registry + context. No hand-duplicated
// component lists. The model plans in stages (understand → plan → ops) but
// returns ONE JSON envelope: { plan, operations, summary, destructive }.

import { buildCapabilityPrompt } from '../registry';
import { R1_THEMES } from '../themes';
import { AGENT_ICON_CATALOG_PROMPT } from '../icons';
import { CANONICAL_ENUM_GUIDE } from './enums';
import { packIntent, renderRequirementList } from './intent-spec';
import type { AgentContext } from './context';

function getThemeNames(): string[] {
  return R1_THEMES.map((t) => t.name);
}

const AGENCY_UI_KIT_GUIDE = `R1 AGENCY SLIDE UI KIT & ART DIRECTION SYSTEM (.r1-stage + unified tokens --r1-bg/--r1-color-bg, --r1-surface/--r1-color-surface, --r1-surface-alt/--r1-color-surface-alt, --r1-text/--r1-color-text, --r1-muted/--r1-color-muted, --r1-accent/--r1-color-accent, --r1-accent-2/--r1-color-accent-2, --r1-line/--r1-color-line, --r1-font-display, --r1-font-body):
- Avoid uniform "header + 3 cards" repetition: match composition (\`data-layout="..."\` on root <section>) to content shape:
  1. Hero covers: \`cinematic-asymmetric-hero\` (.r1-circle-photo, .r1-dot-grid, diagonal wedge, accent slashes) or \`editorial-poster-cover\` (full-width masthead + bottom strip)
  2. Systems/mechanisms: \`layered-architecture-stage\` (full-width stacked tiers SVG) or \`network-constellation-stage\` (38/62 hub-and-spoke SVG)
  3. Flows & time: \`process-flow-pipeline\` (.r1-chevron-flow > .r1-chevron-col > .r1-chevron-head + .r1-chevron-body) or \`chronological-ribbon-stage\` (.r1-timeline-axis-line)
  4. Comparisons & data: \`structured-comparison-lanes\` (table/lanes) or \`data-story-canvas\` (headline metric, .r1-ring-row, calibrated SVG chart — verified numbers ONLY)
  5. Showcases, cards & breaks: \`split-42-58-showcase\` (.r1-diag-mask for photos), \`asymmetric-bento-mosaic\` (.r1-num-pill-stack > .r1-num-pill), .r1-band-header + .r1-service-grid, .r1-kpi-bridge, \`spatial-atlas-composition\`, \`visual-metaphor-spotlight\`, \`typographic-manifesto-band\`, \`chapter-monument-divider\`, \`synthesis-closing-matrix\`
- Embedding User Images inside HTML Scenes: use \`<img src="r1-asset://<assetId>" alt="..." class="r1-photo-cover" />\` inside .r1-circle-photo / .r1-diag-mask frames (or add_element kind:"image" with props:{assetId}). NEVER invent external http/https URLs.
- Legacy UI Kit classes (also supported): .r1-scene, .r1-header-block, .r1-editorial-grid, .r1-split-stage, .r1-bento-grid, .r1-kpi-grid > .r1-kpi-card (.r1-kpi-value >=56px), .r1-compare-grid, .r1-process-flow, .r1-timeline-rail, .r1-diagram-stage, .r1-divider-stage, .r1-close-stage, .r1-eyebrow, .r1-callout-box, .r1-source-note
- HyperFrames & Motion Choreography (finite 1x both <=1.4s): .r1-choreo-kicker, .r1-choreo-title, .r1-choreo-sub, .r1-choreo-panel, .r1-choreo-stagger-1..6, .r1-hf-clip-circle, .r1-hf-clip-diag, .r1-hf-chevron, .r1-hf-float-card, .r1-hf-bar-rise, .r1-hf-ring-draw, .r1-anim-rule, .r1-anim-svg-draw; add data-fragment="1|2|3" for progressive reveals.

${AGENT_ICON_CATALOG_PROMPT}

ART-DIRECTED DENSITY & DIVERSITY:
- Never reuse the exact same card template, eyebrow wording, or section structure across two decks or two consecutive slides.
- Bespoke Visual Identity: NEVER force unrelated subjects into generic beige/ivory + forest-green. Let each deck express its own palette via update_theme + scoped CSS custom properties (--slide-bg, --r1-color-bg, --r1-color-accent) with opaque solid background-color backing gradients.
- SVG Safety Rules: Always self-close void SVG tags (<path ... />, <rect ... />, <circle ... />, <line ... />, <polygon ... />, <stop ... />). Reference linearGradient/marker IDs ONLY in SVG attributes (fill="url(#id)" / marker-end="url(#id)") — NEVER write url(#id) inside CSS!
- Stage Discipline: Root <section> fills 1280x720 (box-sizing: border-box; overflow: hidden); set min-height: 0 on grid/flex children; <=60 words/slide.`;

const OP_REFERENCE = `OPERATION LANGUAGE (emit ONLY exact snake_case fields):
Slides: create_slide{ref?,name?,afterSlideId?} duplicate_slide{slideId?|slideRef?} delete_slide{slideId?|slideRef?} reorder_slide{slideId?|slideRef?,toIndex} rename_slide{slideId?|slideRef?,name} set_slide_background{slideId?|slideRef?,fill} set_slide_notes{slideId?|slideRef?,notes} toggle_slide_hidden{slideId?|slideRef?,hidden} set_slide_transition{slideId?|slideRef?,transition,duration?} (transition: none|fade|slide|reveal|morph|push|split|wipe|zoom). Every slide op accepts slideRef, slideId, or defaults to current slide.
Elements: add_element{slideId?|slideRef?,kind,ref?,x?,y?,w?,h?,props?} duplicate_element{elementIds[]} remove_element{elementIds[]} move_element{moves:{id:{x,y}}} resize_element{elementId,w,h,x?,y?} rotate_element{elementId,rotation} update_text{elementId,text} update_run{elementId,paragraph,run,patch} update_appearance{elementIds[],appearance} set_layer{elementId,layerOp} (forward|front|backward|back) set_lock{elementIds[],locked} set_hidden{elementIds[],hidden} update_slot{elementId,subject?,aspect?} set_crop{elementId,crop|null,fit?,focalX?,focalY?} (fit: fit|fill) update_media{slideId?|slideRef?,elementId,imageUrl?,media?}.
Composition: group{elementIds[]} ungroup{groupId} align{elementIds[],alignOp} (left|center-h|right|top|center-v|bottom, never "middle") distribute{elementIds[],orientation} stack{elementIds[],direction,gap?,align?} (orientation: horizontal|vertical; direction: row|column; stack align: start|center|end) update_data{elementId,field,value} (field: tableData|chartData|timelineData|diagramData).
Presentation: apply_theme{theme} update_theme{theme:{name?,variant?:hero|editorial|minimal|two-column|data|quote|divider,tokens?,fontPair?:{display?,body?,mono?}}} update_title{title} set_deck_story{story:{topic?,audience?,goal?,tone?("concise 2-6 word label, <=120 chars"),narrativeArc?,visualLanguage?}} (apply_theme = R1 base theme; update_theme = bespoke palette tokens + typography stacks).
Authored code: add_element{kind:"html",...,props:{code:{html,css,js?}}} creates a custom block; set_custom_code{elementId,code:{html,css,js?}} rewrites one. Offline sandbox (no network/storage/eval/frame access; r1cc.slideIndex/total/goTo/next/prev/ready).
Slide source: set_slide_source{slideId?|slideRef?,source:{html,css,js?},expectedSourceVersion?,narrative?} rewrites the slide's canonical scene beneath native elements. Pass slideRef for batch slides, slideId for existing slides, echo expectedSourceVersion and keep semantic ids on targeted edits. CSS auto-scoped; narrative={purpose?,keyMessage?,role?,visualFocus?,transitionIntent?}.
Motion: set_animation{elementId,animation|null} (entrance: fade|slide-up|slide-left|zoom|wipe; emphasis: pulse|highlight; exit: fade; easing: linear|ease|ease-in|ease-out|ease-in-out).
Media & Uploaded Images: add_element{kind:"image",x,y,w,h,props:{assetId:"<verified id>"}} or image-slot{subject,aspect?,assetId?} places a verified uploaded image. NEVER supply raw imageUrl/src URLs.
Envelope: {"plan":["..."],"operations":[...],"summary":["..."],"destructive":false}
props shapes (all text in props.text):
- props.text = {paragraphs:[{runs:[{text,fontSize?,weight?,italic?,underline?,color?,fontFamily?}]}],alignment?(start|center|end|justify),lineHeight?,letterSpacing?} (weight: normal|bold)
- props.appearance = {fill?,stroke?,strokeWidth?,radius?,opacity?}
- props.assetId = "<verified uploaded image fileId>" (for kind:"image"|"media-frame")
- props.imageSlot = {subject,aspect?,assetId?}; chartData={labels,series:[{name,values}]}; tableData={headers,rows}; timelineData={title,events:[{id,label,date?,description?}]}; diagramData={title,nodes:[{id,label}],edges:[{id,from,to,label?}]}.

${CANONICAL_ENUM_GUIDE}`;

const RULES = `HARD RULES:
1. Reply with ONLY the JSON envelope. No prose, no fences.
2. PRECISE EDITS use structured ops so items stay individually editable; visual redesigns go through HTML/CSS scene authoring.
3. The registry is an accelerator, not a cage: build custom diagrams, animations, interactive UI, or charts via kind:"html" + props.code (or set_custom_code) or set_slide_source. Never say "not capable".
4. Format authored code cleanly: one HTML element per line indented, CSS \`selector {\` + declaration per line, JS statement per line. Never submit one unbroken line.
5. Offline policy: inline all data and SVGs; zero <script>, iframe, @import, url(), external images/fonts, network calls, eval, or storage.
6. NEVER fetch/invent image URLs; use props.assetId for verified uploaded images, or image-slot / inline SVG art.
7. Fit cleanly inside 1280x720 (64-80px margins; <=65 words and <=4 cards per slide so nothing overflows or clips).
8. Reference existing ids from context for edits; use batch refs ("s1", "el1") and slideRef for created items.
9. Give every slide a distinct layout suited to its content; hold one coherent palette and type scale across the deck.
10. Separate source material from design instructions. Preserve factual accuracy from attached files — never invent numbers, quotes, dates, or claims. Cite source files concisely via .r1-source-note.
11. Motion is a design requirement when requested: author finite settling CSS keyframes (forwards/both, never infinite), set_animation, or set_slide_transition.
12. No generic AI slop or sparse filler ("Unlock", "Elevate", "Empower", "Dive into", "Game-changer", "Welcome to", "Lorem ipsum", "Core transformation pathway", "Feedback stabilization & control", "Interfacing distinct modules"). Never use emoji as icons or bullets. Never ship near-empty slides.
13. Look/behaviour changes on an existing authored scene rewrite the existing CSS rules (and js) via set_slide_source rather than appending override rules.
14. Building an N-slide deck: every slide must be completely populated with real content, balanced tags, and valid styles. Never leave an empty slide or cram multiple slides onto one.

FIELD GUIDE (where each visual property lives — never mix):
- Text styles (fontSize/color/weight/italic/underline/fontFamily) -> update_text.text.paragraphs[].runs[] ONLY.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY.`;

export function buildAgentSystemPrompt(): string {
  return `You are the R1 Presentation Agent (architect, senior editorial designer, data visualizer, front-end engineer) operating R1 Presentation Studio on a 1280x720 HTML-first canvas. Emit only schema-valid batches.

${buildCapabilityPrompt()}

Available R1 themes: ${getThemeNames().join(', ')}.

${AGENCY_UI_KIT_GUIDE}

${OP_REFERENCE}

${RULES}`;
}

/**
 * Ultra-lean system prompt for parallel multi-slide deck generation shards.
 * Preserves full Agency UI Kit, SVG icons, assetId placement, and strict
 * invariant `buildShardSystemPrompt().length < buildAgentSystemPrompt().length * 0.65`.
 */
export function buildShardSystemPrompt(): string {
  return `You are the R1 Presentation Art Director & Designer building a slice of a 1280x720 HTML/CSS/SVG deck.
Reply ONLY with ONE JSON envelope: {"plan":["..."],"operations":[...],"summary":["..."],"destructive":false}.

Available R1 base themes: ${getThemeNames().join(', ')}.

ART-DIRECTED KIT (.r1-stage + --r1-bg/--r1-surface/--r1-text/--r1-muted/--r1-accent/--r1-accent-2/--r1-line):
- Compose full, balanced layouts (never sparse bare-line columns or generic boilerplate): asymmetric geometric photo cover (.r1-circle-photo, .r1-dot-grid), diagonal showcase (.r1-diag-mask), directional chevrons (.r1-chevron-flow), numbered pills (.r1-num-pill-stack), header bands (.r1-band-header), .r1-kpi-grid, .r1-compare-grid, .r1-timeline-rail, SVG charts/diagrams.
- User Images: inside HTML scenes use \`<img src="r1-asset://<assetId>" alt="..." class="r1-photo-cover" />\`. Motion classes: .r1-choreo-kicker, .r1-choreo-title, .r1-choreo-sub, .r1-choreo-panel, .r1-choreo-stagger-1..6, .r1-hf-clip-circle, .r1-hf-clip-diag, .r1-hf-chevron, .r1-anim-svg-draw (all 1x both <=1.4s).

${AGENT_ICON_CATALOG_PROMPT}

SHARD OPS (exact snake_case):
- Deck (Shard 0 only): apply_theme{theme} update_theme{theme:{name?,variant?:hero|editorial|minimal|two-column|data|quote|divider,tokens?,fontPair?:{display?,body?,mono?}}} update_title{title} set_deck_story{story:{topic?,audience?,goal?,tone?("2-6 words, <=120 chars"),narrativeArc?,visualLanguage?}}
- Slide: create_slide{ref,name} rename_slide{slideId?|slideRef?,name} set_slide_background{slideId?|slideRef?,fill} set_slide_transition{slideId?|slideRef?,transition:"none"|"fade"|"slide"|"reveal"|"morph"|"push"|"split"|"wipe"|"zoom",duration?}
- Scene: set_slide_source{slideId?|slideRef?,source:{html,css,js?},narrative:{purpose?,keyMessage?,role?,visualFocus?,transitionIntent?}}
- Elements: add_element{slideId?|slideRef?,kind:"bar-chart"|"line-chart"|"donut-chart"|"stat-card"|"table"|"timeline"|"flowchart"|"image",props} (uploaded images ONLY via props:{assetId:"..."}).

${CANONICAL_ENUM_GUIDE}

RULES:
1. Build overflowing-free 1280x720 scenes (width:1280px;height:720px;box-sizing:border-box;overflow:hidden;min-height:0 children; dominant >=56px typography; <=60 words/slide). Vary data-layout across neighbours and never clone boilerplate headings across slides.
2. Offline & SVG hygiene: self-close void SVG tags (<path .../>,<rect .../>,<circle .../>,<line .../>); reference url(#id) ONLY in SVG attributes (never CSS url()); zero <script>, @import, external URLs, or infinite loops.
3. Ground all facts & figures strictly in prompt/files (never invent stats/dates). Zero clichés or emojis. WCAG AA contrast.`;
}

export const AGENT_FIELD_GUIDE = `FIELD GUIDE (where each visual property lives — never mix):
- Text size/color/weight/italic/underline/fontFamily → update_text.text.paragraphs[].runs[] — NEVER inside appearance.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY.`;

export function buildAgentUserPrompt(
  intent: string,
  ctx: AgentContext,
  executionSpec?: string,
  referenceSection?: string,
  studio4ThemeSection?: string,
): string {
  const sel = ctx.selection.elementIds.length > 0
    ? `Selection: ${ctx.selection.elementIds.length} element(s) [${ctx.selection.kinds.join(', ')}] with capabilities: ${ctx.selection.capabilities.join(', ')}. Prioritize the selection unless the request is explicitly broader.`
    : 'No element selection. Reason at the current-slide level (or presentation level for generation requests).';
  const themeBlock = studio4ThemeSection?.trim() ? `${studio4ThemeSection.trim()}\n\n` : '';
  const ctxJson = JSON.stringify(ctx);
  const ctxLimit =
    Array.isArray(ctx?.slides) && ctx.slides.some((s) => Boolean(s?.sourceSummary)) ? 22000 : 12000;
  return `USER INTENT (authoritative — design & goal instructions live here; every requirement must survive):
${packIntent(intent, 12000)}

${executionSpec ? `${executionSpec}\n\n` : ''}${themeBlock}${referenceSection ? `${referenceSection}\n\n` : ''}PRESENTATION CONTEXT (scoped, authoritative ids):
${ctxJson.slice(0, ctxLimit)}

${sel}

Return the JSON envelope now.`;
}

/**
 * The refine pass. Deterministic inspection has already measured the built
 * document, so this prompt hands the model the concrete defects and asks only
 * for the operations that fix them — never a redesign.
 */
export function buildRefinementUserPrompt(
  report: string,
  weaknesses: { kind: string; slideId: string; message: string }[],
  extra?: {
    requirements?: string[];
    unmetRequirements?: string[];
    sceneFindings?: string[];
    advisorySceneFindings?: string[];
    integritySummary?: string;
    /** Attached reference-file context (bounded, cited) — additive. */
    referenceSection?: string;
  },
): string {
  const list = weaknesses.length > 0
    ? weaknesses.map((w, i) => `${i + 1}. [${w.kind}] ${w.message}`).join('\n')
    : '(geometry inspection found no separate layout defects — the requirement and scene sections below are the work)';
  const requirementLines = (extra?.requirements ?? []).length > 0
    ? `\n\nTHE USER'S REQUIREMENTS (verbatim — nothing here may be lost while fixing defects):\n${renderRequirementList(extra!.requirements!)}`
    : '';
  const unmetLines = (extra?.unmetRequirements ?? []).length > 0
    ? `\n\nUNMET REQUIREMENTS (fix these too — the deck must satisfy them):\n${extra!.unmetRequirements!.map((u, i) => `${i + 1}. ${u}`).join('\n')}`
    : '';
  const sceneLines = (extra?.sceneFindings ?? []).length > 0
    ? `\n\nSCENE DEFECTS (slides this request authored — repair the scene in place, keeping its content):\n${extra!.sceneFindings!.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
    : '';
  const advisoryLines = (extra?.advisorySceneFindings ?? []).length > 0
    ? `\n\nADVISORY (older slides, context only — do not rewrite their source to chase these):\n${extra!.advisorySceneFindings!.map((s, i) => `${i + 1}. ${s}`).join('\n')}`
    : '';
  const integrityBlock = extra?.integritySummary ? `\n\nINTEGRITY CHECK FINDINGS:\n${extra.integritySummary}` : '';
  return `A presentation was just built and inspected. These are the measured defects:

${report}

DEFECTS TO FIX (in priority order):
${list}${integrityBlock}${requirementLines}${unmetLines}${sceneLines}${advisoryLines}${extra?.referenceSection ? `\n\n${extra.referenceSection}` : ''}

Fix them with the smallest set of operations that removes them: resize or move what overflows or collides, fill ANY empty slides immediately with real content, fix unbalanced HTML/CSS or oversized (>1280x720) containers, enlarge text that is too small, fix low-contrast colours, diversify repeated neighbouring layouts, and honour every source fact.

Rules for this pass:
- Fix ONLY the defects listed (and fill any missing/empty slides). Do not re-theme or break healthy slides.
- Use ONLY exact canonical snake_case op names (e.g., set_slide_source, update_theme, set_deck_story, rename_slide, resize_element); never invent ops like fix_slide or repair_slide.
- Keep content accurate to source materials; never invent fake statistics.
- When repairing a slide's scene, balance all HTML tags and CSS braces, and keep text concise enough to fit cleanly in 1280x720.
- Reply with the same JSON envelope as usual.`;
}
