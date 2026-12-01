// ─── R1 Presentation Studio: pure state operations (M1) ──────────────────────
// Every op takes a Presentation and returns a new one. The store wraps these
// with history + validation. (M3) AI transactions compose these too.

import type { Command } from './commands';
import type { ElementGroup, Presentation, PresentationElement, Slide } from './schema';
import { MAX_DECK_COMMENTS, TRANSITION_KINDS, TRANSITION_SOUNDS, MotionSchema, createSlide, newId, stableId } from './schema';
import { createElement, getComponentDef } from './registry';
import {
  ERASED_SCENE_ERROR,
  customCodeScope,
  erasedScene,
  sanitizeCustomCode,
  sanitizeSlideSource,
  slideSourceScope,
} from './custom-code';
import { alignElements, applyGroupMove, childOffsets, clampGeometry, distributeElements, rotateGroupChildren, scaleGroupChildren, unionBounds } from './geometry';
import type { AlignOp } from './geometry';
import { stackLayout } from './layout';
import { applyTheme, getTheme } from './themes';

function clone<T>(v: T): T {
  return JSON.parse(JSON.stringify(v)) as T;
}

function getSlide(doc: Presentation, slideId: string): Slide {
  const s = doc.slides.find((x) => x.id === slideId);
  if (!s) throw new Error(`Unknown slide ${slideId}`);
  return s;
}

function renumberLayers(slide: Slide): void {
  const sorted = [...slide.elements].sort((a, b) => a.layerIndex - b.layerIndex);
  sorted.forEach((e, i) => { e.layerIndex = i; });
}

/**
 * Attach authored code to an element in its canonical, sanitized form. This is
 * the ONLY way code enters a document: every path (AI op, inspector, import)
 * goes through here, so stored markup is always allowlisted and block-scoped.
 */
function applyCustomCode(el: PresentationElement, raw: unknown): void {
  if (el.kind !== 'html') {
    throw new Error(`Only html elements may carry custom code (this is ${el.kind})`);
  }
  const clean = sanitizeCustomCode(raw, customCodeScope(el.id));
  if (!clean.ok) throw new Error(clean.errors[0] ?? 'Invalid custom code');
  el.code = clean.value;
}

export function applyCommand(doc: Presentation, cmd: Command): Presentation {
  const next: Presentation = clone(doc);
  const p = cmd.payload as Record<string, any>;
  next.metadata = { ...next.metadata, updatedAt: new Date().toISOString() };

  switch (cmd.type) {
    case 'create_slide': {
      // An explicit id (the agent derives one from its batch ref) makes
      // creation replay-stable: re-running the same batch from the same base
      // document produces the same slide identity. An id that already exists
      // is a hard error — never a silent overwrite of the older slide.
      const requested = typeof p.slideId === 'string' && p.slideId ? p.slideId : '';
      if (requested) {
        const parsed = stableId.safeParse(requested);
        if (!parsed.success) throw new Error(`Invalid slide id ${requested}`);
        if (next.slides.some((s) => s.id === parsed.data)) throw new Error(`Duplicate slide id ${parsed.data}`);
      }
      const slide = createSlide(typeof p.name === 'string' ? p.name : '');
      if (next.theme?.tokens?.bg) {
        slide.background = { fill: next.theme.tokens.bg };
      }
      if (requested) slide.id = requested;
      if (typeof p.afterSlideId === 'string') {
        const idx = next.slides.findIndex((s) => s.id === p.afterSlideId);
        next.slides.splice(idx < 0 ? next.slides.length : idx + 1, 0, slide);
      } else next.slides.push(slide);
      return next;
    }
    case 'duplicate_slide': {
      const src = getSlide(next, String(p.slideId));
      const copy: Slide = clone(src);
      copy.id = newId('slide');
      copy.name = `${src.name || 'Slide'} copy`;
      const idMap = new Map<string, string>();
      copy.elements.forEach((e) => {
        const nid = newId('el');
        idMap.set(e.id, nid);
        e.id = nid;
        delete e.groupId;
      });
      copy.groups = src.groups.map((g) => ({
        ...clone(g),
        id: newId('grp'),
        slideId: copy.id,
        children: g.children.map((c) => idMap.get(c) ?? c),
      }));
      copy.groups.forEach((g) => {
        g.children.forEach((c) => {
          const el = copy.elements.find((e) => e.id === c);
          if (el) el.groupId = g.id;
        });
      });
      renumberLayers(copy);
      const idx = next.slides.findIndex((s) => s.id === src.id);
      next.slides.splice(idx + 1, 0, copy);
      return next;
    }
    case 'delete_slide': {
      next.slides = next.slides.filter((s) => s.id !== String(p.slideId));
      return next;
    }
    case 'reorder_slide': {
      const from = next.slides.findIndex((s) => s.id === String(p.slideId));
      if (from < 0) throw new Error('Unknown slide');
      const [moved] = next.slides.splice(from, 1);
      const to = Math.max(0, Math.min(next.slides.length, Number(p.toIndex ?? next.slides.length)));
      next.slides.splice(to, 0, moved);
      return next;
    }
    case 'rename_slide': {
      getSlide(next, String(p.slideId)).name = String(p.name ?? '').slice(0, 200);
      return next;
    }
    case 'set_slide_background': {
      getSlide(next, String(p.slideId)).background = {
        fill: typeof p.fill === 'string' ? p.fill : '#ffffff',
        ...(typeof p.imageUrl === 'string' ? { imageUrl: p.imageUrl } : {}),
      };
      return next;
    }
    case 'set_slide_notes': {
      getSlide(next, String(p.slideId)).notes = String(p.notes ?? '').slice(0, 5000);
      return next;
    }
    case 'toggle_slide_hidden': {
      const s = getSlide(next, String(p.slideId));
      s.hidden = typeof p.hidden === 'boolean' ? p.hidden : !s.hidden;
      return next;
    }
    case 'set_slide_build_mode': {
      // M8: how a slide's entrance animations are delivered. Closed enum only —
      // an unknown request is rejected, never coerced.
      const s = getSlide(next, String(p.slideId));
      const mode = String(p.mode ?? '');
      if (mode !== 'auto' && mode !== 'manual') throw new Error('Unknown build mode');
      s.buildMode = mode;
      return next;
    }
    case 'set_slide_source': {
      // Phase 2: the slide itself is HTML-first. HTML/CSS/JS commit atomically
      // as one source revision; narrative metadata may ride along without
      // bumping the revision. Blank source removes the layer (native-only).
      const s = getSlide(next, String(p.slideId));
      const current = s.source;
      if (p.expectedSourceVersion !== undefined && p.expectedSourceVersion !== null) {
        const want = Number(p.expectedSourceVersion);
        const have = current?.sourceVersion ?? 1;
        if (Number.isFinite(want) && want !== have) {
          throw new Error(
            `SOURCE_VERSION_CONFLICT: slide source is at revision ${have}, writer expected ${want}. Re-read the slide and retry.`,
          );
        }
      }
      const raw = (p.source ?? {}) as Record<string, unknown>;
      const html = typeof raw.html === 'string' ? raw.html : current?.html ?? '';
      const css = typeof raw.css === 'string' ? raw.css : current?.css ?? '';
      const js = typeof raw.js === 'string' ? raw.js : current?.js ?? '';
      const clean = sanitizeSlideSource({ html, css, js }, slideSourceScope(s.id));
      if (!clean.ok) throw new Error(`Slide source rejected: ${clean.errors[0]}`);
      // The payload carried markup the allowlist refused entirely. Writing it
      // would empty the scene (or drop the layer), so refuse: clearing a scene
      // must be an explicit empty field, never the result of a paste the
      // sanitizer could not accept.
      if (typeof raw.html === 'string' && erasedScene(raw.html, clean.value.html)) {
        throw new Error(`Slide source rejected: ${ERASED_SCENE_ERROR}`);
      }
      const blank = !clean.value.html.trim() && !clean.value.js.trim();
      const sourceChanged =
        !current ||
        current.html !== clean.value.html ||
        current.css !== clean.value.css ||
        current.js !== clean.value.js;
      if (blank) {
        // No scene left: drop the layer entirely so the slide renders
        // native-only, exactly like a legacy slide.
        if (current !== undefined || p.narrative !== undefined) s.source = undefined;
      } else if (sourceChanged) {
        s.source = {
          ...clean.value,
          sourceVersion: (current?.sourceVersion ?? 0) + 1,
        };
      }
      if (p.narrative !== undefined && p.narrative !== null && typeof p.narrative === 'object') {
        const n = p.narrative as Record<string, unknown>;
        const pick = (k: string, max: number): string | undefined => {
          const v = n[k];
          return typeof v === 'string' ? v.trim().slice(0, max) || undefined : undefined;
        };
        const merged = { ...(s.narrative ?? {}) } as Record<string, string | undefined>;
        for (const [k, max] of [['purpose', 500], ['keyMessage', 500], ['role', 120], ['visualFocus', 300], ['transitionIntent', 300]] as const) {
          const v = pick(k, max);
          if (v !== undefined) merged[k] = v;
        }
        s.narrative = Object.keys(merged).length > 0 ? (merged as Slide['narrative']) : undefined;
      }
      return next;
    }
    case 'set_deck_story': {
      const raw = (p.story ?? {}) as Record<string, unknown>;
      const pick = (k: string, max: number): string | undefined => {
        const v = raw[k];
        return typeof v === 'string' ? v.trim().slice(0, max) || undefined : undefined;
      };
      const merged = { ...(next.story ?? {}) } as Record<string, string | undefined>;
      for (const [k, max] of [['topic', 300], ['audience', 300], ['goal', 500], ['tone', 120], ['narrativeArc', 500], ['visualLanguage', 500]] as const) {
        const v = pick(k, max);
        if (v !== undefined) merged[k] = v;
      }
      next.story = Object.keys(merged).length > 0 ? (merged as Presentation['story']) : undefined;
      return next;
    }
    case 'add_element': {
      const slide = getSlide(next, String(p.slideId));
      const kind = p.kind as PresentationElement['kind'];
      const def = getComponentDef(kind);
      void def;
      const el = createElement(kind, {
        x: Number(p.x ?? 96), y: Number(p.y ?? 96),
        w: Number(p.w ?? 0) || undefined, h: Number(p.h ?? 0) || undefined,
        layerIndex: slide.elements.length,
      });
      if (p.props && typeof p.props === 'object') Object.assign(el, clone(p.props));
      if (p.props && typeof p.props === 'object' && 'code' in p.props) {
        applyCustomCode(el, (el as { code?: unknown }).code);
      }
      el.layerIndex = slide.elements.length;
      slide.elements.push(el);
      return next;
    }
    case 'remove_element': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      slide.elements = slide.elements.filter((e) => !ids.has(e.id));
      // Drop groups left empty; detach removed children.
      slide.groups = slide.groups
        .map((g) => ({ ...g, children: g.children.filter((c) => !ids.has(c)) }))
        .filter((g) => g.children.length > 0);
      slide.elements.forEach((e) => {
        if (e.groupId && !slide.groups.some((g) => g.id === e.groupId)) delete e.groupId;
      });
      renumberLayers(slide);
      return next;
    }
    case 'duplicate_element': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      const copies: PresentationElement[] = [];
      for (const e of slide.elements) {
        if (!ids.has(e.id)) continue;
        const c = clone(e);
        c.id = newId('el');
        c.x += 24; c.y += 24;
        c.layerIndex = slide.elements.length + copies.length;
        delete c.groupId;
        copies.push(c);
      }
      slide.elements.push(...copies);
      return next;
    }
    case 'move_element': {
      const slide = getSlide(next, String(p.slideId));
      const moves = p.moves as Record<string, { x: number; y: number }>;
      for (const el of slide.elements) {
        const m = moves[el.id];
        if (m && !el.locked) {
          el.x = Math.round(Number(m.x));
          el.y = Math.round(Number(m.y));
        }
      }
      // Keep group bounds in sync.
      syncGroupBounds(slide);
      return next;
    }
    case 'resize_element': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      const clamped = clampGeometry(el, Number(p.w), Number(p.h));
      el.w = clamped.w; el.h = clamped.h;
      if (p.x !== undefined) el.x = Math.round(Number(p.x));
      if (p.y !== undefined) el.y = Math.round(Number(p.y));
      // Canva-style text scaling: a corner-drag resize scales the type with
      // the box (same command, same undo step). Edge drags and numeric W/H
      // edits omit scaleText, so they reflow instead of scaling.
      const f = Number(p.scaleText);
      if (el.text && Number.isFinite(f) && f > 0 && f !== 1) {
        for (const pg of el.text.paragraphs) {
          for (const r of pg.runs) {
            const scaled = Math.round((r.fontSize ?? 20) * f * 10) / 10;
            r.fontSize = Math.max(1, Math.min(800, scaled));
          }
        }
        markTouched(el);
      }
      syncGroupBounds(slide);
      return next;
    }
    case 'rotate_element': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      let d = Number(p.rotation);
      if (!Number.isFinite(d)) throw new Error('Invalid rotation');
      d = ((d % 360) + 360) % 360;
      if (d > 180) d -= 360;
      el.rotation = Math.round(d);
      return next;
    }
    case 'update_text': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      el.text = clone(p.text);
      markTouched(el);
      return next;
    }
    case 'update_appearance': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[] ?? [String(p.elementId)]).map(String));
      for (const el of slide.elements) {
        if (!ids.has(el.id) || el.locked) continue;
        el.appearance = { ...(el.appearance ?? {}), ...(clone(p.appearance ?? {})) };
        markTouched(el);
      }
      return next;
    }
    case 'update_constraints': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      const patch = clone(p.constraints ?? {}) as Record<string, unknown>;
      const merged: Record<string, unknown> = { ...(el.constraints ?? {}) };
      for (const [k, v] of Object.entries(patch)) {
        if (v === null) delete merged[k];
        else merged[k] = v;
      }
      el.constraints = merged as typeof el.constraints;
      return next;
    }
    case 'set_layer': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      const max = slide.elements.length - 1;
      const op = String(p.op);
      if (op === 'front') el.layerIndex = max + 1;
      else if (op === 'back') el.layerIndex = -1;
      else if (op === 'forward') el.layerIndex += 1.5;
      else if (op === 'backward') el.layerIndex -= 1.5;
      renumberLayers(slide);
      return next;
    }
    case 'set_lock': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      for (const el of slide.elements) if (ids.has(el.id)) el.locked = Boolean(p.locked);
      return next;
    }
    case 'set_hidden': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      for (const el of slide.elements) if (ids.has(el.id)) el.hidden = Boolean(p.hidden);
      return next;
    }
    case 'group': {
      const slide = getSlide(next, String(p.slideId));
      const ids = (p.elementIds as string[]).map(String);
      if (ids.length < 2) throw new Error('Grouping requires at least 2 elements');
      const members = ids.map((id) => {
        const e = slide.elements.find((x) => x.id === id);
        if (!e) throw new Error(`Unknown element ${id}`);
        if (e.groupId) throw new Error('Nesting is disabled in M1');
        return e;
      });
      const bounds = unionBounds(members.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h })));
      const g: ElementGroup = {
        id: newId('grp'), slideId: slide.id,
        children: ids,
        transform: { x: bounds.x, y: bounds.y, rotation: 0 },
        bounds, locked: false, hidden: false, metadata: {},
      };
      slide.groups.push(g);
      members.forEach((m) => { m.groupId = g.id; });
      void childOffsets;
      void applyGroupMove;
      return next;
    }
    case 'ungroup': {
      const slide = getSlide(next, String(p.slideId));
      const gid = String(p.groupId);
      slide.groups = slide.groups.filter((g) => g.id !== gid);
      slide.elements.forEach((e) => { if (e.groupId === gid) delete e.groupId; });
      return next;
    }
    case 'align': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      const members = slide.elements.filter((e) => ids.has(e.id) && !e.locked);
      const moves = alignElements(members, String(p.op) as AlignOp);
      for (const el of members) {
        const m = moves[el.id];
        if (m) { el.x = m.x; el.y = m.y; }
      }
      syncGroupBounds(slide);
      return next;
    }
    case 'distribute': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      const members = slide.elements.filter((e) => ids.has(e.id) && !e.locked);
      const moves = distributeElements(members, p.orientation === 'vertical' ? 'vertical' : 'horizontal');
      for (const el of members) {
        const m = moves[el.id];
        if (m) { el.x = m.x; el.y = m.y; }
      }
      syncGroupBounds(slide);
      return next;
    }
    case 'fill_image_slot': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (el.kind !== 'image-slot') throw new Error('Element is not an image slot');
      el.imageSlot = {
        ...(el.imageSlot ?? { subject: 'Image needed', aspect: '16:9', status: 'missing' as const, fit: 'fill' as const, focalX: 0.5, focalY: 0.5 }),
        status: 'filled',
        imageUrl: String(p.imageUrl ?? ''),
      };
      return next;
    }
    case 'set_image_url': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (el.kind !== 'image') throw new Error('Element is not an image');
      el.imageUrl = String(p.imageUrl ?? '');
      return next;
    }
    case 'update_theme': {
      const patch = clone((p.theme ?? {}) as Record<string, unknown>);
      const prev = next.theme ?? {};
      next.theme = {
        ...prev,
        ...patch,
        ...(patch.tokens && typeof patch.tokens === 'object'
          ? { tokens: { ...(prev.tokens ?? {}), ...(patch.tokens as Record<string, string>) } }
          : {}),
        ...(patch.fontPair && typeof patch.fontPair === 'object'
          ? { fontPair: { ...(prev.fontPair ?? {}), ...(patch.fontPair as Record<string, string>) } }
          : {}),
      };
      return next;
    }
    case 'apply_theme': {
      const applied = applyTheme(next, getTheme(String(p.theme ?? '')));
      // Preserve the outer updatedAt stamp.
      applied.metadata = { ...applied.metadata, updatedAt: next.metadata?.updatedAt ?? '' };
      return applied;
    }
    case 'stack': {
      const slide = getSlide(next, String(p.slideId));
      const ids = new Set((p.elementIds as string[]).map(String));
      const members = slide.elements.filter((e) => ids.has(e.id) && !e.locked);
      if (members.length < 2) throw new Error('Stack requires at least 2 unlocked elements');
      const moves = stackLayout(members, {
        direction: p.direction === 'row' ? 'row' : 'column',
        gap: Math.max(0, Math.min(400, Number(p.gap ?? 16))),
        align: p.align === 'center' || p.align === 'end' ? p.align : 'start',
      });
      for (const el of members) {
        const m = moves[el.id];
        if (m) { el.x = m.x; el.y = m.y; }
      }
      // Record intent when the selection is exactly one group's children.
      const group = slide.groups.find((g) => g.children.length === members.length && g.children.every((c) => ids.has(c)));
      if (group) {
        group.layout = {
          direction: p.direction === 'row' ? 'row' : 'column',
          gap: Math.max(0, Math.min(400, Number(p.gap ?? 16))),
          align: p.align === 'center' || p.align === 'end' ? p.align : 'start',
        };
      }
      syncGroupBounds(slide);
      return next;
    }
    case 'set_crop': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (el.kind !== 'image' && el.kind !== 'image-slot') throw new Error('Only images can be cropped');
      if (p.crop === null || p.crop === undefined) {
        delete el.crop;
      } else {
        const c = p.crop as { x: number; y: number; w: number; h: number; zoom?: number };
        if (!(c.w > 0 && c.h > 0 && c.x >= 0 && c.y >= 0 && c.x + c.w <= 1 + 1e-9 && c.y + c.h <= 1 + 1e-9)) {
          throw new Error('Crop rectangle exceeds source bounds');
        }
        el.crop = {
          x: c.x, y: c.y, w: Math.min(1, c.w), h: Math.min(1, c.h),
          ...(c.zoom ? { zoom: Math.max(1, Math.min(8, c.zoom)) } : {}),
        };
      }
      if (p.fit === 'fit' || p.fit === 'fill') el.fit = p.fit;
      if (p.focalX !== undefined) el.focalX = Math.max(0, Math.min(1, Number(p.focalX)));
      if (p.focalY !== undefined) el.focalY = Math.max(0, Math.min(1, Number(p.focalY)));
      return next;
    }
    case 'update_run': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (!el.text) throw new Error('Element has no text');
      const para = el.text.paragraphs[Number(p.paragraph ?? 0)];
      if (!para) throw new Error('Unknown paragraph');
      const run = para.runs[Number(p.run ?? 0)];
      if (!run) throw new Error('Unknown run');
      const patch = clone(p.patch ?? {}) as Record<string, unknown>;
      delete (patch as Record<string, unknown>).text; // text edits go through update_text
      Object.assign(run, patch);
      markTouched(el);
      return next;
    }
    case 'update_data': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      const field = String(p.field ?? '');
      if (field !== 'tableData' && field !== 'chartData' && field !== 'timelineData' && field !== 'diagramData') {
        throw new Error('Unknown data field');
      }
      (el as Record<string, unknown>)[field] = clone(p.value ?? {});
      markTouched(el);
      return next;
    }
    case 'update_slot': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (el.kind !== 'image-slot') throw new Error('Element is not an image slot');
      el.imageSlot = {
        ...(el.imageSlot ?? { subject: '', aspect: '16:9', status: 'missing' as const, fit: 'fill' as const, focalX: 0.5, focalY: 0.5 }),
        ...(typeof p.subject === 'string' ? { subject: p.subject.slice(0, 300) } : {}),
        ...(typeof p.aspect === 'string' ? { aspect: p.aspect.slice(0, 20) } : {}),
      };
      return next;
    }
    case 'resize_group': {
      const slide = getSlide(next, String(p.slideId));
      const g = slide.groups.find((x) => x.id === String(p.groupId));
      if (!g) throw new Error('Unknown group');
      if (g.locked) return next;
      const kids = g.children
        .map((id) => slide.elements.find((e) => e.id === id))
        .filter((e): e is PresentationElement => e !== undefined && !e.locked);
      const to = p.bounds as { x: number; y: number; w: number; h: number };
      if (!(to.w > 0 && to.h > 0)) throw new Error('Invalid group bounds');
      const scaled = scaleGroupChildren(g.bounds, to, kids);
      for (const el of kids) {
        const s = scaled[el.id];
        if (s) { el.x = s.x; el.y = s.y; el.w = s.w; el.h = s.h; }
      }
      g.bounds = { ...to };
      g.transform = { x: to.x, y: to.y, rotation: g.transform?.rotation ?? 0 };
      return next;
    }
    case 'rotate_group': {
      const slide = getSlide(next, String(p.slideId));
      const g = slide.groups.find((x) => x.id === String(p.groupId));
      if (!g) throw new Error('Unknown group');
      if (g.locked) return next;
      const kids = g.children
        .map((id) => slide.elements.find((e) => e.id === id))
        .filter((e): e is PresentationElement => e !== undefined && !e.locked);
      const center = { x: g.bounds.x + g.bounds.w / 2, y: g.bounds.y + g.bounds.h / 2 };
      const rotated = rotateGroupChildren(center, Number(p.delta ?? 0), kids.map((k) => ({ id: k.id, x: k.x, y: k.y, w: k.w, h: k.h, rotation: k.rotation ?? 0 })));
      for (const el of kids) {
        const r = rotated[el.id];
        if (r) { el.x = r.x; el.y = r.y; el.rotation = r.rotation; }
      }
      syncGroupBounds(slide);
      return next;
    }
    case 'set_slide_transition': {
      // M11 (DeckCraft parity): the full gallery, effect options and sounds;
      // `applyToAll` commits every slide in the same undo step. Legacy callers
      // rely on unknown transition names being ignored (never stored).
      const applyAll = p.applyToAll === true;
      const rawKind = typeof p.transition === 'string' ? p.transition : undefined;
      const kind = rawKind !== undefined && (TRANSITION_KINDS as readonly string[]).includes(rawKind) ? rawKind : undefined;
      const sound = typeof p.sound === 'string' ? p.sound : undefined;
      if (sound !== undefined && !(TRANSITION_SOUNDS as readonly string[]).includes(sound)) {
        throw new Error('Unknown transition sound');
      }
      const option = typeof p.option === 'string' ? p.option.trim().slice(0, 40) : undefined;
      const duration = p.duration !== undefined ? Math.max(0, Math.min(10, Number(p.duration))) : undefined;
      const targets = applyAll ? next.slides : [getSlide(next, String(p.slideId))];
      if (applyAll && p.slideId !== undefined) {
        // The calling slide must exist even when the payload names one.
        getSlide(next, String(p.slideId));
      }
      for (const slide of targets) {
        if (kind !== undefined) slide.transition = kind as (typeof TRANSITION_KINDS)[number];
        if (option !== undefined) slide.transitionOption = option === '' ? undefined : option;
        if (sound !== undefined) slide.transitionSound = sound === 'none' ? undefined : (sound as (typeof TRANSITION_SOUNDS)[number]);
        if (typeof p.soundLoop === 'boolean') slide.transitionSoundLoop = p.soundLoop;
        if (duration !== undefined) slide.transitionDuration = duration;
        if (p.easing !== undefined) slide.transitionEasing = p.easing as Slide['transitionEasing'];
      }
      return next;
    }
    case 'set_animation': {
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (p.animation === null || p.animation === undefined) {
        delete el.animation;
        return next;
      }
      // M11: never trust the payload — parse through the motion schema so
      // unknown fields are stripped and bad values reject the command.
      const parsed = MotionSchema.safeParse(p.animation);
      if (!parsed.success) throw new Error('Invalid animation');
      el.animation = clone(parsed.data ?? {});
      return next;
    }
    case 'apply_animation_painter': {
      // M11 (DeckCraft animation.painterApply): copy one element's animation
      // payload onto N targets, as ONE undo step. Locked targets are skipped.
      const slide = getSlide(next, String(p.slideId));
      const ids = Array.isArray(p.targetIds) ? p.targetIds.map(String) : [];
      if (ids.length === 0) throw new Error('No target elements');
      if (p.animation === null) {
        for (const id of ids) {
          const el = slide.elements.find((e) => e.id === id);
          if (el && !el.locked) delete el.animation;
        }
        return next;
      }
      const parsed = MotionSchema.safeParse(p.animation);
      if (!parsed.success) throw new Error('Invalid animation');
      const payload = clone(parsed.data ?? {});
      for (const id of ids) {
        const el = slide.elements.find((e) => e.id === id);
        if (!el || el.locked) continue;
        el.animation = clone(payload);
      }
      return next;
    }
    case 'set_custom_code': {
      // M10: authored HTML/CSS/JS. Sanitized on the way in; blank code removes
      // the block's content rather than the element itself.
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      const code = p.code === null || p.code === undefined ? { html: '', css: '', js: '' } : p.code;
      applyCustomCode(el, code);
      if (!el.code!.html.trim() && !el.code!.js.trim()) delete el.code;
      markTouched(el);
      return next;
    }
    case 'add_comment': {
      const comment = p.comment as { id?: unknown; author?: unknown; body?: unknown; slideId?: unknown; createdAt?: unknown } | undefined;
      if (!comment || typeof comment.id !== 'string' || !comment.id) throw new Error('Invalid comment');
      if (typeof comment.author !== 'string' || !comment.author.trim()) throw new Error('Invalid comment author');
      if (typeof comment.body !== 'string' || !comment.body.trim()) throw new Error('Invalid comment body');
      const entry = {
        id: comment.id.slice(0, 80),
        ...(typeof comment.slideId === 'string' && comment.slideId ? { slideId: comment.slideId.slice(0, 80) } : {}),
        author: comment.author.trim().slice(0, 80),
        body: comment.body.trim().slice(0, 2000),
        createdAt: typeof comment.createdAt === 'string' ? comment.createdAt.slice(0, 40) : new Date().toISOString(),
      };
      const existing = Array.isArray(next.comments) ? next.comments : [];
      const capped = [...existing.filter((c) => c.id !== entry.id), entry];
      next.comments = capped.length > MAX_DECK_COMMENTS ? capped.slice(capped.length - MAX_DECK_COMMENTS) : capped;
      return next;
    }
    case 'remove_comment': {
      const id = String(p.commentId ?? '');
      if (!id) throw new Error('Invalid comment id');
      next.comments = (Array.isArray(next.comments) ? next.comments : []).filter((c) => c.id !== id);
      return next;
    }
    case 'update_title': {
      next.title = String(p.title ?? next.title).slice(0, 300);
      return next;
    }
    case 'update_media': {
      // Phase 7 media: playback config for media-frame elements (additive).
      const slide = getSlide(next, String(p.slideId));
      const el = slide.elements.find((e) => e.id === String(p.elementId));
      if (!el) throw new Error('Unknown element');
      if (el.locked) return next;
      if (el.kind !== 'media-frame') throw new Error('Only media-frame elements may carry media');
      if (typeof p.imageUrl === 'string' && p.imageUrl.trim()) el.imageUrl = p.imageUrl.trim().slice(0, 2000);
      if (p.media && typeof p.media === 'object') {
        const m = p.media as Record<string, unknown>;
        const prev = ((el.metadata as Record<string, unknown> | undefined)?.media ?? {}) as Record<string, unknown>;
        const nextMedia: Record<string, unknown> = { ...prev };
        if (typeof m.autoplay === 'boolean') nextMedia.autoplay = m.autoplay;
        if (typeof m.loop === 'boolean') nextMedia.loop = m.loop;
        if (typeof m.muted === 'boolean') nextMedia.muted = m.muted;
        if (typeof m.volume === 'number' && m.volume >= 0 && m.volume <= 1) nextMedia.volume = m.volume;
        if (typeof m.start === 'number' && m.start >= 0) nextMedia.start = m.start;
        if (m.end === null) nextMedia.end = null;
        else if (typeof m.end === 'number' && m.end > 0) nextMedia.end = m.end;
        el.metadata = { ...(el.metadata ?? {}), media: nextMedia };
      }
      markTouched(el);
      return next;
    }
    case 'apply_transaction': {
      // Atomic batch: apply sub-commands in order; throw aborts whole txn.
      const ops = (p.ops as Command[]) ?? [];
      let acc = next;
      for (const op of ops) acc = applyCommand(acc, { ...op, label: op.label || cmd.label });
      return acc;
    }
    default:
      throw new Error(`Unknown command ${(cmd as Command).type}`);
  }
}

/** Flag explicit user styling so applyTheme() never overwrites it. */
function markTouched(el: PresentationElement): void {
  el.metadata = { ...(el.metadata ?? {}), styleTouched: true };
}

function syncGroupBounds(slide: Slide): void {
  for (const g of slide.groups) {
    const kids = g.children
      .map((id) => slide.elements.find((e) => e.id === id))
      .filter((e): e is PresentationElement => Boolean(e));
    if (kids.length === 0) continue;
    const b = unionBounds(kids.map((e) => ({ x: e.x, y: e.y, w: e.w, h: e.h })));
    g.bounds = b;
    g.transform = { x: b.x, y: b.y, rotation: g.transform?.rotation ?? 0 };
  }
}
