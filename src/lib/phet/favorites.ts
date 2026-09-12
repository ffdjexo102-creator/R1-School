/**
 * R1 Simulation Library — Favorites & Progress helpers
 * Client-side only, mirrors recent.ts pattern (localStorage)
 */

export const FAVORITES_KEY = 'r1_sim_library_favorites';
export const COMPLETED_KEY = 'r1_sim_library_completed';

export function getFavorites(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  try {
    const raw = window.localStorage.getItem(FAVORITES_KEY);
    if (!raw) return new Set();
    const arr = JSON.parse(raw);
    if (!Array.isArray(arr)) return new Set();
    return new Set(arr.filter((x: unknown) => typeof x === 'string'));
  } catch {
    return new Set();
  }
}

export function isFavorite(simId: string): boolean {
  return getFavorites().has(simId);
}

export function toggleFavorite(simId: string): Set<string> {
  const fav = getFavorites();
  if (fav.has(simId)) fav.delete(simId);
  else fav.add(simId);
  if (typeof window !== 'undefined') {
    try {
      window.localStorage.setItem(FAVORITES_KEY, JSON.stringify([...fav]));
    } catch {}
  }
  return fav;
}

export function getCompletedIds(): Set<string> {
  if (typeof window === 'undefined') return new Set();
  // Completed = 100% activities done (from experiences.ts progress)
  // Also allow explicit completed key for legacy
  try {
    const raw = window.localStorage.getItem(COMPLETED_KEY);
    if (raw) {
      const arr = JSON.parse(raw);
      if (Array.isArray(arr)) return new Set(arr.filter((x: unknown) => typeof x === 'string'));
    }
  } catch {}
  // Fallback: derive from progress
  try {
    const progRaw = window.localStorage.getItem('r1_physics_lab_progress');
    if (!progRaw) return new Set();
    const prog = JSON.parse(progRaw) as Record<string, { completedActivities: string[] }>;
    const completed = new Set<string>();
    for (const [simId, data] of Object.entries(prog)) {
      if (data.completedActivities && data.completedActivities.length >= 6) completed.add(simId);
    }
    return completed;
  } catch {
    return new Set();
  }
}

export function getRecommendedIds(allIds: string[], favorites: Set<string>, recentIds: string[], completed: Set<string>, count = 6): string[] {
  // Simple recommendation: prioritize not completed, not recent, high-rated? For now, random-ish but deterministic
  // Strategy: interleaving by discipline balance
  const candidates = allIds.filter(id => !completed.has(id) && !recentIds.includes(id));
  // Shuffle lightly by sorting on hash
  const scored = candidates.map(id => {
    let score = 0;
    if (favorites.has(id)) score += 10;
    // boost physics foundation
    if (id.includes('projectile') || id.includes('circuit') || id.includes('pendulum')) score += 2;
    // hash based on id char code
    for (let i=0;i<id.length;i++) score += id.charCodeAt(i) % 3;
    return { id, score };
  }).sort((a,b)=>b.score - a.score);
  return scored.slice(0, count).map(s=>s.id);
}
