/** Route strings owned by the Presentation Studio. */

/** The detail route for one deck — the library links here, the editor reads `id`. */
export function deckRoute(id: string): string {
  return `/presentation/${encodeURIComponent(id)}`;
}

/** Offline `.r1pt` player route — works offline without authentication (ADR-005). */
export function offlinePresentationRoute(uri?: string): string {
  return uri ? `/offline-presentation?uri=${encodeURIComponent(uri)}` : '/offline-presentation';
}
