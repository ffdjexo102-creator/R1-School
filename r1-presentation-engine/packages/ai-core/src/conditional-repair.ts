import {
  DeckDocumentSchema,
  type DeckDocument,
  type IModelRouter,
} from '@r1/contracts';
import type { DeckValidationReport } from '@r1/validator';

/**
 * Conditional Repair Call — invoked ONLY when deterministic Safe Auto-Fit
 * leaves unresolved DOM/typography errors (Spec §4.1 & §4.4).
 */
export async function runConditionalRepair(params: {
  router: IModelRouter;
  deck: DeckDocument;
  report: DeckValidationReport;
}): Promise<{ deck: DeckDocument; modelUsed: string; retries: number }> {
  const { router, deck, report } = params;
  const failingIssues = report.slides.flatMap((s) =>
    s.issues.filter((i) => i.severity === 'error'),
  );

  const prompt = [
    'ROLE: R1 Presentation Engine v3.2.1 — Conditional Layout Repair.',
    'TASK: Fix ONLY the listed unresolved DOM/typography errors while preserving visual hierarchy and meaning.',
    'CONSTRAINTS: Strict DeckDocumentSchema JSON only. Zero HTML/JS. Never delete whole slides. Keep >=30% whitespace and >=16px body / >=28px headline floors.',
    `UNRESOLVED_ISSUES: ${JSON.stringify(failingIssues)}`,
    `CURRENT_DECK: ${JSON.stringify(deck)}`,
  ].join('\n');

  const res = await router.execute({
    capability: 'fast_repair',
    prompt,
    schema: DeckDocumentSchema,
    callCategory: 'conditional_repair',
  });

  return {
    deck: res.data,
    modelUsed: res.modelUsed,
    retries: res.retries,
  };
}
