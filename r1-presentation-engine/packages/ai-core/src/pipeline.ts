import type {
  CallAccountingRecord,
  DeckBlueprint,
  DeckDocument,
  DesignTokens,
  IAssetResolver,
  IModelRouter,
  ResolvedAsset,
} from '@r1/contracts';
import type { CallAccountingLedger } from '@r1/resilience';
import {
  runSafeAutoFit,
  type AutoFitFixRecord,
  type DeckValidationReport,
  type IUnifiedValidator,
  type ValidatorAssetMap,
} from '@r1/validator';
import { runArtDirector, type ArtDirectorInput } from './art-director';
import { runBatchSlideGenWithAssets } from './batch-slide-gen';
import { runConditionalRepair } from './conditional-repair';
import { runContactSheetCritic, type VisualCriticReport } from './contact-sheet-critic';

export interface GeneratePresentationOptions {
  request: ArtDirectorInput;
  router: IModelRouter;
  assetResolver: IAssetResolver;
  validator: IUnifiedValidator;
  accounting?: CallAccountingLedger;
  enableStage2Critic?: boolean;
  skipVisualCritic?: boolean;
}

export interface GeneratedPresentationResult {
  blueprint: DeckBlueprint;
  deck: DeckDocument;
  tokens: DesignTokens;
  assets: ResolvedAsset[];
  validationReport: DeckValidationReport;
  autoFitFixes: AutoFitFixRecord[];
  conditionalRepairTriggered: boolean;
  criticReport: VisualCriticReport;
  accounting?: CallAccountingRecord;
}

function toValidatorAssets(assets: ResolvedAsset[]): ValidatorAssetMap {
  const out: ValidatorAssetMap = {};
  for (const a of assets) {
    out[a.assetId] = { bytes: a.bytes, mimeType: a.mimeType };
  }
  return out;
}

/**
 * End-to-End Free-Tier Optimized 3-Call Pipeline (Spec §4.1 & §5):
 *   Call 1: Art Director -> DeckBlueprint
 *   Call 2: Batch Slide Gen (8–12 slides) || Portable Asset Pipeline
 *   Pass:   Unified DOM & Typography Pass -> Safe Auto-Fit -> (Conditional Repair ONLY if needed)
 *   Call 3: 2-Stage Contact Sheet Visual Critic (Hard Cap <= 2 flagged slides) -> Re-verify DOM Pass
 */
export async function generatePresentation(
  options: GeneratePresentationOptions,
): Promise<GeneratedPresentationResult> {
  const { router, assetResolver, validator } = options;

  // Call 1 — Unified Art Director
  const { blueprint } = await runArtDirector(router, options.request);
  const tokens = blueprint.tokens;

  // Call 2 — Batch Slide Generator + Parallel Offline Asset Resolution
  const gen = await runBatchSlideGenWithAssets({
    router,
    assetResolver,
    blueprint,
  });
  let deck = gen.deck;
  const assets = gen.assets;
  const assetMap = toValidatorAssets(assets);

  // Step 5 — Unified DOM & Typography Pass
  let report = await validator.validateDeck(deck, tokens, assetMap);
  let autoFitFixes: AutoFitFixRecord[] = [];
  let conditionalRepairTriggered = false;

  if (!report.passed) {
    const fitted = runSafeAutoFit(deck, report);
    deck = fitted.deck;
    autoFitFixes = fitted.appliedFixes;

    if (autoFitFixes.length > 0) {
      report = await validator.validateDeck(deck, tokens, assetMap);
    }

    // Conditional Repair Call ONLY when Safe Auto-Fit cannot resolve remaining errors
    if (!report.passed || fitted.needsConditionalRepair) {
      const stillFailing = report.slides.some((s) => s.issues.some((i) => i.severity === 'error'));
      if (stillFailing) {
        conditionalRepairTriggered = true;
        try {
          const repaired = await runConditionalRepair({ router, deck, report });
          const repairedCheck = await validator.validateDeck(repaired.deck, tokens, assetMap);
          if (repairedCheck.errorCount <= report.errorCount) {
            deck = repaired.deck;
            report = repairedCheck;
          }
        } catch {
          // Keep last DOM-checked deck if conditional repair fails
        }
      }
    }
  }

  // Call 3 — 2-Stage Contact Sheet Visual Critic (skipped only if explicitly requested)
  let criticReport: VisualCriticReport = {
    executed: false,
    degraded: false,
    flaggedSlides: [],
    stage1OperationsApplied: 0,
    stage2InspectionsCount: 0,
    stage2OperationsApplied: 0,
    rolledBackPatches: 0,
  };

  if (!options.skipVisualCritic) {
    const critic = await runContactSheetCritic({
      router,
      validator,
      deck,
      tokens,
      assets,
      baselineReport: report,
      enableStage2: options.enableStage2Critic ?? false,
    });
    deck = critic.deck;
    report = critic.validationReport;
    criticReport = critic.criticReport;
  }

  return {
    blueprint,
    deck,
    tokens,
    assets,
    validationReport: report,
    autoFitFixes,
    conditionalRepairTriggered,
    criticReport,
    accounting: options.accounting?.getRecord(),
  };
}
