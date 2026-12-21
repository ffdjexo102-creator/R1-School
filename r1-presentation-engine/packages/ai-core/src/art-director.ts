import {
  DeckBlueprintSchema,
  type DeckBlueprint,
  type IModelRouter,
} from '@r1/contracts';

export interface ArtDirectorInput {
  userPrompt: string;
  targetSlideCount?: number;
  languageHint?: 'ar' | 'en' | 'mixed';
}

export function buildArtDirectorPrompt(input: ArtDirectorInput): string {
  const count = Math.max(1, Math.min(12, input.targetSlideCount ?? 8));
  return [
    'ROLE: R1 Presentation Engine v3.2.1 — Unified Art Director (Call 1 of 3).',
    'OUTPUT CONTRACT: Return STRICT JSON matching DeckBlueprintSchema. Zero HTML, CSS, or JavaScript.',
    'DESIGN MANDATES:',
    '- 60-30-10 color palette (primary dominant surface, secondary ink/structure, accent highlight).',
    '- Font pairing: Inter (Latin) + IBM Plex Sans Arabic (Arabic).',
    '- Art-directed visual rhythm across slides — avoid repetitive card-grid templates.',
    '- Reserve >= 30% clean whitespace per slide.',
    '- Define morphLinks connecting key recurring MediaFrame / BentoCard / HeroHeadline elements.',
    '- Provide concise, batched assetQueries referencing unique assetIds (no URLs).',
    `TARGET SLIDE COUNT: ${count}.`,
    `LANGUAGE DIRECTION HINT: ${input.languageHint ?? 'auto'}.`,
    `USER PROMPT: ${input.userPrompt}`,
  ].join('\n');
}

/**
 * Call 1 — Unified Art Director (`UserPrompt` -> strict `DeckBlueprint`).
 */
export async function runArtDirector(
  router: IModelRouter,
  input: ArtDirectorInput,
): Promise<{ blueprint: DeckBlueprint; modelUsed: string; retries: number }> {
  const res = await router.execute({
    capability: 'structured_json',
    prompt: buildArtDirectorPrompt(input),
    schema: DeckBlueprintSchema,
    callCategory: 'primary',
  });

  return {
    blueprint: res.data,
    modelUsed: res.modelUsed,
    retries: res.retries,
  };
}
