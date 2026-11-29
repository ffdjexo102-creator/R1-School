/**
 * PhET Simulation Library catalogue and device favorites persistence.
 *
 * Mirrors the 109 simulations in `src/lib/phet/registry.ts` so discovery,
 * discipline filters and search work offline on Android with zero latency.
 */

import { PREF_KEYS, readPref, writePref } from '@/lib/storage/prefs';

import {
  LAB_SIMULATIONS,
  type LabDiscipline,
  type LabSimulation,
} from './simulations';

export { LAB_SIMULATIONS, type LabDiscipline, type LabSimulation };

export type LabFilter = 'all' | LabDiscipline | 'saved';

export function getSimulationById(id: string): LabSimulation | undefined {
  return LAB_SIMULATIONS.find((sim) => sim.id === id);
}

/**
 * Direct PhET HTML5 runtime bundle URL for native WebView fallback when the
 * R1-hosted bundle is unreachable. Distinct from `sim.phetUrl` (the web landing page).
 */
export function getDirectPhetHtmlUrl(simId: string): string {
  const encoded = encodeURIComponent(simId);
  return `https://phet.colorado.edu/sims/html/${encoded}/latest/${encoded}_en.html`;
}

export function getSimulationSources(
  sim: LabSimulation,
  apiOrigin: string,
): { primaryUrl: string; fallbackUrl: string; infoUrl: string } {
  const origin = apiOrigin.replace(/\/+$/, '');
  const fallbackUrl = getDirectPhetHtmlUrl(sim.id);
  const primaryUrl = origin ? `${origin}${sim.launchUrl}` : fallbackUrl;
  return {
    primaryUrl,
    fallbackUrl,
    infoUrl: sim.phetUrl,
  };
}

export function searchSimulations(options: {
  query?: string;
  filter?: LabFilter;
  favoriteIds?: ReadonlySet<string>;
} = {}): LabSimulation[] {
  const filter = options.filter ?? 'all';
  const query = (options.query ?? '').trim().toLowerCase();
  const favs = options.favoriteIds ?? new Set<string>();

  return LAB_SIMULATIONS.filter((sim) => {
    if (filter === 'saved') {
      if (!favs.has(sim.id)) return false;
    } else if (filter !== 'all' && sim.discipline !== filter) {
      return false;
    }

    if (!query) return true;

    const haystack = [
      sim.title,
      sim.description,
      sim.category,
      ...sim.subjects,
      ...sim.keywords,
    ]
      .join(' ')
      .toLowerCase();
    return haystack.includes(query);
  });
}

export async function readLabFavorites(): Promise<string[]> {
  try {
    const raw = await readPref(PREF_KEYS.labFavorites);
    if (!raw) return [];
    const parsed: unknown = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter((item): item is string => typeof item === 'string');
  } catch {
    return [];
  }
}

export async function toggleLabFavorite(simId: string): Promise<string[]> {
  const existing = await readLabFavorites();
  const exists = existing.includes(simId);
  const next = exists ? existing.filter((id) => id !== simId) : [...existing, simId];
  await writePref(PREF_KEYS.labFavorites, JSON.stringify(next));
  return next;
}
