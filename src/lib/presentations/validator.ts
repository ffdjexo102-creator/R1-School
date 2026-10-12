// ─── R1 Presentation Studio: document validator (M1) ─────────────────────────
// Renderer + persistence + (M3) AI operations all pass through here.
// Never blindly trust malformed state.

import { SLIDE_HEIGHT, SLIDE_WIDTH, parsePresentation } from './schema';
import type { Presentation } from './schema';
import { COMPONENT_KINDS } from './schema';
import { getComponentDef } from './registry';
import { customCodeScope, isCanonicalCustomCode, sanitizeCustomCode, sanitizeSlideSource, slideSourceScope, stripDocTypes } from './custom-code';

export interface ValidationIssue {
  path: string;
  message: string;
}

export interface ValidationResult {
  valid: boolean;
  issues: ValidationIssue[];
}

const KINDS = new Set<string>(COMPONENT_KINDS as readonly string[]);

export function validatePresentation(raw: unknown): ValidationResult {
  const issues: ValidationIssue[] = [];
  let doc: Presentation;
  try {
    doc = parsePresentation(raw);
  } catch (e) {
    return { valid: false, issues: [{ path: '$', message: e instanceof Error ? e.message : 'invalid document' }] };
  }

  const slideIds = new Set<string>();
  for (let si = 0; si < doc.slides.length; si += 1) {
    const slide = doc.slides[si];
    const spath = `slides[${si}]`;
    if (slideIds.has(slide.id)) issues.push({ path: spath, message: `duplicate slide id ${slide.id}` });
    slideIds.add(slide.id);

    // Phase 2: slide-level source must be sanitized + canonical, exactly like
    // element custom code. A blank layer is normalized away by the command
    // layer, so anything stored here must be a real scene.
    if (slide.source !== undefined) {
      const res = sanitizeSlideSource(slide.source, slideSourceScope(slide.id));
      if (!res.ok) {
        issues.push({ path: `${spath}.source`, message: `slide source rejected: ${res.errors[0]}` });
      } else {
        const s = slide.source;
        // Tolerance for documents written before the sanitizer stripped doctype
        // declarations: a residue like `<!DOCTYPE html>` alone used to be stored
        // verbatim, and rejecting it would freeze every command on that deck.
        // Compare against the stored value as it would be written today —
        // doctype declarations removed. The next write stores the canonical
        // form and heals it.
        if (
          res.value.html !== stripDocTypes(s.html) || res.value.css !== s.css || res.value.js !== s.js ||
          (!s.html.trim() && !s.js.trim())
        ) {
          issues.push({ path: `${spath}.source`, message: 'slide source is not in sanitized form' });
        }
      }
    }

    const slideWidth = doc.settings?.size?.w ?? SLIDE_WIDTH;
    const slideHeight = doc.settings?.size?.h ?? SLIDE_HEIGHT;
    const elIds = new Set<string>();
    const layerSet = new Set<number>();
    slide.elements.forEach((el, ei) => {
      const epath = `${spath}.elements[${ei}]`;
      if (elIds.has(el.id)) issues.push({ path: epath, message: `duplicate element id ${el.id}` });
      elIds.add(el.id);
      if (!KINDS.has(el.kind)) issues.push({ path: epath, message: `unknown component kind ${el.kind}` });
      if (!(el.w > 0) || !(el.h > 0) || !Number.isFinite(el.w) || !Number.isFinite(el.h)) {
        issues.push({ path: epath, message: 'non-positive or non-finite dimensions' });
      }
      if (!Number.isFinite(el.x) || !Number.isFinite(el.y)) {
        issues.push({ path: epath, message: 'non-finite position' });
      }
      if (el.x < -SLIDE_WIDTH || el.y < -SLIDE_HEIGHT || el.x > SLIDE_WIDTH * 2 || el.y > SLIDE_HEIGHT * 2) {
        issues.push({ path: epath, message: 'element far outside slide bounds' });
      }
      if (layerSet.has(el.layerIndex)) {
        issues.push({ path: epath, message: `duplicate layerIndex ${el.layerIndex}` });
      }
      layerSet.add(el.layerIndex);

      // Registry constraint checks (min sizes).
      try {
        const def = getComponentDef(el.kind);
        if (def.constraints.minWidth && el.w < def.constraints.minWidth) {
          issues.push({ path: epath, message: `width below minimum ${def.constraints.minWidth}` });
        }
        if (def.constraints.minHeight && el.h < def.constraints.minHeight) {
          issues.push({ path: epath, message: `height below minimum ${def.constraints.minHeight}` });
        }
        if (def.constraints.fixedAspect && Math.abs(el.w - el.h) > 1) {
          issues.push({ path: epath, message: 'fixed-aspect element is not square' });
        }
      } catch {
        issues.push({ path: epath, message: 'registry lookup failed' });
      }

      // Chart referential integrity.
      if (el.chartData) {
        for (const s of el.chartData.series) {
          if (s.values.length !== el.chartData.labels.length) {
            issues.push({ path: epath, message: `chart series "${s.name}" length != labels length` });
          }
        }
      }
      if (el.diagramData) {
        const ids = new Set(el.diagramData.nodes.map((n) => n.id));
        for (const e of el.diagramData.edges) {
          if (!ids.has(e.from) || !ids.has(e.to)) {
            issues.push({ path: epath, message: `diagram edge "${e.id}" references unknown node` });
          }
        }
      }
      if (el.kind === 'image-slot') {
        if (!el.imageSlot?.subject) issues.push({ path: epath, message: 'image slot missing subject' });
      }
      if (el.crop) {
        if (el.crop.x + el.crop.w > 1 + 1e-9 || el.crop.y + el.crop.h > 1 + 1e-9) {
          issues.push({ path: epath, message: 'crop rectangle exceeds source bounds' });
        }
      }
      if (el.groupId && !slide.groups.some((g) => g.id === el.groupId)) {
        issues.push({ path: epath, message: `broken group reference ${el.groupId}` });
      }

      // M10 custom code: only `html` elements may carry authored code, it must
      // already be sanitized/canonical, and a block with nothing in it is a
      // defect (it would render as an empty frame that still catches clicks).
      if (el.code !== undefined) {
        if (el.kind !== 'html') {
          issues.push({ path: `${epath}.code`, message: `only html elements may carry custom code (this is ${el.kind})` });
        } else {
          const scope = customCodeScope(el.id);
          const clean = sanitizeCustomCode(el.code, scope);
          if (!clean.ok) {
            for (const err of clean.errors) issues.push({ path: `${epath}.code`, message: err });
          } else {
            // Same doctype tolerance as slide source: a block stored before the
            // sanitizer stripped declarations carries a residue that must not
            // invalidate the whole deck. Everything else still has to be
            // byte-for-byte canonical.
            const codeWithoutDocTypes = { ...el.code, html: stripDocTypes(el.code.html) };
            if (!isCanonicalCustomCode(codeWithoutDocTypes, scope)) {
              issues.push({ path: `${epath}.code`, message: 'custom code is not in sanitized form' });
            } else if (el.code.html.trim().length === 0 && el.code.js.trim().length === 0) {
              issues.push({ path: `${epath}.code`, message: 'custom block has no markup or script' });
            }
          }
        }
      } else if (el.kind === 'html') {
        issues.push({ path: epath, message: 'html element has no custom code' });
      }
    });

    // Group integrity: children exist, no nesting in M1, bounds sane.
    for (const g of slide.groups) {
      const gpath = `${spath}.groups.${g.id}`;
      for (const childId of g.children) {
        const child = slide.elements.find((e) => e.id === childId);
        if (!child) {
          issues.push({ path: gpath, message: `group references missing element ${childId}` });
          continue;
        }
        if (child.groupId !== g.id) {
          issues.push({ path: gpath, message: `element ${childId} groupId mismatch` });
        }
        if (slide.groups.some((other) => other.id !== g.id && other.children.includes(childId))) {
          issues.push({ path: gpath, message: `element ${childId} in multiple groups (nesting disabled in M1)` });
        }
      }
      if (!(g.bounds.w > 0) || !(g.bounds.h > 0)) {
        issues.push({ path: gpath, message: 'degenerate group bounds' });
      }
    }
  }

  return { valid: issues.length === 0, issues };
}
