/** Route strings owned by the Presentation Studio. */

/** The detail route for one deck — the library links here, the editor reads `id`. */
export function deckRoute(id: string): string {
  return `/presentation/${encodeURIComponent(id)}`;
}
