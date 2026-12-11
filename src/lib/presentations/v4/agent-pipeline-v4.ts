// ─── R1 Presentation Studio 4.0: Agent R Pipeline Integration ────────────────
// Unifies existing Agent R (`runPipeline`) with Studio 4.0 without replacing
// the v3 orchestrator or persistence path:
//   1. Build Studio 4.0 prompt context (theme, typography, layout, motion, contrast)
//   2. Run existing Agent R transaction (`runPipeline`) -> validated v3 doc
//   3. Resolve & compile ThemeSpecV4 into CompiledThemeSystem (single source)
//   4. Adapt v3 -> PresentationIRv4 losslessly
//   5. Plan / validate / recover AI motion, fragments, and 6 transitions
//   6. Validate complete IR v4 + compile unified PresentationTimeline once
//   7. Surface explicit legacy-projection warnings without silent downgrades

import type { PresentationBlueprint } from '../agent/architect';
import type { AgentOp } from '../agent/ops-schema';
import {
  runPipeline,
  type PipelineOptions,
  type PipelineSuccess,
} from '../agent/pipeline';
import type { Presentation } from '../schema';
import {
  resolveAndCompileAgentTheme,
  renderStudio4PromptContext,
  type ResolveAgentThemeInput,
  type Studio4AgentContext,
} from './agent-theme-bridge';
import {
  planAndApplyStudio4Motion,
  type PresentationPacing,
} from './ai-motion-planner';
import {
  AI_EMPHASIS_PRESETS,
  AI_ENTRANCE_PRESETS,
  AI_EXIT_PRESETS,
  type AiMotionPlan,
  type AiValidationIssue,
} from './ai-output-validator';
import {
  validatePresentationIRv4,
  type PresentationIRv4,
} from './ir';
import type { CompiledThemeSystem, StageConfigV4 } from './theme-stage';
import { THEME_SPEC_V4_VERSION } from './theme-stage';
import {
  compilePresentationTimeline,
  type PresentationTimeline,
} from './timeline-engine';
import { PROFESSIONAL_TRANSITION_IDS } from './transition-registry';
import { adaptV3ToV4, projectV4ToV3Compat } from './v3-adapter';

// ─── Prompt Augmentation ──────────────────────────────────────────────────────

export interface Studio4PromptAugmentation {
  readonly context: Studio4AgentContext;
  readonly promptSection: string;
  readonly motionSchemaHint: string;
}

export function buildStudio4AgentPromptAugmentation(
  input: ResolveAgentThemeInput & { compact?: boolean },
): Studio4PromptAugmentation {
  const context = resolveAndCompileAgentTheme(input);
  const promptSection = renderStudio4PromptContext(context, {
    compact: input.compact,
  });
  const motionSchemaHint = [
    `STUDIO 4.0 STRUCTURED MOTION VOCABULARY:`,
    `- Allowed transitions on set_slide_transition.transition: fade | dissolve | slide | reveal | wipe | zoom | morph | push | split | none (fallback: ${context.compiledTheme.motion.transitions.fallbackTransitionKind})`,
    `- Canonical JSON op names ONLY (NEVER invent op names like add_fragment, set_motion, or update_slide): create_slide, rename_slide, set_slide_background, set_slide_transition, set_slide_source, add_element, set_animation, apply_theme, update_theme, update_title, set_deck_story.`,
    `- Entrances for set_animation or CSS keyframes: ${AI_ENTRANCE_PRESETS.join(' | ')}; emphasis: ${AI_EMPHASIS_PRESETS.join(' | ')}; exits: ${AI_EXIT_PRESETS.join(' | ')}`,
    `- HyperFrames scene choreography INSIDE set_slide_source HTML/CSS (profile=${context.motionConstraints.profile}, defaultStagger=${context.motionConstraints.staggerMs}ms, reducedMotion=${context.motionConstraints.reducedMotion}):`,
    `  * Use finite CSS animations (.r1-choreo-kicker, .r1-choreo-title, .r1-choreo-sub, .r1-choreo-panel, .r1-choreo-stagger-1..6, .r1-hf-clip-circle, .r1-hf-clip-diag, .r1-hf-chevron, .r1-hf-bar-rise, .r1-hf-ring-draw, .r1-anim-svg-group, .r1-anim-rule).`,
    `  * Author progressive reveals cleanly with data-fragment="1" / data-fragment="2" / data-fragment="3" HTML attributes on cards, steps, or bullets (do NOT invent add_fragment ops).`,
  ].join('\n');

  return {
    context,
    promptSection,
    motionSchemaHint,
  };
}

// ─── Post-Pipeline Enrichment & Timeline Compilation ─────────────────────────

export interface EnrichPipelineToStudio4Input {
  v3Doc: Presentation;
  intent?: string;
  requestedThemeName?: string;
  blueprint?: PresentationBlueprint;
  stage?: StageConfigV4;
  aiMotionPlan?: unknown;
  rtl?: boolean;
  reducedMotion?: boolean;
  pacing?: PresentationPacing;
  allowMotionRecovery?: boolean;
}

export interface Studio4Summary {
  readonly schemaVersion: 4;
  readonly themeId: string;
  readonly themeName: string;
  readonly themeResolutionSource: Studio4AgentContext['resolutionSource'];
  readonly motionProfile: string;
  readonly wcagPassed: boolean;
  readonly slideCount: number;
  readonly totalDurationMs: number;
  readonly trackCount: number;
  readonly fragmentCount: number;
  readonly transitions: readonly string[];
  readonly validationPassed: boolean;
  readonly recoveryApplied: boolean;
  readonly appliedRepairs: readonly string[];
  readonly rejectedUnsafePayload: boolean;
  readonly legacyExportWarnings: readonly string[];
}

export type Studio4EnrichmentResult =
  | {
      readonly ok: true;
      readonly v3Document: Presentation;
      readonly presentationV4: PresentationIRv4;
      readonly compiledTheme: CompiledThemeSystem;
      readonly agentThemeContext: Studio4AgentContext;
      readonly appliedMotionPlan: AiMotionPlan;
      readonly timeline: PresentationTimeline;
      readonly recoveryApplied: boolean;
      readonly appliedRepairs: readonly string[];
      readonly rejectedUnsafePayload: boolean;
      readonly legacyExportWarnings: readonly string[];
      readonly summary: Studio4Summary;
    }
  | {
      readonly ok: false;
      readonly v3Document: Presentation;
      readonly issues: readonly AiValidationIssue[];
      readonly validationFeedback: string;
    };

export function enrichPipelineResultToStudio4(
  input: EnrichPipelineToStudio4Input,
): Studio4EnrichmentResult {
  const themeCtx = resolveAndCompileAgentTheme({
    requestedThemeName: input.requestedThemeName,
    doc: input.v3Doc,
    blueprint: input.blueprint,
    stage: input.stage,
  });

  const adapted = adaptV3ToV4(input.v3Doc, { sourceVersion: 3 });

  // Bind compiled ThemeSpecV4 coherently onto PresentationIRv4 while preserving legacyTheme
  const withCompiledTheme: PresentationIRv4 = {
    ...adapted.doc,
    stage: themeCtx.compiledTheme.spec && input.stage ? input.stage : adapted.doc.stage,
    theme: {
      themeId: themeCtx.compiledTheme.metadata.id,
      specVersion: THEME_SPEC_V4_VERSION,
      inlineSpec: themeCtx.compiledTheme.spec,
      legacyTheme: adapted.doc.theme.legacyTheme,
    },
  };

  const motionApplied = planAndApplyStudio4Motion({
    doc: withCompiledTheme,
    theme: themeCtx.compiledTheme,
    blueprint: input.blueprint,
    intent: input.intent,
    aiPlan: input.aiMotionPlan,
    rtl: input.rtl,
    reducedMotion: input.reducedMotion,
    pacing: input.pacing,
    allowRecovery: input.allowMotionRecovery,
  });

  if (!motionApplied.ok) {
    return {
      ok: false,
      v3Document: input.v3Doc,
      issues: motionApplied.issues,
      validationFeedback: motionApplied.validationFeedback,
    };
  }

  const finalCheck = validatePresentationIRv4(motionApplied.doc);
  if (!finalCheck.valid) {
    const issues: AiValidationIssue[] = finalCheck.issues.map((i) => ({
      code: 'schema_invalid',
      severity: 'error',
      path: i.path,
      message: i.message,
    }));
    return {
      ok: false,
      v3Document: input.v3Doc,
      issues,
      validationFeedback: issues.map((i) => `${i.path}: ${i.message}`).join('\n'),
    };
  }

  // Single timeline compilation covering slides, scenes, tracks, fragments & transitions
  const timeline = compilePresentationTimeline(
    motionApplied.doc,
    themeCtx.compiledTheme,
    {
      rtl: input.rtl,
      reducedMotion: input.reducedMotion,
    },
  );

  // Explicit legacy downgrade notice — never silently drop v4 features without reporting
  const legacyProjection = projectV4ToV3Compat(motionApplied.doc);
  const trackCount = timeline.slides.reduce((n, s) => n + s.tracks.length, 0);
  const fragmentCount = timeline.slides.reduce((n, s) => n + s.fragments.steps.length, 0);

  const summary: Studio4Summary = {
    schemaVersion: 4,
    themeId: themeCtx.identity.themeId,
    themeName: themeCtx.identity.themeName,
    themeResolutionSource: themeCtx.resolutionSource,
    motionProfile: themeCtx.motionConstraints.profile,
    wcagPassed: themeCtx.accessibilityRestrictions.passed,
    slideCount: timeline.slides.length,
    totalDurationMs: timeline.totalDurationMs,
    trackCount,
    fragmentCount,
    transitions: timeline.slides.map((s) => s.transition.id),
    validationPassed: true,
    recoveryApplied: motionApplied.recoveryApplied,
    appliedRepairs: motionApplied.appliedRepairs,
    rejectedUnsafePayload: motionApplied.rejectedUnsafePayload,
    legacyExportWarnings: legacyProjection.warnings,
  };

  return {
    ok: true,
    v3Document: input.v3Doc,
    presentationV4: motionApplied.doc,
    compiledTheme: themeCtx.compiledTheme,
    agentThemeContext: themeCtx,
    appliedMotionPlan: motionApplied.appliedPlan,
    timeline,
    recoveryApplied: motionApplied.recoveryApplied,
    appliedRepairs: motionApplied.appliedRepairs,
    rejectedUnsafePayload: motionApplied.rejectedUnsafePayload,
    legacyExportWarnings: legacyProjection.warnings,
    summary,
  };
}

// ─── Full Orchestrated Pipeline Wrapper ───────────────────────────────────────

export type Studio4PipelineRunResult =
  | {
      readonly ok: true;
      readonly v3Result: PipelineSuccess;
      readonly studio4: Extract<Studio4EnrichmentResult, { ok: true }>;
    }
  | {
      readonly ok: false;
      readonly stage: 'v3-pipeline' | 'studio4-motion';
      readonly errors: ReadonlyArray<{ index: number; op: string; message: string }>;
      readonly validationFeedback?: string;
    };

export function runStudio4AgentPipeline(args: {
  doc: Presentation;
  ops: AgentOp[];
  defaultSlideId: string;
  modelDestructive?: boolean;
  pipelineOptions?: PipelineOptions;
  intent?: string;
  requestedThemeName?: string;
  blueprint?: PresentationBlueprint;
  aiMotionPlan?: unknown;
  rtl?: boolean;
  reducedMotion?: boolean;
  pacing?: PresentationPacing;
  allowMotionRecovery?: boolean;
  stage?: StageConfigV4;
}): Studio4PipelineRunResult {
  const v3Result = runPipeline(
    args.doc,
    args.ops,
    args.defaultSlideId,
    args.modelDestructive ?? false,
    args.pipelineOptions,
  );

  if (!v3Result.ok) {
    return {
      ok: false,
      stage: 'v3-pipeline',
      errors: v3Result.errors,
    };
  }

  const enriched = enrichPipelineResultToStudio4({
    v3Doc: v3Result.document,
    intent: args.intent,
    requestedThemeName: args.requestedThemeName,
    blueprint: args.blueprint,
    stage: args.stage,
    aiMotionPlan: args.aiMotionPlan,
    rtl: args.rtl,
    reducedMotion: args.reducedMotion,
    pacing: args.pacing,
    allowMotionRecovery: args.allowMotionRecovery,
  });

  if (!enriched.ok) {
    return {
      ok: false,
      stage: 'studio4-motion',
      errors: enriched.issues.map((iss, idx) => ({
        index: idx,
        op: 'studio4_motion',
        message: `[${iss.code}] ${iss.path}: ${iss.message}`,
      })),
      validationFeedback: enriched.validationFeedback,
    };
  }

  return {
    ok: true,
    v3Result,
    studio4: enriched,
  };
}

export function summarizeStudio4ForRouteResponse(
  enrichment: Extract<Studio4EnrichmentResult, { ok: true }>,
  includeFullIr = false,
): Studio4Summary & { presentationV4?: PresentationIRv4 } {
  return {
    ...enrichment.summary,
    ...(includeFullIr ? { presentationV4: enrichment.presentationV4 } : {}),
  };
}
