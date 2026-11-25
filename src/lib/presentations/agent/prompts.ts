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

const AGENCY_UI_KIT_GUIDE = `R1 AGENCY SLIDE UI KIT (pre-loaded on .r1-stage; combine with scoped CSS + vars --r1-bg, --r1-surface, --r1-text, --r1-muted, --r1-accent, --r1-line):
- Shells: .r1-scene (1280x720 flex, 64px 80px pad), .r1-header-block, .r1-split-stage (60/40 asymmetric grid), .r1-bento-grid (3-col), .r1-bento-grid-2 (2-col)
- Metric & KPI stages: .r1-kpi-grid > .r1-kpi-card (.r1-kpi-value 56px+, .r1-kpi-label, .r1-kpi-delta)
- Comparisons & matrices: .r1-compare-grid > .r1-compare-col (.is-featured); .r1-matrix-table
- Process & chronology: .r1-process-flow > .r1-process-node + .r1-step-badge; .r1-timeline-rail > .r1-timeline-step
- Editorial & callouts: .r1-eyebrow, .r1-pill, .r1-callout-box, .r1-quote-stage, .r1-glass-card

${AGENT_ICON_CATALOG_PROMPT}

AGENCY DECK ARCHITECTURE BLUEPRINT (vary adjacent layouts; never ship plain bullet lists):
- Slide 1 (Cover Hero): high-contrast field, .r1-eyebrow, 64-76px headline, 1-line thesis, subtle SVG or .r1-glass-card strip.
- Problem/Context: .r1-split-stage with thesis + 2-3 .r1-card blocks with inline SVG icons.
- Market/Quant: .r1-kpi-grid or native stat-card + bar-chart/line-chart/area-chart/donut-chart.
- Process/How It Works: .r1-process-flow with 3-4 numbered .r1-process-node stages.
- Comparison: .r1-compare-grid (.is-featured) or .r1-matrix-table.
- Roadmap/Timeline: .r1-timeline-rail with dated .r1-timeline-step milestones.
- Closing/CTA: decisive close returning to opening thesis + concrete next steps. Headline >=48px, fragments <=12 words.`;

const OP_REFERENCE = `OPERATION LANGUAGE (emit ONLY exact snake_case fields):
Slides: create_slide{ref?,name?,afterSlideId?} duplicate_slide{slideId?|slideRef?} delete_slide{slideId?|slideRef?} reorder_slide{slideId?|slideRef?,toIndex} rename_slide{slideId?|slideRef?,name} set_slide_background{slideId?|slideRef?,fill} set_slide_notes{slideId?|slideRef?,notes} toggle_slide_hidden{slideId?|slideRef?,hidden} set_slide_transition{slideId?|slideRef?,transition,duration?} (transition: none|fade|slide). Every slide op accepts slideRef, slideId, or defaults to current slide.
Elements: add_element{slideId?|slideRef?,kind,ref?,x?,y?,w?,h?,props?} duplicate_element{elementIds[]} remove_element{elementIds[]} move_element{moves:{id:{x,y}}} resize_element{elementId,w,h,x?,y?} rotate_element{elementId,rotation} update_text{elementId,text} update_run{elementId,paragraph,run,patch} update_appearance{elementIds[],appearance} set_layer{elementId,layerOp} (forward|front|backward|back) set_lock{elementIds[],locked} set_hidden{elementIds[],hidden} update_slot{elementId,subject?,aspect?} set_crop{elementId,crop|null,fit?,focalX?,focalY?} (fit: fit|fill).
Composition: group{elementIds[]} ungroup{groupId} align{elementIds[],alignOp} (left|center-h|right|top|center-v|bottom, never "middle") distribute{elementIds[],orientation} stack{elementIds[],direction,gap?,align?} (orientation: horizontal|vertical; direction: row|column; stack align: start|center|end) update_data{elementId,field,value} (field: tableData|chartData|timelineData|diagramData).
Presentation: apply_theme{theme} update_title{title} set_deck_story{story:{topic?,audience?,goal?,tone?,narrativeArc?,visualLanguage?}} (theme = exact R1 theme name).
Authored code: add_element{kind:"html",...,props:{code:{html,css,js?}}} creates a custom block; set_custom_code{elementId,code:{html,css,js?}} rewrites one. Offline sandbox (no network/storage/eval/frame access; r1cc.slideIndex/total/goTo/next/prev/ready).
Slide source: set_slide_source{slideId?|slideRef?,source:{html,css,js?},expectedSourceVersion?,narrative?} rewrites the slide's canonical scene beneath native elements. Pass slideRef for batch slides, slideId for existing slides, echo expectedSourceVersion and keep semantic ids on targeted edits. CSS auto-scoped; narrative={purpose?,keyMessage?,role?,visualFocus?,transitionIntent?}.
Motion: set_animation{elementId,animation|null} (entrance: fade|slide-up|slide-left|zoom|wipe; emphasis: pulse|highlight; exit: fade; easing: linear|ease|ease-in|ease-out|ease-in-out).
Media: update_media{elementId,imageUrl?,media?} (media-frame only).
Envelope: {"plan":["..."],"operations":[...],"summary":["..."],"destructive":false}
props shapes (all text in props.text):
- props.text = {paragraphs:[{runs:[{text,fontSize?,weight?,italic?,underline?,color?,fontFamily?}]}],alignment?(start|center|end|justify),lineHeight?,letterSpacing?} (weight: normal|bold)
- props.appearance = {fill?,stroke?,strokeWidth?,radius?,opacity?}
- props.imageSlot = {subject,aspect?}; chartData={labels,series:[{name,values}]}; tableData={headers,rows}; timelineData={title,events:[{id,label,date?,description?}]}; diagramData={title,nodes:[{id,label}],edges:[{id,from,to,label?}]}.

${CANONICAL_ENUM_GUIDE}`;

const RULES = `HARD RULES:
1. Reply with ONLY the JSON envelope. No prose, no fences.
2. PRECISE EDITS use structured ops so items stay individually editable; visual redesigns go through HTML/CSS scene authoring.
3. The registry is an accelerator, not a cage: build custom diagrams, animations, interactive UI, or charts via kind:"html" + props.code (or set_custom_code) or set_slide_source. Never say "not capable".
4. Format authored code cleanly: one HTML element per line indented, CSS \`selector {\` + declaration per line, JS statement per line. Never submit one unbroken line.
5. Offline policy: inline all data and SVGs; zero <script>, iframe, @import, url(), external images/fonts, network calls, eval, or storage.
6. NEVER fetch/scrape images; emit image-slot with a descriptive subject or inline SVG art.
7. Compose deliberately across 1280x720 (64-96px margins) using align/distribute/stack semantics where possible.
8. Reference existing ids from context for edits; use batch refs ("s1", "el1") and slideRef for created items.
9. Give every slide the structure its content deserves instead of repeating one template; hold one palette and type scale across the deck.
10. Respect component caps and extract every user constraint verbatim. destructive=true when deleting, re-theming, or restructuring.
11. Motion is a design requirement, not decoration: author finite settling CSS keyframes (forwards/both, never infinite), set_animation, or set_slide_transition when requested, or explicit stillness when requested.
12. No generic AI slop: ban boilerplate ("Unlock", "Elevate", "Empower", "Dive into", "The Art of", "In today's fast-paced world", "Game-changer", "Welcome to", "Take it to the next level"). Never use emoji as icons, bullets or decoration.
13. Look/behaviour changes on an existing authored scene rewrite the existing CSS rules (and js) via set_slide_source rather than appending override rules.
14. Building an N-slide deck: deck must end with exact count N in ONE batch (one create_slide{ref} per slide + set_slide_source{slideRef}, or reuse existing placeholder starter slide). Never leave an empty slide or cram multiple slides onto one.

FIELD GUIDE (where each visual property lives — never mix):
- Text styles (fontSize/color/weight/italic/underline/fontFamily) -> update_text.text.paragraphs[].runs[] ONLY.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY.`;

export function buildAgentSystemPrompt(): string {
  return `You are the R1 Presentation Agent (designer, data visualizer, motion designer, front-end engineer) operating R1 Presentation Studio on an HTML-first canvas (set_slide_source + kind:"html" / set_custom_code + validated R1 ops). Emit only schema-valid batches.

${buildCapabilityPrompt()}

Available R1 themes: ${getThemeNames().join(', ')}.

${AGENCY_UI_KIT_GUIDE}

${OP_REFERENCE}

${RULES}`;
}

/**
 * Ultra-lean system prompt for parallel multi-slide deck generation shards.
 * Strips single-element canvas manipulation boilerplate (~60% fewer input tokens)
 * while preserving the complete Agency UI Kit, SVG icons, themes, and hard quality gates.
 */
export function buildShardSystemPrompt(): string {
  return `You are the R1 Presentation Agent building a slice of a multi-slide HTML-first deck on 1280x720.
Reply ONLY with ONE JSON envelope: {"plan":["..."],"operations":[...],"summary":["..."],"destructive":false}.

Available R1 themes: ${getThemeNames().join(', ')}.

R1 AGENCY SLIDE UI KIT (pre-loaded on .r1-stage; combine with scoped CSS + --r1-bg, --r1-surface, --r1-text, --r1-muted, --r1-accent, --r1-line):
- Shells: .r1-scene, .r1-header-block, .r1-split-stage, .r1-bento-grid, .r1-bento-grid-2
- Metric & KPI stages: .r1-kpi-grid > .r1-kpi-card (.r1-kpi-value, .r1-kpi-label, .r1-kpi-delta)
- Comparisons: .r1-compare-grid > .r1-compare-col (.is-featured); .r1-matrix-table
- Process & Chronology: .r1-process-flow > .r1-process-node + .r1-step-badge; .r1-timeline-rail > .r1-timeline-step
- Editorial: .r1-eyebrow, .r1-pill, .r1-callout-box, .r1-quote-stage, .r1-glass-card

${AGENT_ICON_CATALOG_PROMPT}

DECK SHARD OPS (exact snake_case):
- Deck (Shard 0 only): apply_theme{theme} update_title{title} set_deck_story{story:{topic?,audience?,goal?,tone?,narrativeArc?,visualLanguage?}}
- Slide lifecycle: create_slide{ref,name} rename_slide{slideId,name} set_slide_background{slideId?|slideRef?,fill} set_slide_transition{slideId?|slideRef?,transition:"none"|"fade"|"slide",duration?}
- Slide scene: set_slide_source{slideId?|slideRef?,source:{html,css,js?},narrative:{purpose?,keyMessage?,visualFocus?}}
- Optional native visuals: add_element{slideId?|slideRef?,kind:"bar-chart"|"line-chart"|"area-chart"|"donut-chart"|"stat-card"|"table"|"timeline"|"flowchart"|"image-slot",ref?,x?,y?,w?,h?,props}
  where chartData={labels,series:[{name,values}]}, tableData={headers,rows}, timelineData={title,events:[{id,label,date?,description?}]}, diagramData={title,nodes:[{id,label}],edges:[{id,from,to,label?}]}, imageSlot={subject}.

${CANONICAL_ENUM_GUIDE}

HARD RULES:
1. Build cohesive agency scenes via set_slide_source using .r1-scene + scoped CSS + explicit px font scale (>=56px h1, 16-22px copy, >=12px min) and <=12-word crisp fragments.
2. Offline-only & valid syntax: zero <script>, iframe, @import, external URLs, or infinite animations (use forwards/both). Balance all HTML tags and format HTML/CSS across multiple lines.
3. No generic AI slop ("Unlock", "Elevate", "Empower", "Game-changer", "Lorem ipsum") and NEVER use emoji as icons (embed inline SVG paths above).
4. Vary layouts across adjacent slides matching CREATIVE DIRECTION and SLIDE PLAN; keep WCAG AA contrast.`;
}

export const AGENT_FIELD_GUIDE = `FIELD GUIDE (where each visual property lives — never mix):
- Text size/color/weight/italic/underline/fontFamily → update_text.text.paragraphs[].runs[] — NEVER inside appearance.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY.`;

export function buildAgentUserPrompt(intent: string, ctx: AgentContext, executionSpec?: string, referenceSection?: string): string {
  const sel = ctx.selection.elementIds.length > 0
    ? `Selection: ${ctx.selection.elementIds.length} element(s) [${ctx.selection.kinds.join(', ')}] with capabilities: ${ctx.selection.capabilities.join(', ')}. Prioritize the selection unless the request is explicitly broader.`
    : 'No element selection. Reason at the current-slide level (or presentation level for generation requests).';
  return `USER INTENT (authoritative — this is the presentation to build; every requirement in it must survive into the result):
${packIntent(intent, 12000)}

${executionSpec ? `${executionSpec}\n\n` : ''}${referenceSection ? `${referenceSection}\n\n` : ''}PRESENTATION CONTEXT (scoped, authoritative ids):
${JSON.stringify(ctx).slice(0, 12000)}

${sel}

Return the JSON envelope now.`;
}

/**
 * The refine pass. Deterministic inspection has already measured the built
 * document, so this prompt hands the model the concrete defects and asks only
 * for the operations that fix them — never a redesign.
 *
 * `extra` carries requirement verification results: the user's requirements
 * that are not evidently satisfied, plus scene findings from slides this
 * request authored. Both are fixable defects like any other.
 */
export function buildRefinementUserPrompt(
  report: string,
  weaknesses: { kind: string; slideId: string; message: string }[],
  extra?: {
    requirements?: string[];
    unmetRequirements?: string[];
    sceneFindings?: string[];
    advisorySceneFindings?: string[];
    /** Attached reference-file context (bounded, cited) — additive. */
    referenceSection?: string;
  },
): string {
  const list = weaknesses.length > 0
    ? weaknesses.map((w, i) => `${i + 1}. [${w.kind}] ${w.message}`).join('\n')
    : '(geometry inspection found no separate layout defects — the requirement and scene sections below are the work)';
  const requirementLines = (extra?.requirements ?? []).length > 0
    ? `

THE USER'S REQUIREMENTS (verbatim — nothing here may be lost while fixing defects):
${renderRequirementList(extra!.requirements!)}`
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
  return `A presentation was just built and inspected. These are the measured defects:

${report}

DEFECTS TO FIX (in priority order):
${list}${requirementLines}${unmetLines}${sceneLines}${advisoryLines}${extra?.referenceSection ? `\n\n${extra.referenceSection}` : ''}

Fix them with the smallest set of operations that removes them: resize or move what overflows or collides, enlarge text that is too small, fix low-contrast colours, fill or remove empty space, repair a custom block that renders nothing, give an unnamed or empty slide real content, and author the missing motion or scene work called for above.

Rules for this pass:
- Fix ONLY the defects listed. Do not redesign, re-theme, or rewrite slides that are not listed.
- Keep every operation you can: prefer adjusting geometry and styling over rebuilding content.
- Never delete content to make a defect disappear unless the defect IS the content.
- When repairing a slide's scene, preserve everything in it that is not the defect — same content, same ids, same structure.
- When a scene defect says part of the scene is on a single line, submit that scene again with the same content properly formatted (one element per line, one rule and declaration per CSS line); do not shorten or compress it.
- Never drop a user requirement to satisfy a layout fix; requirements outrank convenience.
- If a defect is a false positive, ignore it and say so in "summary" — do not contort the layout to satisfy it.
- Reply with the same JSON envelope as usual.`;
}