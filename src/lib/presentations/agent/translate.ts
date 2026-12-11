// ─── R1 Presentation Agent: op → command translation (M3) ───────────────────
// Resolves batch refs, enforces capability gates per target kind, and maps
// every agent op onto exactly one M1/M2 command. Unknown/unsupported usage
// throws — the pipeline aborts the whole transaction on any failure.

import type { Command } from '../commands';
import type { Capability } from '../registry';
import { getComponentDef } from '../registry';
import { findTheme } from '../themes';
import type { Presentation } from '../schema';
import { newId } from '../schema';
import { boundAnimationLoops, CUSTOM_CODE_LIMITS, holdRevealEndState, SLIDE_SOURCE_LIMITS } from '../custom-code';
import { formatCodeWithinLimits } from '../code-format';
import type { AgentOp } from './ops-schema';
import { assertCodePayloadIsBounded, assertNoDangerousMarkup } from './ops-schema';
import { findArtDirectionByName } from './design-system';

export interface ResolvedAssetEntry {
  signedUrl: string;
  fileName: string;
  aspect?: string;
}

const R1_ASSET_SCHEME_RE = /\br1-asset:\/\/([A-Za-z0-9_-]{1,80})\b/g;

/**
 * Resolve verified `r1-asset://<id>` placeholders inside authored HTML scenes
 * (`set_slide_source` / `set_custom_code` / `html` elements) against the caller's
 * server-verified `resolvedAssets` map, rewriting them strictly to same-origin
 * authenticated `/api/files/<id>/raw` URLs with `data-r1-asset="<id>"`.
 * Fails closed if an unknown or unauthorized asset ID is referenced.
 */
function resolveVerifiedSceneAssets(
  code: unknown,
  resolvedAssets?: ReadonlyMap<string, ResolvedAssetEntry>,
): unknown {
  if (!code || typeof code !== 'object' || Array.isArray(code)) return code;
  const obj = code as { html?: unknown; css?: unknown; js?: unknown };
  if (typeof obj.html !== 'string' || !obj.html) return code;

  const html = obj.html;
  const hasScheme = R1_ASSET_SCHEME_RE.test(html);
  R1_ASSET_SCHEME_RE.lastIndex = 0;
  const hasRawApi = /\/api\/files\/[A-Za-z0-9_-]{1,80}\/raw\b/.test(html);
  if (!hasScheme && !hasRawApi) return code;

  let nextHtml = html.replace(R1_ASSET_SCHEME_RE, (_full, rawId: string) => {
    const asset = resolvedAssets?.get(rawId);
    if (!asset || !asset.signedUrl) {
      throw new Error(`Unknown or unauthorized uploaded visual asset "${rawId}"`);
    }
    return `/api/files/${encodeURIComponent(rawId)}/raw`;
  });

  // Also ensure any pre-rewritten /api/files/<id>/raw reference is ownership-verified during this transaction
  if (hasRawApi) {
    const apiRe = /\/api\/files\/([A-Za-z0-9_-]{1,80})\/raw\b/g;
    for (const m of nextHtml.matchAll(apiRe)) {
      const rawId = decodeURIComponent(m[1]);
      if (resolvedAssets && !resolvedAssets.has(rawId)) {
        throw new Error(`Unknown or unauthorized uploaded visual asset "${rawId}"`);
      }
    }
  }

  // Stamp data-r1-asset="<id>" onto <img> tags referencing /api/files/<id>/raw when not already set
  nextHtml = nextHtml.replace(
    /<img\b([^>]*?)\bsrc=(["'])\/api\/files\/([A-Za-z0-9_-]{1,80})\/raw\2([^>]*)>/gi,
    (full, pre: string, q: string, idPart: string, post: string) => {
      if (/\bdata-r1-asset\s*=/i.test(pre) || /\bdata-r1-asset\s*=/i.test(post)) {
        return full;
      }
      return `<img${pre} src=${q}/api/files/${idPart}/raw${q} data-r1-asset="${idPart}"${post}>`;
    },
  );

  return nextHtml === html ? code : { ...obj, html: nextHtml };
}

export interface RefScope {
  slides: Map<string, string>;
  elements: Map<string, string>;
}

/**
 * Format an agent-authored code payload in place, bounded by the payload
 * limits the op schema already validated for the RAW payload.
 *
 * Formatting is what makes agent output readable and consistently editable
 * (the sanitizer preserves author bytes, so no later stage reprints). It can
 * only grow a document — indentation and line breaks are added — so when the
 * formatted form would no longer fit a field limit, the raw validated string
 * ships instead. The exchange rate is deterministic: every agent path formats
 * the same way, so a preview and its confirmed apply are identical.
 */
function formatCodePayload(
  code: unknown,
  limits: { html: number; css: number; js: number },
): { html: string; css: string; js: string } {
  assertCodePayloadIsBounded(code);
  // An unbounded animation loop in generated code replays forever in Present
  // mode ("the animations never stop restarting"). The agent's CSS is bounded
  // here, on every path that emits code, so a generated deck always settles.
  const src = code as { html?: unknown; css?: unknown; js?: unknown };
  const bounded = boundAnimationLoops(typeof src.css === 'string' ? src.css : '');
  // A reveal whose own rule starts hidden must hold its end state, or the slide
  // paints and then empties once the animation settles (a blank slide that no
  // static check or mid-animation measurement catches). Same policy: generated
  // code is repaired; human Coding Mode edits are stored as written.
  const held = holdRevealEndState(bounded.css);
  return formatCodeWithinLimits({ ...src, css: held.css }, limits);
}

export function createRefScope(): RefScope {
  return { slides: new Map(), elements: new Map() };
}

function capsOf(kind: string): Set<Capability> {
  return new Set(getComponentDef(kind as Parameters<typeof getComponentDef>[0]).capabilities);
}

function requireCaps(kind: string, elementId: string, needed: Capability[], what: string): void {
  const caps = capsOf(kind);
  for (const c of needed) {
    if (!caps.has(c)) {
      throw new Error(`Op ${what} needs capability '${c}' — ${kind} (${elementId}) lacks it`);
    }
  }
}

function findElement(doc: Presentation, slideId: string, elementId: string) {
  const slide = doc.slides.find((s) => s.id === slideId);
  if (!slide) throw new Error(`Unknown slide ${slideId}`);
  const el = slide.elements.find((e) => e.id === elementId);
  if (!el) throw new Error(`Unknown element ${elementId} on slide ${slideId}`);
  return el;
}

/**
 * Locate an element by ref-or-id. With an explicit slide the scope is that
 * slide; otherwise every slide is searched (element ids are globally unique
 * and stable, so this is unambiguous). Returns the owning slide id + real id.
 */
function locateElement(
  doc: Presentation,
  scope: RefScope,
  rawId: string,
  explicitSlideId: string | null,
  defaultSlideId: string,
): { slideId: string; id: string } {
  const id = resolveElement(scope, rawId);
  if (explicitSlideId) {
    findElement(doc, explicitSlideId, id);
    return { slideId: explicitSlideId, id };
  }
  for (const s of doc.slides) {
    if (s.elements.some((e) => e.id === id)) return { slideId: s.id, id };
  }
  // Fall back to the default slide for a precise error.
  findElement(doc, defaultSlideId, id);
  return { slideId: defaultSlideId, id };
}

/**
 * Explicit slide for an op: slideId/slideRef, else null (global search).
 */
function opSlide(op: { slideId?: string; slideRef?: string }, scope: RefScope): string | null {
  if (op.slideRef) return resolveSlide(scope, op.slideRef);
  if (op.slideId) return resolveSlide(scope, op.slideId);
  return null;
}

/**
 * Slide-level ops share the element-op scope: slideRef for a slide created
 * earlier in this batch, slideId for an existing slide, or the current slide
 * when neither is given (the model cannot know a not-yet-created slide's id).
 */
function targetSlide(op: { slideId?: string; slideRef?: string }, scope: RefScope, defaultSlideId: string): string {
  return resolveSlide(scope, op.slideRef ?? op.slideId ?? defaultSlideId);
}

function locateOne(
  doc: Presentation,
  scope: RefScope,
  rawId: string,
  opScope: { slideId?: string; slideRef?: string },
  defaultSlideId: string,
): { slideId: string; id: string } {
  return locateElement(doc, scope, rawId, opSlide(opScope, scope), defaultSlideId);
}

/** Multi-element ops must share one slide (commands are single-slide). */
function locateAll(
  doc: Presentation,
  scope: RefScope,
  rawIds: string[],
  opScope: { slideId?: string; slideRef?: string },
  defaultSlideId: string,
  what: string,
): { slideId: string; ids: string[] } {
  const explicit = opSlide(opScope, scope);
  if (explicit) return { slideId: explicit, ids: requireElements(doc, explicit, rawIds.map((r) => resolveElement(scope, r)), what) };
  const first = locateElement(doc, scope, rawIds[0], null, defaultSlideId);
  const ids = [first.id];
  for (const r of rawIds.slice(1)) {
    const id = resolveElement(scope, r);
    try {
      findElement(doc, first.slideId, id);
    } catch {
      throw new Error(`Op ${what}: elements span multiple slides — scope them per slide`);
    }
    ids.push(id);
  }
  return { slideId: first.slideId, ids };
}

/**
 * Deterministic element id for a batch-created element.
 *
 * A batch must be replayable: the client sends previewed operations back to be
 * re-validated, and a quality-loop refinement is a second batch written against
 * the ids the first batch produced. With random ids both of those resolve
 * against ids that no longer exist, so an id derived from the op's own ref is
 * used instead — the same operation always yields the same element. Refs are
 * unique within a batch, and a collision with an existing id is disambiguated.
 */
/** FNV-1a — the deterministic hash behind stable batch-created ids. */
function fnv1a(text: string): number {
  let hash = 2166136261;
  for (let i = 0; i < text.length; i += 1) {
    hash ^= text.charCodeAt(i);
    hash = Math.imul(hash, 16777619) >>> 0;
  }
  return hash;
}

function stableElementId(doc: Presentation, ref: string | undefined): string {
  if (!ref) return newId('el');
  const taken = new Set<string>();
  for (const s of doc.slides) for (const e of s.elements) taken.add(e.id);
  const base = `el-${fnv1a(ref).toString(36)}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}

/**
 * Deterministic slide id for a batch-created slide — the same reasoning as
 * stableElementId: a batch must be replayable (the client sends previewed
 * operations back to be re-validated, and a refinement replays build +
 * refinement from the original document), so a slide created from ref "s2"
 * must resolve to the SAME id on every replay from the same base document.
 * A collision with an existing id is disambiguated, so a new batch never
 * adopts — and then overwrites — an older slide that a previous batch
 * happened to name the same way.
 */
function stableSlideId(doc: Presentation, ref: string): string {
  const taken = new Set(doc.slides.map((s) => s.id));
  const base = `slide-${fnv1a(ref).toString(36)}`;
  if (!taken.has(base)) return base;
  let n = 2;
  while (taken.has(`${base}-${n}`)) n += 1;
  return `${base}-${n}`;
}
/** Resolve an element ref-or-id to a real id (refs from this batch first). */
function resolveElement(scope: RefScope, raw: string): string {
  return scope.elements.get(raw) ?? raw;
}

/** Every referenced element must exist on the target slide — no silent no-ops. */
function requireElements(doc: Presentation, slideId: string, ids: string[], what: string): string[] {
  for (const id of ids) findElement(doc, slideId, id);
  void what;
  return ids;
}

function resolveSlide(scope: RefScope, raw: string): string {
  return scope.slides.get(raw) ?? raw;
}

function appearanceNeeds(appearance: Record<string, unknown>): Capability[] {
  const out: Capability[] = [];
  if (appearance.fill !== undefined) out.push('fill');
  if (appearance.stroke !== undefined || appearance.strokeWidth !== undefined) out.push('stroke');
  if (appearance.radius !== undefined || appearance.opacity !== undefined) out.push('color');
  return [...new Set(out)];
}

/**
 * Translate one agent op to one command, mutating the ref scope for creates.
 * `defaultSlideId` scopes ops that omit slideId (current slide).
 * `resolvedAssets` maps server-verified uploaded `assetId`s to signed URLs.
 */
export function translateOp(
  doc: Presentation,
  op: AgentOp,
  scope: RefScope,
  defaultSlideId: string,
  resolvedAssets?: ReadonlyMap<string, ResolvedAssetEntry>,
): Command {
  switch (op.op) {
    case 'create_slide': {
      // Refs are batch-local names; the slide they name needs a REAL id that
      // is stable across replays of the same batch: the client re-validates
      // previewed operations, and a quality refinement replays build +
      // refinement together from the original document — with random ids both
      // resolve against slides that no longer exist. Like elements (see
      // stableElementId), the id is derived deterministically from the ref and
      // disambiguated when taken, so a fresh batch always creates a NEW slide
      // (never silently adopts — and then overwrites — an older slide that a
      // previous batch happened to name the same way).
      if (op.ref && scope.slides.has(op.ref)) throw new Error(`Duplicate slide ref ${op.ref}`);
      const desired = op.slideId ?? (op.ref ? stableSlideId(doc, op.ref) : undefined);
      return {
        type: 'create_slide', label: 'AI: create slide',
        payload: {
          ...(op.name ? { name: op.name } : {}),
          ...(op.afterSlideId ? { afterSlideId: resolveSlide(scope, op.afterSlideId) } : {}),
          ...(desired ? { slideId: desired } : {}),
        },
      };
    }
    case 'duplicate_slide':
      return { type: 'duplicate_slide', label: 'AI: duplicate slide', payload: { slideId: targetSlide(op, scope, defaultSlideId) } };
    case 'delete_slide': {
      const id = targetSlide(op, scope, defaultSlideId);
      // Validate before the command: a delete must name a slide that exists.
      // A stale id is a conflict the model can correct on retry; a silent
      // no-op would report success while deleting nothing.
      if (!doc.slides.some((s) => s.id === id)) throw new Error(`Unknown slide ${op.slideRef ?? op.slideId ?? defaultSlideId}`);
      return { type: 'delete_slide', label: 'AI: delete slide', payload: { slideId: id } };
    }
    case 'reorder_slide':
      return { type: 'reorder_slide', label: 'AI: reorder slide', payload: { slideId: targetSlide(op, scope, defaultSlideId), toIndex: op.toIndex } };
    case 'rename_slide':
      return { type: 'rename_slide', label: 'AI: rename slide', payload: { slideId: targetSlide(op, scope, defaultSlideId), name: op.name } };
    case 'set_slide_background':
      return { type: 'set_slide_background', label: 'AI: slide background', payload: { slideId: targetSlide(op, scope, defaultSlideId), fill: op.fill } };
    case 'set_slide_notes':
      return { type: 'set_slide_notes', label: 'AI: slide notes', payload: { slideId: targetSlide(op, scope, defaultSlideId), notes: op.notes } };
    case 'toggle_slide_hidden':
      return { type: 'toggle_slide_hidden', label: 'AI: slide visibility', payload: { slideId: targetSlide(op, scope, defaultSlideId), hidden: op.hidden } };
    case 'set_slide_transition':
      return { type: 'set_slide_transition', label: 'AI: slide transition', payload: { slideId: targetSlide(op, scope, defaultSlideId), transition: op.transition, ...(op.duration !== undefined ? { duration: op.duration } : {}) } };
    case 'update_media':
      return { type: 'update_media', label: 'AI: edit media', payload: { slideId: targetSlide(op, scope, defaultSlideId), elementId: resolveElement(scope, op.elementId), ...(op.imageUrl !== undefined ? { imageUrl: op.imageUrl } : {}), ...(op.media !== undefined ? { media: op.media } : {}) } };
    case 'set_slide_source': {
      // The slide's canonical scene, authored directly. The source payload is
      // exempt from the data-markup guard (it IS code) and is sanitized by
      // the command layer; the narrative rides the same atomic command.
      // Accepts an explicit slide, a batch ref, or the current slide — the same
      // tolerance every other slide-scoped op has, so design mode can target a
      // slide created earlier in the same batch.
      const slideId = resolveSlide(scope, op.slideRef ?? op.slideId ?? defaultSlideId);
      if (!doc.slides.some((s) => s.id === slideId)) throw new Error(`Unknown slide ${op.slideId}`);
      const resolvedSource = resolveVerifiedSceneAssets(op.source, resolvedAssets);
      assertCodePayloadIsBounded(resolvedSource);
      return {
        type: 'set_slide_source', label: 'AI: author slide source',
        payload: {
          slideId, source: formatCodePayload(resolvedSource, SLIDE_SOURCE_LIMITS),
          ...(op.expectedSourceVersion !== undefined ? { expectedSourceVersion: op.expectedSourceVersion } : {}),
          ...(op.narrative ? { narrative: op.narrative } : {}),
        },
      };
    }
    case 'add_element': {
      const requestedSlide = op.slideRef ? resolveSlide(scope, op.slideRef) : op.slideId ? resolveSlide(scope, op.slideId) : defaultSlideId;
      const slide = doc.slides.find((s) => s.id === requestedSlide);
      if (!slide) throw new Error(`Unknown slide ${requestedSlide}`);
      assertNoDangerousMarkup(op.props ?? {}, `add_element.${op.kind}`);
      if (op.props?.code && op.kind !== 'html') {
        throw new Error(`add_element: code is only valid on kind=html (got ${op.kind})`);
      }
      const id = stableElementId(doc, op.ref);
      if (op.ref) {
        if (scope.elements.has(op.ref)) throw new Error(`Duplicate element ref ${op.ref}`);
        scope.elements.set(op.ref, id);
      }
      // Merge partial image-slot payloads over safe defaults (status/fit/focal) and
      // resolve server-verified uploaded image assets strictly via `assetId`.
      const baseProps = { ...(op.props ?? {}) } as Record<string, unknown>;
      const rawAssetId =
        typeof op.props?.assetId === 'string' && op.props.assetId.trim()
          ? op.props.assetId.trim()
          : typeof op.props?.imageSlot?.assetId === 'string' && op.props.imageSlot.assetId.trim()
            ? op.props.imageSlot.assetId.trim()
            : null;
      delete baseProps.assetId;

      if (rawAssetId) {
        if (op.kind !== 'image' && op.kind !== 'image-slot' && op.kind !== 'media-frame') {
          throw new Error(`add_element: assetId is only valid on image, image-slot, or media-frame (got ${op.kind})`);
        }
        const asset = resolvedAssets?.get(rawAssetId);
        if (!asset || !asset.signedUrl) {
          throw new Error(`Unknown or unauthorized uploaded visual asset "${rawAssetId}"`);
        }
        if (op.kind === 'image-slot') {
          baseProps.imageSlot = {
            fit: 'fill',
            focalX: 0.5,
            focalY: 0.5,
            aspect: asset.aspect ?? '16:9',
            ...((op.props as { imageSlot?: Record<string, unknown> } | undefined)?.imageSlot ?? {}),
            status: 'filled',
            assetId: rawAssetId,
            imageUrl: asset.signedUrl,
          };
        } else {
          baseProps.imageUrl = asset.signedUrl;
          baseProps.fit = 'fill';
          baseProps.focalX = 0.5;
          baseProps.focalY = 0.5;
          baseProps.metadata = {
            ...((baseProps.metadata && typeof baseProps.metadata === 'object' ? baseProps.metadata : {}) as Record<string, unknown>),
            sourceAssetId: rawAssetId,
            sourceFileName: asset.fileName,
          };
        }
      } else if (op.kind === 'image-slot') {
        baseProps.imageSlot = {
          status: 'missing', fit: 'fill', focalX: 0.5, focalY: 0.5, aspect: '16:9',
          ...((op.props as { imageSlot?: Record<string, unknown> } | undefined)?.imageSlot ?? {}),
        };
      }
      // An html block the agent authored goes through the same formatting as
      // every other agent code payload (reader-stable, replay-stable).
      if (op.kind === 'html' && baseProps.code !== undefined) {
        if (!baseProps.code || typeof baseProps.code !== 'object' || Array.isArray(baseProps.code)) {
          throw new Error('add_element.html: props.code must be an authored {html, css, js} payload');
        }
        const resolvedBlockCode = resolveVerifiedSceneAssets(baseProps.code, resolvedAssets);
        baseProps.code = formatCodePayload(resolvedBlockCode, CUSTOM_CODE_LIMITS);
      }
      return {
        type: 'add_element', label: `AI: add ${op.kind}`,
        payload: {
          slideId: requestedSlide, kind: op.kind,
          ...(op.x !== undefined ? { x: op.x } : {}),
          ...(op.y !== undefined ? { y: op.y } : {}),
          ...(op.w !== undefined ? { w: op.w } : {}),
          ...(op.h !== undefined ? { h: op.h } : {}),
          props: { ...baseProps, id },
        },
      };
    }
    case 'duplicate_element': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'duplicate_element');
      return { type: 'duplicate_element', label: 'AI: duplicate', payload: { slideId, elementIds: ids } };
    }
    case 'remove_element': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'remove_element');
      return { type: 'remove_element', label: 'AI: delete', payload: { slideId, elementIds: ids } };
    }
    case 'move_element': {
      const keys = Object.keys(op.moves);
      const { slideId } = locateAll(doc, scope, keys, op, defaultSlideId, 'move_element');
      const moves: Record<string, { x: number; y: number }> = {};
      for (const [k, v] of Object.entries(op.moves)) moves[resolveElement(scope, k)] = v;
      for (const id of Object.keys(moves)) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, ['move'], 'move_element');
      }
      return { type: 'move_element', label: 'AI: move', payload: { slideId, moves } };
    }
    case 'resize_element': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['resize'], 'resize_element');
      return { type: 'resize_element', label: 'AI: resize', payload: { slideId, elementId: id, w: op.w, h: op.h, ...(op.x !== undefined ? { x: op.x } : {}), ...(op.y !== undefined ? { y: op.y } : {}) } };
    }
    case 'rotate_element': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['rotate'], 'rotate_element');
      return { type: 'rotate_element', label: 'AI: rotate', payload: { slideId, elementId: id, rotation: op.rotation } };
    }
    case 'update_text': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['typography'], 'update_text');
      assertNoDangerousMarkup(op.text, 'update_text');
      return { type: 'update_text', label: 'AI: edit text', payload: { slideId, elementId: id, text: op.text } };
    }
    case 'update_run': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['typography'], 'update_run');
      assertNoDangerousMarkup(op.patch, 'update_run');
      return { type: 'update_run', label: 'AI: format run', payload: { slideId, elementId: id, paragraph: op.paragraph, run: op.run, patch: op.patch } };
    }
    case 'update_appearance': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'update_appearance');
      assertNoDangerousMarkup(op.appearance, 'update_appearance');
      for (const id of ids) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, appearanceNeeds(op.appearance as Record<string, unknown>), 'update_appearance');
      }
      return { type: 'update_appearance', label: 'AI: restyle', payload: { slideId, elementIds: ids, appearance: op.appearance } };
    }
    case 'set_layer': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['layer'], 'set_layer');
      return { type: 'set_layer', label: 'AI: reorder layer', payload: { slideId, elementId: id, op: op.layerOp } };
    }
    case 'set_lock': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'set_lock');
      return { type: 'set_lock', label: 'AI: lock', payload: { slideId, elementIds: ids, locked: op.locked } };
    }
    case 'set_hidden': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'set_hidden');
      return { type: 'set_hidden', label: 'AI: visibility', payload: { slideId, elementIds: ids, hidden: op.hidden } };
    }
    case 'update_slot': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      if (el.kind !== 'image-slot') throw new Error(`update_slot needs an image-slot — ${id} is ${el.kind}`);
      assertNoDangerousMarkup({ subject: op.subject }, 'update_slot');
      return { type: 'update_slot', label: 'AI: image slot', payload: { slideId, elementId: id, ...(op.subject ? { subject: op.subject } : {}), ...(op.aspect ? { aspect: op.aspect } : {}) } };
    }
    case 'set_crop': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['crop'], 'set_crop');
      return { type: 'set_crop', label: 'AI: crop', payload: { slideId, elementId: id, crop: op.crop, ...(op.fit ? { fit: op.fit } : {}), ...(op.focalX !== undefined ? { focalX: op.focalX } : {}), ...(op.focalY !== undefined ? { focalY: op.focalY } : {}) } };
    }
    case 'group': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'group');
      for (const id of ids) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, ['groupable'], 'group');
      }
      return { type: 'group', label: 'AI: group', payload: { slideId, elementIds: ids } };
    }
    case 'ungroup': {
      const groupId = resolveElement(scope, op.groupId);
      const explicit = opSlide(op, scope);
      const slide = explicit
        ? doc.slides.find((s) => s.id === explicit)
        : doc.slides.find((s) => (s.groups ?? []).some((g) => g.id === groupId));
      if (!slide || !slide.groups.some((g) => g.id === groupId)) throw new Error(`Unknown group ${groupId}`);
      return { type: 'ungroup', label: 'AI: ungroup', payload: { slideId: slide.id, groupId } };
    }
    case 'align': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'align');
      for (const id of ids) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, ['move'], 'align');
      }
      return { type: 'align', label: 'AI: align', payload: { slideId, elementIds: ids, op: op.alignOp } };
    }
    case 'distribute': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'distribute');
      for (const id of ids) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, ['move'], 'distribute');
      }
      return { type: 'distribute', label: 'AI: distribute', payload: { slideId, elementIds: ids, orientation: op.orientation } };
    }
    case 'stack': {
      const { slideId, ids } = locateAll(doc, scope, op.elementIds, op, defaultSlideId, 'stack');
      for (const id of ids) {
        const el = findElement(doc, slideId, id);
        requireCaps(el.kind, id, ['move'], 'stack');
      }
      return { type: 'stack', label: 'AI: stack', payload: { slideId, elementIds: ids, direction: op.direction, ...(op.gap !== undefined ? { gap: op.gap } : {}), ...(op.align ? { align: op.align } : {}) } };
    }
    case 'update_data': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      const need: Capability[] =
        op.field === 'tableData' ? ['table-data']
        : op.field === 'chartData' ? ['chart-data']
        : op.field === 'timelineData' ? ['timeline-data']
        : ['diagram-data'];
      requireCaps(el.kind, id, need, 'update_data');
      assertNoDangerousMarkup(op.value, 'update_data');
      return { type: 'update_data', label: 'AI: edit data', payload: { slideId, elementId: id, field: op.field, value: op.value } };
    }
    case 'set_custom_code': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['custom-code'], 'set_custom_code');
      const resolvedCode = resolveVerifiedSceneAssets(op.code, resolvedAssets);
      assertCodePayloadIsBounded(resolvedCode);
      return {
        type: 'set_custom_code', label: 'AI: author code',
        payload: { slideId, elementId: id, code: formatCodePayload(resolvedCode, CUSTOM_CODE_LIMITS) },
      };
    }
    case 'apply_theme': {
      const trimmed = op.theme.trim();
      const resolved =
        findTheme(trimmed)?.name ??
        findTheme(`R1 ${trimmed}`)?.name ??
        findArtDirectionByName(trimmed)?.baseThemeName;
      if (!resolved) throw new Error(`Unknown theme ${op.theme}`);
      return { type: 'apply_theme', label: `AI: theme ${resolved}`, payload: { theme: resolved } };
    }
    case 'update_theme': {
      assertNoDangerousMarkup(op.theme, 'update_theme');
      const unsafeCssRe = /url\s*\(|@import|;|[{}]|expression\s*\(/i;
      if (op.theme.tokens) {
        for (const [k, v] of Object.entries(op.theme.tokens)) {
          if (!/^[a-zA-Z0-9_-]{1,40}$/.test(k)) {
            throw new Error(`Invalid theme token key "${k}"`);
          }
          if (unsafeCssRe.test(v)) {
            throw new Error(`Unsafe CSS value in theme token "${k}"`);
          }
        }
      }
      if (op.theme.fontPair) {
        for (const [fk, fv] of Object.entries(op.theme.fontPair)) {
          if (typeof fv === 'string' && unsafeCssRe.test(fv)) {
            throw new Error(`Unsafe CSS value in fontPair.${fk}`);
          }
        }
      }
      return { type: 'update_theme', label: 'AI: custom design system', payload: { theme: op.theme } };
    }
    case 'update_title': {
      assertNoDangerousMarkup({ title: op.title }, 'update_title');
      return { type: 'update_title', label: 'AI: rename', payload: { title: op.title } };
    }
    case 'set_deck_story': {
      assertNoDangerousMarkup({ story: op.story }, 'set_deck_story');
      return { type: 'set_deck_story', label: 'AI: deck story', payload: { story: op.story } };
    }
    case 'set_animation': {
      const { slideId, id } = locateOne(doc, scope, op.elementId, op, defaultSlideId);
      const el = findElement(doc, slideId, id);
      requireCaps(el.kind, id, ['move'], 'set_animation');
      assertNoDangerousMarkup(op.animation, 'set_animation');
      return { type: 'set_animation', label: 'AI: animate', payload: { slideId, elementId: id, animation: op.animation } };
    }
    default:
      throw new Error(`Unknown operation ${(op as { op: string }).op}`);
  }
}
