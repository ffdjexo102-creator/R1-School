/**
 * R1 Physics Lab — recent experiments tracking (client-side only).
 *
 * Persists the last-launched simulations per browser, mirroring the existing
 * R1 pattern of localStorage-backed preferences (e.g. r1_sidebar-collapsed,
 * r1_ai_power_mode). Progress/XP systems in R1 live server-side (Supabase)
 * and are intentionally not touched here.
 */

import type { RecentExperiment } from './types';

const STORAGE_KEY = 'r1_physics_lab_recent';
const MAX_ENTRIES = 8;

export function getRecentExperiments(): RecentExperiment[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    if (!Array.isArray(parsed)) return [];
    return parsed
      .filter((e) => typeof e?.simId === 'string')
      .slice(0, MAX_ENTRIES);
  } catch {
    return [];
  }
}

export function recordSimulationLaunch(simId: string, title: string): RecentExperiment[] {
  const current = getRecentExperiments();
  const existing = current.find((e) => e.simId === simId);
  const next: RecentExperiment[] = [
    {
      simId,
      title,
      lastLaunchedAt: Date.now(),
      launches: (existing?.launches ?? 0) + 1,
    },
    ...current.filter((e) => e.simId !== simId),
  ].slice(0, MAX_ENTRIES);

  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(STORAGE_KEY, JSON.stringify(next));
    } catch {
      /* storage unavailable — ignore */
    }
  }
  return next;
}

export function clearRecentExperiments(): void {
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.removeItem(STORAGE_KEY);
    } catch {
      /* storage unavailable — ignore */
    }
  }
}