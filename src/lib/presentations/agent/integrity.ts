// ─── R1 Presentation Agent: Continuous Integrity & Completion Verification ─────
//
// Prevents silent generation defects by checking EVERY slide (not only trailing
// slides, and checking BOTH native elements and `slide.source` HTML/CSS scenes):
//   - Empty or hidden-root blank slides at any position
//   - Missing slides relative to expected deck count
//   - Broken/unbalanced HTML markup or unclosed CSS blocks
//   - Overflowing fixed dimensions (>1280x720) or text volume overflow
//   - Out-of-canvas positioning or overlapping native elements
//   - Low contrast and banned boilerplate/placeholder copy
//   - Document schema & validation integrity
//
// Also synthesizes blueprint-grounded repair operations for stubborn empty or
// missing slides, and gates final completion so incomplete/broken decks fail
// explicitly instead of reporting success.

import { auditSlideSourceContrast } from '../contrast-guard';
import { hiddenRootDeclaration, sanitizeSlideSource, slideSourceScope } from '../custom-code';
import { SLIDE_HEIGHT, SLIDE_WIDTH, textToPlain, type Presentation, type Slide } from '../schema';
import { findTheme } from '../themes';
import { validatePresentation } from '../validator';
import { buildBlueprintSlideOperations, deriveSubjectPhrase, type BlueprintSlideInput } from './archetypes';
import { checkDeckVariety, sceneLayoutSignature } from './creative-direction';
import { inspectDesign } from './design';
import type { AgentOp } from './ops-schema';
import { inspectPresentation, sceneHasContent } from './quality';
import type { PresentationBlueprint } from './architect';
import { blueprintSlidesAsInputs } from './architect';

export type GenerationPhase =
  | 'intent_analyzed'
  | 'planned'
  | 'generating'
  | 'validating'
  | 'repairing'
  | 'verified'
  | 'failed';

export type IntegritySeverity = 'blocking' | 'warning';

export interface IntegrityIssue {
  code:
    | 'invalid-document'
    | 'missing-slides'
    | 'empty-slide'
    | 'blank-root'
    | 'thin-scene'
    | 'broken-source'
    | 'source-oversized'
    | 'source-off-canvas'
    | 'source-text-overflow'
    | 'element-overflow'
    | 'element-off-canvas'
    | 'element-overlap'
    | 'low-contrast'
    | 'placeholder-copy'
    | 'layout-repetition';
  severity: IntegritySeverity;
  slideId?: string;
  slideIndex?: number;
  message: string;
  repairHint: string;
}

export interface SlideIntegrityResult {
  slideId: string;
  slideIndex: number;
  ok: boolean;
  isEmpty: boolean;
  layoutSignature: string;
  textChars: number;
  issues: IntegrityIssue[];
}

export interface DeckIntegrityReport {
  phase: GenerationPhase;
  complete: boolean;
  score: number;
  expectedSlides: number;
  actualSlides: number;
  emptySlideIds: string[];
  missingSlideNumbers: number[];
  blockingIssues: IntegrityIssue[];
  warnings: IntegrityIssue[];
  slides: SlideIntegrityResult[];
  repairedSlides: string[];
}

const BANNED_PLACEHOLDER_RE =
  /\b(lorem ipsum|title goes here|headline goes here|subtitle text|your (?:text|title|headline) here|primary baseline|target threshold|legacy baseline|point solutions|core transformation pathway|feedback stabilization & control|observable system-level output|interfacing distinct modules|distinct mechanisms interact across coupled boundaries|signal propagation links core components)\b/i;

function hasVisualStructure(html: string): boolean {
  const lower = String(html ?? '').toLowerCase();
  if (/<(svg|img|table|blockquote)\b/.test(lower)) return true;
  const containerMatches = lower.match(/\bclass\s*=\s*["'][^"']*(?:card|panel|pill|node|chevron|row|col|stat|badge|circle-photo|diag-mask|band-header|kpi-banner|mosaic-tile|timeline-step|process-node)[^"']*["']/g);
  return (containerMatches?.length ?? 0) >= 2;
}

function visibleSceneText(html: string): string {
  return String(html ?? '')
    .replace(/<[^>]*>/g, ' ')
    .replace(/&nbsp;|&#160;/gi, ' ')
    .replace(/\s+/g, ' ')
    .trim();
}

function slideTextCharCount(slide: Slide): number {
  const elChars = slide.elements
    .filter((e) => !e.hidden && e.text)
    .reduce((n, e) => n + textToPlain(e.text!).trim().length, 0);
  const srcChars = slide.source?.html ? visibleSceneText(slide.source.html).length : 0;
  return elChars + srcChars;
}

/** Detect CSS declarations that force containers larger than the 1280x720 stage. */
function detectSourceOversize(css: string): string | null {
  if (/\b(width|min-width)\s*:\s*100vw\b/i.test(css)) return 'uses 100vw instead of canvas-relative sizing';
  if (/\b(height|min-height)\s*:\s*100vh\b/i.test(css)) return 'uses 100vh instead of 1280x720 canvas height';

  for (const m of css.matchAll(/\b(?:min-)?width\s*:\s*(\d+(?:\.\d+)?)px/gi)) {
    const px = Number(m[1]);
    if (Number.isFinite(px) && px > SLIDE_WIDTH + 8) {
      return `fixed CSS width ${Math.round(px)}px exceeds ${SLIDE_WIDTH}px slide canvas`;
    }
  }
  for (const m of css.matchAll(/\b(?:min-)?height\s*:\s*(\d+(?:\.\d+)?)px/gi)) {
    const px = Number(m[1]);
    if (Number.isFinite(px) && px > SLIDE_HEIGHT + 8) {
      return `fixed CSS height ${Math.round(px)}px exceeds ${SLIDE_HEIGHT}px slide canvas`;
    }
  }
  return null;
}

/** Detect explicit negative or beyond-edge coordinates on CSS-positioned regions. */
function detectSourceOffCanvas(css: string): string | null {
  for (const m of css.matchAll(/\bleft\s*:\s*(-?\d+(?:\.\d+)?)px/gi)) {
    const px = Number(m[1]);
    if (Number.isFinite(px) && (px < -48 || px > SLIDE_WIDTH - 24)) {
      return `positioned CSS rule places block at left:${Math.round(px)}px outside 1280x720 stage`;
    }
  }
  for (const m of css.matchAll(/\btop\s*:\s*(-?\d+(?:\.\d+)?)px/gi)) {
    const px = Number(m[1]);
    if (Number.isFinite(px) && (px < -48 || px > SLIDE_HEIGHT - 24)) {
      return `positioned CSS rule places block at top:${Math.round(px)}px outside 1280x720 stage`;
    }
  }
  return null;
}

/**
 * Inspect a single slide across both `slide.source` and native `elements[]`.
 */
export function inspectSlideIntegrity(
  slide: Slide,
  slideIndex: number,
  doc: Presentation,
  options: { requireFilled?: boolean } = {},
): SlideIntegrityResult {
  const issues: IntegrityIssue[] = [];
  const visible = (slide.elements ?? []).filter((e) => !e.hidden);
  const hasScene = sceneHasContent(slide);
  const isHidden = Boolean(slide.hidden);
  const isEmpty = !isHidden && visible.length === 0 && !hasScene;
  const textChars = slideTextCharCount(slide);
  const layoutSignature = slide.source ? sceneLayoutSignature(slide.source.html, slide.source.css) : 'native';

  if (isEmpty && options.requireFilled) {
    issues.push({
      code: 'empty-slide',
      severity: 'blocking',
      slideId: slide.id,
      slideIndex,
      message: `Slide ${slideIndex + 1} (${slide.name || slide.id}) has no content`,
      repairHint: `Populate Slide ${slideIndex + 1} via set_slide_source or elements matching its blueprint`,
    });
  }

  if (slide.source && (slide.source.html || slide.source.css)) {
    const hiddenRoot = hiddenRootDeclaration(slide.source.css ?? '');
    if (hiddenRoot) {
      issues.push({
        code: 'blank-root',
        severity: 'blocking',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} hides its root (${hiddenRoot}) and would paint blank`,
        repairHint: 'Remove opacity:0/visibility:hidden/display:none from the root rule or add forwards fill-mode on reveal animation',
      });
    }

    const cleanCheck = sanitizeSlideSource(slide.source, slideSourceScope(slide.id));
    const staticCheck = inspectDesign(slide.source);
    if (!cleanCheck.ok || !staticCheck.ok) {
      const msg = !cleanCheck.ok ? cleanCheck.errors[0] : staticCheck.problems[0];
      issues.push({
        code: 'broken-source',
        severity: 'blocking',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} source markup/CSS defect: ${msg}`,
        repairHint: `Fix balanced HTML tags, CSS braces, and remove disallowed URLs on slide ${slide.id}`,
      });
    }

    const oversize = detectSourceOversize(slide.source.css ?? '');
    if (oversize) {
      issues.push({
        code: 'source-oversized',
        severity: 'blocking',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1}: ${oversize}`,
        repairHint: `Constrain container sizes inside 1280x720 using flex/grid without exceeding canvas dimensions`,
      });
    }

    const offCanvas = detectSourceOffCanvas(slide.source.css ?? '');
    if (offCanvas) {
      issues.push({
        code: 'source-off-canvas',
        severity: 'blocking',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1}: ${offCanvas}`,
        repairHint: 'Adjust absolute positions to fit safely inside 0..1280 x 0..720',
      });
    }

    const srcChars = visibleSceneText(slide.source.html ?? '').length;
    const isSparseLayout =
      !hasVisualStructure(slide.source.html ?? '') &&
      srcChars < 95 &&
      !/data-layout=["'](?:hero|divider|quote|cinematic-asymmetric-hero|editorial-poster-cover|chapter-monument-divider|typographic-manifesto-band)["']/i.test(
        slide.source.html ?? '',
      );
    if (options.requireFilled && isSparseLayout) {
      issues.push({
        code: 'thin-scene',
        severity: 'warning',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} is visually sparse (${srcChars} chars and no visual components or cards)`,
        repairHint: `Enrich Slide ${slideIndex + 1} using a full R1 UI Kit structure (cards, chevrons, chart, diagram SVG, or uploaded image)`,
      });
    } else if (srcChars > 1400) {
      issues.push({
        code: 'source-text-overflow',
        severity: 'blocking',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} has ${srcChars} characters of text and will overflow 1280x720`,
        repairHint: 'Trim prose to crisp headlines + <=12-word bullet fragments under 65 words total',
      });
    } else if (srcChars > 900) {
      issues.push({
        code: 'source-text-overflow',
        severity: 'warning',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} is dense (${srcChars} chars) and risks crowding`,
        repairHint: 'Condense verbose text into scannable fragments',
      });
    }

    if (BANNED_PLACEHOLDER_RE.test(visibleSceneText(slide.source.html ?? ''))) {
      issues.push({
        code: 'placeholder-copy',
        severity: options.requireFilled ? 'blocking' : 'warning',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1} contains generic boilerplate or template wording`,
        repairHint: 'Replace generic template phrases with real subject-specific facts',
      });
    }

    const effectiveTokens = {
      ...(findTheme(doc.theme?.name)?.tokens ?? {}),
      ...(doc.theme?.tokens ?? {}),
    };
    const contrastFindings = auditSlideSourceContrast(slide.source, {
      themeTokens: effectiveTokens,
      slideBackgroundFill: slide.background?.fill,
    });
    for (const c of contrastFindings.slice(0, 1)) {
      issues.push({
        code: 'low-contrast',
        severity: 'warning',
        slideId: slide.id,
        slideIndex,
        message: `Slide ${slideIndex + 1}: ${c}`,
        repairHint: 'Increase foreground/background contrast using theme ink variables',
      });
    }
  }

  return {
    slideId: slide.id,
    slideIndex,
    ok: !issues.some((i) => i.severity === 'blocking'),
    isEmpty,
    layoutSignature,
    textChars,
    issues,
  };
}

/**
 * Inspect the entire deck for completion, structural validity, empty slides
 * (start, middle, or tail), layout repetition, overflow, and element collisions.
 */
export function inspectDeckIntegrity(
  doc: Presentation,
  options: {
    expectedSlides?: number;
    isDeckGeneration?: boolean;
    authoredSlideIds?: ReadonlySet<string>;
    repairedSlides?: string[];
  } = {},
): DeckIntegrityReport {
  const expectedSlides = Math.max(0, options.expectedSlides ?? 0);
  const isDeckGeneration = Boolean(options.isDeckGeneration);
  const slides: SlideIntegrityResult[] = [];
  const blockingIssues: IntegrityIssue[] = [];
  const warnings: IntegrityIssue[] = [];
  const emptySlideIds: string[] = [];

  const docCheck = validatePresentation(doc);
  if (!docCheck.valid) {
    blockingIssues.push({
      code: 'invalid-document',
      severity: 'blocking',
      message: `Document validation failed: ${docCheck.issues[0]?.message ?? 'invalid schema'}`,
      repairHint: 'Repair invalid slide/element state before committing',
    });
  }

  doc.slides.forEach((slide, idx) => {
    const shouldBeFilled =
      isDeckGeneration ||
      Boolean(options.authoredSlideIds?.has(slide.id));
    const res = inspectSlideIntegrity(slide, idx, doc, { requireFilled: shouldBeFilled });
    slides.push(res);
    if (res.isEmpty) emptySlideIds.push(slide.id);
    for (const issue of res.issues) {
      if (issue.severity === 'blocking') blockingIssues.push(issue);
      else warnings.push(issue);
    }
  });

  // Fold native element geometry/overflow/overlap findings into slide integrity
  const elementInspection = inspectPresentation(doc);
  for (const w of elementInspection.weaknesses) {
    const idx = doc.slides.findIndex((s) => s.id === w.slideId);
    if (w.kind === 'overflow' || w.kind === 'off-canvas' || w.kind === 'broken-code') {
      if (!blockingIssues.some((b) => b.slideId === w.slideId && b.message === w.message)) {
        blockingIssues.push({
          code: w.kind === 'off-canvas' ? 'element-off-canvas' : w.kind === 'overflow' ? 'element-overflow' : 'broken-source',
          severity: 'blocking',
          slideId: w.slideId,
          ...(idx >= 0 ? { slideIndex: idx } : {}),
          message: w.message,
          repairHint: 'Resize or reposition overflowing element within 1280x720',
        });
      }
    } else if (w.kind === 'overlap') {
      warnings.push({
        code: 'element-overlap',
        severity: 'warning',
        slideId: w.slideId,
        ...(idx >= 0 ? { slideIndex: idx } : {}),
        message: w.message,
        repairHint: 'Re-space overlapping elements so content remains legible',
      });
    }
  }

  const missingSlideNumbers: number[] = [];
  if (isDeckGeneration && expectedSlides > 0 && doc.slides.length < expectedSlides) {
    for (let n = doc.slides.length + 1; n <= expectedSlides; n += 1) {
      missingSlideNumbers.push(n);
    }
    blockingIssues.push({
      code: 'missing-slides',
      severity: 'blocking',
      message: `Generated ${doc.slides.length} of ${expectedSlides} required slides`,
      repairHint: `Create and populate missing slide(s): ${missingSlideNumbers.join(', ')}`,
    });
  }

  const layouts = doc.slides.map((s) => (s.source ? sceneLayoutSignature(s.source.html, s.source.css) : ''));
  for (const finding of checkDeckVariety(layouts)) {
    warnings.push({
      code: 'layout-repetition',
      severity: 'warning',
      slideId: doc.slides[finding.slideIndex]?.id,
      slideIndex: finding.slideIndex,
      message: finding.message,
      repairHint: 'Vary layout family on consecutive slides',
    });
  }

  const complete =
    blockingIssues.length === 0 &&
    missingSlideNumbers.length === 0 &&
    (!isDeckGeneration || emptySlideIds.length === 0);

  const penalty = blockingIssues.length * 22 + warnings.length * 4;
  const score = Math.max(0, Math.min(100, 100 - penalty));

  return {
    phase: complete ? 'verified' : 'failed',
    complete,
    score,
    expectedSlides,
    actualSlides: doc.slides.length,
    emptySlideIds,
    missingSlideNumbers,
    blockingIssues,
    warnings,
    slides,
    repairedSlides: options.repairedSlides ?? [],
  };
}

export const verifyCompletion = inspectDeckIntegrity;

/**
 * Synthesize deterministic, blueprint-grounded repair operations for any empty
 * slides (start, middle, or end) OR missing trailing slides below `expectedSlides`.
 * Guarantees complete decks grounded in real topic + uploaded assets rather
 * than shipping blank white slides or dropping slide count.
 */
export function buildDeterministicRepairOps(args: {
  doc: Presentation;
  integrity: DeckIntegrityReport;
  blueprint?: PresentationBlueprint;
  intent: string;
  allowedAssetIds?: ReadonlySet<string>;
}): { ops: AgentOp[]; repairedSlideIds: string[] } {
  const { doc, integrity, blueprint, intent, allowedAssetIds } = args;
  const ops: AgentOp[] = [];
  const repairedSlideIds: string[] = [];
  const bpSlides: BlueprintSlideInput[] = blueprint ? blueprintSlidesAsInputs(blueprint) : [];
  const totalSlides = Math.max(integrity.expectedSlides, doc.slides.length, bpSlides.length, 1);
  const subject = blueprint?.deckTitle || deriveSubjectPhrase(intent, doc.title);
  const isCustomArtDirection = Boolean(blueprint?.designSystem?.artDirectionName);
  const themeName = isCustomArtDirection ? undefined : (blueprint?.themeName || doc.theme?.name);

  // 1. Fill any existing slides that are empty or render blank (but never mask intentionally oversized/off-canvas slides)
  const blockedGeometrySlides = new Set<string>(
    integrity.blockingIssues
      .filter((i) => (i.code === 'source-oversized' || i.code === 'source-off-canvas') && Boolean(i.slideId))
      .map((i) => i.slideId!),
  );
  const repairTargets = new Set<string>(
    integrity.emptySlideIds.filter((id) => !blockedGeometrySlides.has(id)),
  );
  for (const issue of integrity.blockingIssues) {
    if (
      (issue.code === 'empty-slide' ||
        issue.code === 'blank-root' ||
        issue.code === 'broken-source' ||
        issue.code === 'placeholder-copy') &&
      issue.slideId &&
      !blockedGeometrySlides.has(issue.slideId)
    ) {
      repairTargets.add(issue.slideId);
    }
  }

  for (const slideId of repairTargets) {
    const idx = doc.slides.findIndex((s) => s.id === slideId);
    if (idx < 0) continue;
    const existingName = doc.slides[idx].name?.trim() ?? '';
    const hasSpecificSlideName = existingName.length >= 3 && !/^slide\s*\d+$/i.test(existingName);
    const bpBase = bpSlides[idx] ?? {
      slideNumber: idx + 1,
      title: existingName || `${subject} — Part ${idx + 1}`,
      role: idx === 0 ? 'cover' : idx === totalSlides - 1 ? 'conclusion' : 'editorial',
      layoutFamily: idx === 0 ? 'hero' : idx === totalSlides - 1 ? 'close' : 'editorial',
      keyMessage: `Focused overview of ${existingName || subject}.`,
      contentPoints: [`Key aspect for Slide ${idx + 1}`, `Structured around ${subject}`],
    };
    const bp = hasSpecificSlideName
      ? { ...bpBase, title: existingName }
      : bpBase;
    ops.push(
      ...buildBlueprintSlideOperations({
        blueprint: bp,
        totalSlides,
        subject,
        themeName,
        target: { mode: 'existing', slideId },
        allowedAssetIds,
      }),
    );
    repairedSlideIds.push(slideId);
  }

  // 2. Append any missing slides up to `expectedSlides`
  for (const slideNum of integrity.missingSlideNumbers) {
    const bp = bpSlides[slideNum - 1] ?? {
      slideNumber: slideNum,
      title: slideNum === totalSlides ? 'Key Takeaways & Next Steps' : `${subject} — Section ${slideNum}`,
      role: slideNum === totalSlides ? 'conclusion' : 'split-screen',
      layoutFamily: slideNum === totalSlides ? 'close' : 'split',
      keyMessage: `Focused overview covering section ${slideNum} of ${subject}.`,
      contentPoints: [`Core takeaway for Slide ${slideNum}`, `Aligned with ${subject}`],
    };
    const ref = `repair_s${slideNum}`;
    ops.push(
      ...buildBlueprintSlideOperations({
        blueprint: bp,
        totalSlides,
        subject,
        themeName,
        target: { mode: 'new', slideRef: ref },
        allowedAssetIds,
      }),
    );
    repairedSlideIds.push(ref);
  }

  return { ops, repairedSlideIds };
}
