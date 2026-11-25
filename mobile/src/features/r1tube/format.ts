/**
 * R1Tube formatting — pure helpers shared by cards, the watch page and the
 * library screens. Kept free of React so they are trivially testable and can
 * run in the same tick as a list render.
 */

/** Price in whole MAD, always two decimals. Cents stay the source of truth. */
export function formatMad(cents: number): string {
  if (!Number.isFinite(cents) || cents < 0) return '—';
  return `${(cents / 100).toFixed(2)} MAD`;
}

/**
 * Compact view count (1.2K, 3.4M). Uses the provider's BCP-47 tag so Arabic
 * gets Arabic-Indic digits and French gets a narrow no-break space.
 */
export function formatCompactCount(value: number, intl = 'en'): string {
  if (!Number.isFinite(value) || value < 0) return '0';
  try {
    return new Intl.NumberFormat(intl, {
      notation: 'compact',
      maximumFractionDigits: 1,
    }).format(value);
  } catch {
    return String(value);
  }
}

/** Duration seconds → `m:ss` / `h:mm:ss`. Empty string when unknown. */
export function formatDurationBadge(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return '';
  const total = Math.round(seconds);
  const hours = Math.floor(total / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const mm = hours > 0 ? String(minutes).padStart(2, '0') : String(minutes);
  const ss = String(secs).padStart(2, '0');
  return hours > 0 ? `${hours}:${mm}:${ss}` : `${mm}:${ss}`;
}

/** Human-readable education level id (`baccalaureate` → `Baccalaureate`). */
export function educationLevelLabel(id: string): string {
  const spaced = id.replace(/[_-]+/g, ' ').trim();
  return spaced.charAt(0).toUpperCase() + spaced.slice(1);
}

/**
 * Whether the price/lock badge should be shown as locked. The access verdict is
 * the only authority; a paid video the viewer can already watch shows the plain
 * price, exactly like the web card.
 */
export function isLockedForViewer(video: {
  accessMode: 'free' | 'paid';
  access: { allowed: boolean };
}): boolean {
  return video.accessMode === 'paid' && !video.access.allowed;
}
