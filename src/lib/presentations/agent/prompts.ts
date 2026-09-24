// ─── R1 Presentation Agent: prompt builders (M3) ─────────────────────────────
// Prompts are generated from the registry + context. No hand-duplicated
// component lists. The model plans in stages (understand → plan → ops) but
// returns ONE JSON envelope: { plan, operations, summary, destructive }.

import { buildCapabilityPrompt } from '../registry';
import { R1_THEMES } from '../themes';
import type { AgentContext } from './context';

function getThemeNames(): string[] {
  return R1_THEMES.map((t) => t.name);
}

const OP_REFERENCE = `OPERATION LANGUAGE (emit ONLY these ops, exact snake_case field names and values):
Slides: create_slide{ref?,name?,afterSlideId?} duplicate_slide{slideId} delete_slide{slideId} reorder_slide{slideId,toIndex} rename_slide{slideId,name} set_slide_background{slideId,fill} set_slide_notes{slideId,notes} toggle_slide_hidden{slideId,hidden} set_slide_transition{slideId,transition,duration?} where transition is exactly none|fade|slide.
Elements: add_element{slideId?|slideRef?,kind,ref?,x?,y?,w?,h?,props?} duplicate_element{elementIds[]} remove_element{elementIds[]} move_element{moves:{id:{x,y}}} resize_element{elementId,w,h,x?,y?} rotate_element{elementId,rotation} update_text{elementId,text} update_run{elementId,paragraph,run,patch} update_appearance{elementIds[],appearance} set_layer{elementId,layerOp} set_lock{elementIds[],locked} set_hidden{elementIds[],hidden} update_slot{elementId,subject?,aspect?} set_crop{elementId,crop|null,fit?,focalX?,focalY?} where layerOp is exactly forward|front|backward|back and fit is exactly fit|fill.
Composition: group{elementIds[]} ungroup{groupId} align{elementIds[],alignOp} distribute{elementIds[],orientation} stack{elementIds[],direction,gap?,align?} update_data{elementId,field,value} where alignOp is exactly left|center-h|right|top|center-v|bottom (never "middle"), orientation and direction are exactly horizontal|vertical and row|column, stack align is exactly start|center|end, and field is exactly tableData|chartData|timelineData|diagramData.
Presentation: apply_theme{theme} update_title{title} where theme is exactly one of the R1 theme names listed above.
Motion: set_animation{elementId,animation|null} where animation = {entrance?,emphasis?,exit?} and each step = {type,duration?,delay?,easing?} with entrance type exactly fade|slide-up|slide-left|zoom|wipe, emphasis exactly pulse|highlight, exit exactly fade, easing exactly linear|ease|ease-in|ease-out|ease-in-out.
Envelope: {"plan":["..."],"operations":[...],"summary":["human-readable lines"],"destructive":false}
props shapes (exact keys ONLY — never headline/label/caption/title keys, all text goes in props.text):
- props.text = {paragraphs:[{runs:[{text,fontSize?,weight?,italic?,underline?,color?,fontFamily?}]}],alignment?,lineHeight?,letterSpacing?} where alignment is exactly start|center|end|justify and weight is exactly normal|bold.
- props.appearance = {fill?,stroke?,strokeWidth?,radius?,opacity?} — nothing else.
- props.imageSlot = {subject,aspect?}.
- props.chartData = {labels:[...],series:[{name,values:[...]}]}. props.tableData = {headers:[...],rows:[[...]]}. props.timelineData = {title,events:[{id,label,date?,description?}]}. props.diagramData = {title,nodes:[{id,label}],edges:[{id,from,to,label?}]}.
- Chart/table/timeline/diagram payloads are structured data — never SVG.`;

const RULES = `HARD RULES:
1. Reply with ONLY the JSON envelope. No prose, no fences.
2. NEVER emit HTML, CSS, SVG, JS, URLs, image URLs, pixel-art, or invented component kinds. The registry above is closed.
3. NEVER fetch/download/scrape images. For imagery emit update_slot or add_element kind=image-slot with a descriptive subject; the user pastes the picture.
4. Prefer composition semantics over coordinates: align/distribute/stack/group, slide-relative placement (margins ~96, content width ~1088 on 1280x720). Coordinates only where the schema needs them.
5. Reference EXISTING element/slide/group ids from the context for edits. For new items use ref names (e.g. "t1") and reuse them within the batch (slideRef for cross-slide placement).
6. Keep slides uncrowded: at most ~6 elements per slide; split overflow into new slides.
7. Respect capabilities: only touch properties the target kind supports (see caps above).
8. Small requests → few ops. Restructures → plan first in "plan", then ops.
9. destructive=true when deleting anything, changing theme, or restructuring layout.

FIELD GUIDE (where each visual property lives — never mix):
- Text size/color/weight/italic/underline/fontFamily → update_text.text.paragraphs[].runs[] — NEVER inside appearance.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY. fontSize/color/weight do NOT exist there.
- Position/size → move_element / resize_element. Rotation → rotate_element. Layer → set_layer.
- Slide background → set_slide_background. Whole-deck look → apply_theme (exact theme name).
- "Make X bigger" on text = update_text with larger run fontSize, never resize_element for font growth.`;

export function buildAgentSystemPrompt(): string {
  return `You are the R1 Presentation Agent, a structured presentation designer operating the R1 Presentation Studio editor. You manipulate presentations ONLY through validated operations — you are not a code generator.

${buildCapabilityPrompt()}

Available R1 themes: ${getThemeNames().join(', ')}.

${OP_REFERENCE}

${RULES}`;
}

export const AGENT_FIELD_GUIDE = `FIELD GUIDE (where each visual property lives — never mix):
- Text size/color/weight/italic/underline/fontFamily → update_text.text.paragraphs[].runs[] — NEVER inside appearance.
- appearance = fill, stroke, strokeWidth, radius, opacity ONLY.`;

export function buildAgentUserPrompt(intent: string, ctx: AgentContext): string {
  const sel = ctx.selection.elementIds.length > 0
    ? `Selection: ${ctx.selection.elementIds.length} element(s) [${ctx.selection.kinds.join(', ')}] with capabilities: ${ctx.selection.capabilities.join(', ')}. Prioritize the selection unless the request is explicitly broader.`
    : 'No element selection. Reason at the current-slide level (or presentation level for generation requests).';
  return `USER INTENT: ${intent.slice(0, 2000)}

PRESENTATION CONTEXT (scoped, authoritative ids):
${JSON.stringify(ctx).slice(0, 12000)}

${sel}

Return the JSON envelope now.`;
}
