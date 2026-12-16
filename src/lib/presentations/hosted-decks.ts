import hostedDecksData from './hosted-decks.json';

export interface HostedPresentationEntry {
  readonly token: string;
  readonly slug: string;
  readonly title: string;
  readonly description: string;
  readonly shareHtmlPath: string;
  readonly r1ptPublicPath: string;
  readonly offlineHtmlPublicPath?: string;
  readonly chapterCount: number;
}

/**
 * Registry of standalone authored presentations hosted inside R1 University
 * with authentic `/presentation/share/<token>` public URLs and `.r1pt` packages.
 */
export const HOSTED_PRESENTATIONS: readonly HostedPresentationEntry[] =
  hostedDecksData as readonly HostedPresentationEntry[];

/** Look up a hosted presentation by its capability share token. */
export function findHostedPresentationByToken(
  token: string,
): HostedPresentationEntry | undefined {
  if (typeof token !== 'string' || !token) return undefined;
  return HOSTED_PRESENTATIONS.find((entry) => entry.token === token);
}

/** Look up a hosted presentation by its slug. */
export function findHostedPresentationBySlug(
  slug: string,
): HostedPresentationEntry | undefined {
  if (typeof slug !== 'string' || !slug) return undefined;
  return HOSTED_PRESENTATIONS.find((entry) => entry.slug === slug);
}
