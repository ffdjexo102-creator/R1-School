import {
  VisualCriticPatchSchema,
  type DeckDocument,
  type DesignTokens,
  type IModelRouter,
  type ResolvedAsset,
} from '@r1/contracts';
import {
  applyVisualCriticPatch,
  MAX_FLAGGED_SLIDES,
  type DeckValidationReport,
  type IUnifiedValidator,
  type ValidatorAssetMap,
} from '@r1/validator';

export interface VisualCriticReport {
  executed: boolean;
  degraded: boolean;
  degradedReason?: string;
  modelUsed?: string;
  flaggedSlides: string[];
  stage1OperationsApplied: number;
  stage2InspectionsCount: number;
  stage2OperationsApplied: number;
  rolledBackPatches: number;
}

function toValidatorAssets(assets: ResolvedAsset[]): ValidatorAssetMap {
  const out: ValidatorAssetMap = {};
  for (const a of assets) {
    out[a.assetId] = { bytes: a.bytes, mimeType: a.mimeType };
  }
  return out;
}

/**
 * Call 3 — 2-Stage Contact Sheet Visual Critic (Spec §4.1 & §4.4):
 * - Stage 1: Sends composite Contact Sheet PNG to a `vision`-capable model -> strict JSON Patch -> mandatory DOM re-verification (atomic rollback if regressive).
 * - Stage 2: High-res single-slide inspection strictly capped at `MAX_FLAGGED_SLIDES = 2`.
 * - Graceful degradation if vision model is offline/unavailable.
 */
export async function runContactSheetCritic(params: {
  router: IModelRouter;
  validator: IUnifiedValidator;
  deck: DeckDocument;
  tokens: DesignTokens;
  assets: ResolvedAsset[];
  baselineReport: DeckValidationReport;
  enableStage2?: boolean;
}): Promise<{
  deck: DeckDocument;
  validationReport: DeckValidationReport;
  criticReport: VisualCriticReport;
}> {
  const { router, validator, tokens, assets } = params;
  const assetMap = toValidatorAssets(assets);
  let currentDeck = params.deck;
  let currentReport = params.baselineReport;

  const criticReport: VisualCriticReport = {
    executed: false,
    degraded: false,
    flaggedSlides: [],
    stage1OperationsApplied: 0,
    stage2InspectionsCount: 0,
    stage2OperationsApplied: 0,
    rolledBackPatches: 0,
  };

  let contactSheetPng: Uint8Array;
  try {
    contactSheetPng = await validator.renderContactSheet(currentDeck, tokens, assetMap);
  } catch (err) {
    criticReport.degraded = true;
    criticReport.degradedReason = `Contact sheet rendering failed: ${err instanceof Error ? err.message : String(err)}`;
    return { deck: currentDeck, validationReport: currentReport, criticReport };
  }

  let stage1Patch;
  try {
    const stage1Prompt = [
      'ROLE: R1 Presentation Engine v3.2.1 — Stage 1 Contact Sheet Visual Critic (Call 3 of 3).',
      'Inspect the attached contact sheet PNG for composition, visual hierarchy, spacing, typography, and RTL/LTR balance.',
      `Return strict VisualCriticPatchSchema JSON with at most ${MAX_FLAGGED_SLIDES} flaggedSlides and safe JSON Patch operations.`,
      'Allowed paths: /slides/{i}/(dir|background|speakerNotes) or /slides/{i}/elements/{j}/(gridArea|props|morphId)...',
      `DECK_SUMMARY: ${JSON.stringify(currentDeck.slides.map((s, i) => ({ index: i, id: s.id, dir: s.dir, elementCount: s.elements.length })))}`,
    ].join('\n');

    const res = await router.execute({
      capability: 'vision',
      prompt: stage1Prompt,
      images: [contactSheetPng],
      schema: VisualCriticPatchSchema,
      callCategory: 'primary',
    });
    criticReport.executed = true;
    criticReport.modelUsed = res.modelUsed;
    stage1Patch = res.data;
  } catch (err) {
    criticReport.degraded = true;
    criticReport.degradedReason = err instanceof Error ? err.message : String(err);
    return { deck: currentDeck, validationReport: currentReport, criticReport };
  }

  criticReport.flaggedSlides = stage1Patch.flaggedSlides.slice(0, MAX_FLAGGED_SLIDES);

  // Apply Stage 1 patch + MANDATORY DOM re-verification (rollback if regressive!)
  if (stage1Patch.operations.length > 0) {
    try {
      const patched = applyVisualCriticPatch(currentDeck, stage1Patch);
      const recheck = await validator.validateDeck(patched.deck, tokens, assetMap);
      if (recheck.errorCount <= currentReport.errorCount) {
        currentDeck = patched.deck;
        currentReport = recheck;
        criticReport.stage1OperationsApplied = patched.appliedOperations;
      } else {
        criticReport.rolledBackPatches += 1;
      }
    } catch {
      criticReport.rolledBackPatches += 1;
    }
  }

  // Stage 2: High-res individual flagged slide inspection (Hard Cap <= 2 slides)
  if (params.enableStage2 && criticReport.flaggedSlides.length > 0) {
    const cappedIds = criticReport.flaggedSlides.slice(0, MAX_FLAGGED_SLIDES);
    const screenshots = await validator.renderSlideScreenshots(currentDeck, tokens, cappedIds, assetMap);

    for (const shot of screenshots) {
      criticReport.stage2InspectionsCount += 1;
      try {
        const s2Prompt = [
          `ROLE: R1 Presentation Engine v3.2.1 — Stage 2 High-Res Slide Critic (${shot.slideId}).`,
          'Return a refined strict VisualCriticPatchSchema JSON targeting only minor composition/hierarchy refinements for this slide.',
          `SLIDE_ID: ${shot.slideId}`,
        ].join('\n');

        const s2Res = await router.execute({
          capability: 'vision',
          prompt: s2Prompt,
          images: [shot.png],
          schema: VisualCriticPatchSchema,
          callCategory: 'conditional_repair',
        });

        if (s2Res.data.operations.length > 0) {
          const patched = applyVisualCriticPatch(currentDeck, s2Res.data);
          const recheck = await validator.validateDeck(patched.deck, tokens, assetMap);
          if (recheck.errorCount <= currentReport.errorCount) {
            currentDeck = patched.deck;
            currentReport = recheck;
            criticReport.stage2OperationsApplied += patched.appliedOperations;
          } else {
            criticReport.rolledBackPatches += 1;
          }
        }
      } catch {
        criticReport.rolledBackPatches += 1;
      }
    }
  }

  return {
    deck: currentDeck,
    validationReport: currentReport,
    criticReport,
  };
}
