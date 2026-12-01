// ─── R1 Presentation Agent: validation pipeline (M3) ─────────────────────────
// Server-authoritative: translate each op → command, apply to a CLONE in
// order, abort the WHOLE transaction on the first failure (never partial),
// then validate the resulting document. Also builds the human-readable
// summary and the preview decision.

import type { Command } from '../commands';
import { applyCommand } from '../ops';
import type { Presentation } from '../schema';
import { validatePresentation } from '../validator';
import { requiresAiPreview } from '../registry';
import type { AiOperationSummary } from '../registry';
import type { AgentOp } from './ops-schema';
import { createRefScope, translateOp, type ResolvedAssetEntry } from './translate';

export interface PipelineSummary extends AiOperationSummary {
  createdSlides: number;
  createdElements: number;
  modifiedElements: number;
  deletedElements: number;
  deletedSlides: number;
  customCodeBlocks: number;
  /** Slides whose canonical source scene changed. */
  sourceSlides: number;
  affectedSlides: string[];
  lines: string[];
}

export interface PipelineSuccess {
  ok: true;
  document: Presentation;
  commands: Command[];
  summary: PipelineSummary;
  needsPreview: boolean;
}

export interface PipelineFailure {
  ok: false;
  errors: { index: number; op: string; message: string }[];
}

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function elementIds(doc: Presentation): Set<string> {
  const out = new Set<string>();
  for (const s of doc.slides) for (const e of s.elements) out.add(e.id);
  return out;
}

function slideIds(doc: Presentation): Set<string> {
  return new Set(doc.slides.map((s) => s.id));
}

function labelFor(op: AgentOp): string {
  switch (op.op) {
    case 'create_slide': return `Create slide${op.name ? ` “${op.name}”` : ''}`;
    case 'duplicate_slide': return 'Duplicate slide';
    case 'delete_slide': return 'Delete slide';
    case 'add_element': return `Add ${op.kind}`;
    case 'remove_element': return `Delete ${op.elementIds.length} element(s)`;
    case 'update_text': return 'Edit text';
    case 'update_appearance': return `Restyle ${op.elementIds.length} element(s)`;
    case 'apply_theme': return `Apply ${op.theme} theme`;
    case 'update_theme': return op.theme.name ? `Apply custom design system "${op.theme.name}"` : 'Update design system';
    case 'group': return `Group ${op.elementIds.length} elements`;
    case 'align': return 'Align elements';
    case 'distribute': return 'Distribute elements';
    case 'stack': return 'Stack elements';
    case 'update_data': return `Edit ${op.field}`;
    case 'update_slot': return 'Describe image slot';
    case 'move_element': return `Move ${Object.keys(op.moves).length} element(s)`;
    case 'resize_element': return 'Resize element';
    case 'update_title': return 'Rename presentation';
    case 'set_custom_code': return 'Author HTML/CSS/JS';
    case 'set_slide_source': return 'Author slide source';
    case 'set_deck_story': return 'Edit deck story';
    default: return op.op.replace(/_/g, ' ');
  }
}

export interface PipelineOptions {
  resolvedAssets?: ReadonlyMap<string, ResolvedAssetEntry>;
}

/**
 * Validate + translate + apply. Returns success with the new document, or
 * failure with per-op errors. The input doc is never mutated.
 */
export function runPipeline(
  doc: Presentation,
  ops: AgentOp[],
  defaultSlideId: string,
  modelDestructive = false,
  options?: PipelineOptions,
): PipelineSuccess | PipelineFailure {
  const scope = createRefScope();
  const errors: { index: number; op: string; message: string }[] = [];
  const commands: Command[] = [];
  let working: Presentation = clone(doc);

  const beforeSlides = slideIds(working);
  const beforeElements = elementIds(working);

  for (let i = 0; i < ops.length; i += 1) {
    const op = ops[i];
    try {
      const cmd = translateOp(working, op, scope, defaultSlideId, options?.resolvedAssets);
      const slidesBefore = slideIds(working);
      working = applyCommand(working, cmd);
      // Resolve create_slide refs by diffing (ops layer generates the id).
      if (op.op === 'create_slide' && op.ref) {
        const fresh = working.slides.map((s) => s.id).find((id) => !slidesBefore.has(id));
        if (!fresh) throw new Error('Slide creation produced no new slide');
        scope.slides.set(op.ref, fresh);
      }
      commands.push(cmd);
    } catch (e) {
      errors.push({ index: i, op: op.op, message: e instanceof Error ? e.message : String(e) });
      return { ok: false, errors };
    }
  }

  const check = validatePresentation(working);
  if (!check.valid) {
    return {
      ok: false,
      errors: [{ index: -1, op: '*', message: `Resulting document invalid: ${check.issues[0]?.message ?? 'unknown'}` }],
    };
  }

  // ── summary by diff ──
  const afterSlides = slideIds(working);
  const afterElements = elementIds(working);
  const createdSlides = [...afterSlides].filter((id) => !beforeSlides.has(id)).length;
  const deletedSlides = [...beforeSlides].filter((id) => !afterSlides.has(id)).length;
  const createdElements = [...afterElements].filter((id) => !beforeElements.has(id)).length;
  const deletedElements = [...beforeElements].filter((id) => !afterElements.has(id)).length;

  // Modified = elements whose JSON changed (excluding pure creates).
  const touched = new Set<string>();
  const affectedSlides = new Set<string>();
  for (const s of working.slides) {
    const before = doc.slides.find((x) => x.id === s.id);
    if (!before) { affectedSlides.add(s.id); continue; }
    let changed = false;
    // Phase 2: slide source + narrative are document state too — a source-only
    // edit must still mark the slide affected for reveal/flash/thumbnails.
    if (JSON.stringify(before.source ?? null) !== JSON.stringify(s.source ?? null)) changed = true;
    if (JSON.stringify(before.narrative ?? null) !== JSON.stringify(s.narrative ?? null)) changed = true;
    for (const e of s.elements) {
      const b = before.elements.find((x) => x.id === e.id);
      if (!b) { touched.add(e.id); changed = true; continue; }
      if (JSON.stringify(b) !== JSON.stringify(e)) { touched.add(e.id); changed = true; }
    }
    if (before.elements.length !== s.elements.length) changed = true;
    if (changed) affectedSlides.add(s.id);
  }
  const modifiedElements = touched.size;

  const layoutOps = ops.filter((o) =>
    ['align', 'distribute', 'stack', 'group', 'ungroup', 'move_element', 'resize_element', 'rotate_element'].includes(o.op),
  ).length;
  const themeChanged = ops.some((o) => o.op === 'apply_theme' || o.op === 'update_theme');
  // Authored code always previews — whether it arrived as a rewrite
  // (set_custom_code) or as a brand-new html block (add_element kind=html).
  const customCodeBlocks = ops.filter((o) =>
    o.op === 'set_custom_code' || (o.op === 'add_element' && o.kind === 'html' && Boolean(o.props?.code)),
  ).length;
  // A slide scene rewrite always previews — same policy as authored blocks.
  const sourceSlides = ops.filter((o) => o.op === 'set_slide_source').length;
  const summary: PipelineSummary = {
    elementsAffected: touched.size,
    elementsDeleted: deletedElements,
    slidesDeleted: deletedSlides,
    themeChanged,
    layoutRestructured: layoutOps >= 4 || ops.some((o) => o.op === 'group' || o.op === 'stack'),
    explicitDestructive: modelDestructive || deletedElements > 0 || deletedSlides > 0,
    customCodeChanged: customCodeBlocks > 0,
    slideSourceChanged: sourceSlides > 0,
    createdSlides,
    createdElements,
    modifiedElements,
    deletedElements,
    deletedSlides,
    customCodeBlocks,
    sourceSlides,
    affectedSlides: [...affectedSlides],
    lines: [],
  };
  summary.lines = buildSummaryLines(ops, summary);
  const needsPreview = requiresAiPreview(summary);
  return { ok: true, document: working, commands, summary, needsPreview };
}

function buildSummaryLines(ops: AgentOp[], s: PipelineSummary): string[] {
  const lines: string[] = [];
  if (s.createdSlides > 0) lines.push(`Create ${s.createdSlides} slide${s.createdSlides === 1 ? '' : 's'}`);
  if (s.createdElements > 0) lines.push(`Add ${s.createdElements} element${s.createdElements === 1 ? '' : 's'}`);
  if (s.modifiedElements - s.createdElements > 0) {
    lines.push(`Modify ${s.modifiedElements - s.createdElements} element${s.modifiedElements - s.createdElements === 1 ? '' : 's'}`);
  }
  if (s.deletedElements > 0) lines.push(`Delete ${s.deletedElements} element${s.deletedElements === 1 ? '' : 's'}`);
  if (s.deletedSlides > 0) lines.push(`Delete ${s.deletedSlides} slide${s.deletedSlides === 1 ? '' : 's'}`);
  const themeOp = ops.find((o) => o.op === 'apply_theme');
  if (themeOp && themeOp.op === 'apply_theme') lines.push(`Apply ${themeOp.theme} theme`);
  const updateThemeOp = ops.find((o) => o.op === 'update_theme');
  if (updateThemeOp && updateThemeOp.op === 'update_theme') {
    lines.push(
      updateThemeOp.theme.name
        ? `Update design system "${updateThemeOp.theme.name}"`
        : 'Update custom design system',
    );
  }
  if (s.customCodeBlocks > 0) {
    lines.push(`Author HTML/CSS/JS in ${s.customCodeBlocks} block${s.customCodeBlocks === 1 ? '' : 's'}`);
  }
  if (s.sourceSlides > 0) {
    lines.push(`Author slide source on ${s.sourceSlides} slide${s.sourceSlides === 1 ? '' : 's'}`);
  }
  const slotOps = ops.filter((o) => o.op === 'update_slot' || (o.op === 'add_element' && o.kind === 'image-slot')).length;
  if (slotOps > 0) lines.push(`Add ${slotOps} image slot${slotOps === 1 ? '' : 's'} (paste a picture to fill)`);
  if (lines.length === 0) lines.push(`${ops.length} small edit${ops.length === 1 ? '' : 's'}`);
  return lines;
}
