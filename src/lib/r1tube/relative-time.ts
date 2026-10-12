// ─── R1Tube relative time ───────────────────────────────────────────────────
// Pure, locale-aware "2 weeks ago" formatting for video metadata. Uses
// Intl.RelativeTimeFormat so Arabic gets proper RTL phrasing for free.

const UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['week', 7 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
];

/**
 * Format an ISO timestamp as a coarse relative time ("3 days ago", "in 2
 * hours"). Anything under a minute collapses to "just now"-equivalent via the
 * numeric format, and invalid dates fall back to the ISO date prefix.
 */
export function formatRelativeTime(iso: string | null | undefined, now: number = Date.now(), locale = 'en'): string {
  if (!iso) return '';
  const then = new Date(iso).getTime();
  if (Number.isNaN(then)) return String(iso).slice(0, 10);

  const diff = then - now;
  const abs = Math.abs(diff);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });

  for (const [unit, ms] of UNITS) {
    if (abs >= ms) {
      return rtf.format(Math.round(diff / ms), unit);
    }
  }
  return rtf.format(0, 'minute');
}

/** Compact view count: 1.2K views / 3.4M views (locale-aware digits). */
export function formatCompactCount(n: number, locale = 'en'): string {
  if (!Number.isFinite(n) || n < 0) return '0';
  return new Intl.NumberFormat(locale, { notation: 'compact', maximumFractionDigits: 1 }).format(n);
}

/** Duration seconds → m:ss / h:mm:ss badge format. */
export function formatDurationBadge(seconds: number | null | undefined): string {
  if (!seconds || seconds < 0 || !Number.isFinite(seconds)) return '';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const mm = h > 0 ? String(m).padStart(2, '0') : String(m);
  const ss = String(s).padStart(2, '0');
  return h > 0 ? `${h}:${mm}:${ss}` : `${mm}:${ss}`;
}
