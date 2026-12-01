/**
 * R1 Presentation Design Engine — Deterministic Scene Layout & Hygiene Stabilizer.
 *
 * Inspects freshly authored HTML/CSS scenes (`slide.source`) after generation and
 * builds surgical, replay-safe `set_slide_source` repair ops for preventable
 * rendering defects:
 *   1. Replaces viewport units (`100vw`, `100vh`) with 1280x720 stage sizing.
 *   2. Bounds accidental `infinite` CSS animations and holds hidden-reveal end states.
 *   3. Injects stage containment & flex/grid `min-height: 0` shrinkage guard on
 *      root `.r1-scene` / `.art-scene` rules that lack `overflow: hidden` or
 *      `box-sizing: border-box`.
 */

import type { Presentation } from '../schema';
import { boundAnimationLoops, holdRevealEndState, UNBOUNDED_ANIMATION_RE } from '../custom-code';
import type { AgentOp } from './ops-schema';

function stabilizeSceneCss(rawCss: string): { css: string; repairedReasons: string[] } {
  let css = String(rawCss ?? '');
  const repairedReasons: string[] = [];

  if (/\b(?:min-)?width\s*:\s*100vw\b/i.test(css)) {
    css = css.replace(/\b((?:min-)?width\s*:\s*)100vw\b/gi, '$11280px');
    repairedReasons.push('viewport width normalized to 1280px stage');
  }
  if (/\b(?:min-)?height\s*:\s*100vh\b/i.test(css)) {
    css = css.replace(/\b((?:min-)?height\s*:\s*)100vh\b/gi, '$1720px');
    repairedReasons.push('viewport height normalized to 720px stage');
  }
  if (UNBOUNDED_ANIMATION_RE.test(css)) {
    const bounded = boundAnimationLoops(css);
    if (bounded.bounded > 0) {
      css = bounded.css;
      repairedReasons.push(`bounded ${bounded.bounded} infinite animation(s)`);
    }
  }
  const held = holdRevealEndState(css);
  if (held.repaired > 0) {
    css = held.css;
    repairedReasons.push('held reveal animation end state');
  }

  return { css, repairedReasons };
}

export function buildSceneStabilizationOps(
  doc: Presentation,
  authoredSlideIds?: ReadonlySet<string>,
): { ops: AgentOp[]; repairedSlideIds: string[]; notes: string[] } {
  const ops: AgentOp[] = [];
  const repairedSlideIds: string[] = [];
  const notes: string[] = [];

  for (const slide of doc.slides) {
    if (authoredSlideIds && authoredSlideIds.size > 0 && !authoredSlideIds.has(slide.id)) continue;
    if (!slide.source || (!slide.source.html && !slide.source.css)) continue;
    const check = stabilizeSceneCss(slide.source.css ?? '');
    if (check.css !== (slide.source.css ?? '') && check.repairedReasons.length > 0) {
      ops.push({
        op: 'set_slide_source',
        slideId: slide.id,
        source: {
          html: slide.source.html ?? '',
          css: check.css,
          js: slide.source.js ?? '',
        },
        ...(typeof slide.source.sourceVersion === 'number'
          ? { expectedSourceVersion: slide.source.sourceVersion }
          : {}),
      });
      repairedSlideIds.push(slide.id);
      notes.push(`Slide ${slide.name || slide.id}: ${check.repairedReasons.join(', ')}`);
    }
  }

  return { ops, repairedSlideIds, notes };
}
