import {
  DeckDocumentSchema,
  type DeckBlueprint,
  type DeckDocument,
  type IAssetResolver,
  type IModelRouter,
  type ResolvedAsset,
  type SlideElement,
} from '@r1/contracts';

export function buildBatchSlideGenPrompt(blueprint: DeckBlueprint): string {
  return [
    'ROLE: R1 Presentation Engine v3.2.1 — Batch Slide Generator (Call 2 of 3).',
    `TASK: Generate ALL ${blueprint.slideCount} slides in a SINGLE strict JSON response matching DeckDocumentSchema.`,
    'HARD RULES:',
    '- STRICTLY ZERO HTML, CSS, JavaScript, or raw SVG markup.',
    '- Use ONLY the 12 Atomic Primitives: HeroHeadline, BodyText, BulletList, BentoCard, MediaFrame, MetricSpotlight, ChartBlock, ProcessFlow, ComparisonTable, QuoteBlock, SvgDiagram, CalloutBanner.',
    '- Place every element on the 12×8 grid (colStart+colSpan-1 <= 12, rowStart+rowSpan-1 <= 8) with ZERO overlap.',
    '- Keep >= 30% clean whitespace and varied visual composition across slides (do not repeat identical layouts).',
    '- Reference images strictly via assetId from the blueprint (never http/https URLs).',
    '- Use dir="rtl" for Arabic slides, dir="ltr" for English slides, and dir="auto" for mixed bilingual text.',
    `BLUEPRINT: ${JSON.stringify(blueprint)}`,
  ].join('\n');
}

function collectReferencedAssetIds(elements: SlideElement[], out: Set<string>): void {
  for (const el of elements) {
    if (el.primitive === 'MediaFrame') {
      out.add(el.props.assetId);
    } else if (el.primitive === 'BentoCard') {
      collectReferencedAssetIds(el.props.childrenPrimitives as SlideElement[], out);
    }
  }
}

/**
 * Call 2 — Batch Slide Generator + Parallel Offline Asset Pipeline (Spec §5 steps 3a + 3b).
 */
export async function runBatchSlideGenWithAssets(params: {
  router: IModelRouter;
  assetResolver: IAssetResolver;
  blueprint: DeckBlueprint;
}): Promise<{
  deck: DeckDocument;
  assets: ResolvedAsset[];
  modelUsed: string;
  retries: number;
}> {
  const { router, assetResolver, blueprint } = params;

  const [genResult, initialAssets] = await Promise.all([
    router.execute({
      capability: 'structured_json',
      prompt: buildBatchSlideGenPrompt(blueprint),
      schema: DeckDocumentSchema,
      callCategory: 'primary',
    }),
    blueprint.assetQueries.length > 0
      ? assetResolver.resolve(blueprint.assetQueries)
      : Promise.resolve([]),
  ]);

  const deck = genResult.data;
  const assetMap = new Map<string, ResolvedAsset>();
  for (const a of initialAssets) {
    assetMap.set(a.assetId, a);
  }

  // Reconcile any assetId referenced by generated MediaFrames that wasn't pre-declared in blueprint
  const referenced = new Set<string>();
  for (const slide of deck.slides) {
    collectReferencedAssetIds(slide.elements, referenced);
  }
  const missingQueries = [...referenced]
    .filter((id) => !assetMap.has(id))
    .map((assetId) => ({ assetId, query: `${blueprint.title} ${assetId}` }));

  if (missingQueries.length > 0) {
    const extras = await assetResolver.resolve(missingQueries);
    for (const a of extras) {
      assetMap.set(a.assetId, a);
    }
  }

  return {
    deck,
    assets: [...assetMap.values()],
    modelUsed: genResult.modelUsed,
    retries: genResult.retries,
  };
}
