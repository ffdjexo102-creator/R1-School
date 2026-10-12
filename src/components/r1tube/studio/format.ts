// ─── R1Tube Studio display helpers ─────────────────────────────────────────
// Pure functions only — every one of these is unit-tested in format.test.ts.

/** 95 → "1:35", 3725 → "1:02:05", null → null. */
export function formatDuration(seconds: number | null | undefined): string | null {
  if (seconds === null || seconds === undefined || !Number.isFinite(seconds) || seconds < 0) {
    return null;
  }
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  return h > 0 ? `${h}:${pad(m)}:${pad(s)}` : `${m}:${pad(s)}`;
}

/** 3725 → "1h 2m", 95 → "1m 35s", 4 → "4s". */
export function formatWatchTime(seconds: number | null | undefined): string {
  if (!seconds || !Number.isFinite(seconds) || seconds <= 0) return '0s';
  const total = Math.round(seconds);
  const h = Math.floor(total / 3600);
  const m = Math.floor((total % 3600) / 60);
  const s = total % 60;
  const parts: string[] = [];
  if (h) parts.push(`${h}h`);
  if (m) parts.push(`${m}m`);
  if (s || parts.length === 0) parts.push(`${s}s`);
  return parts.join(' ');
}

/**
 * Percentage change between two measured values.
 * `null` means "no baseline" — the caller must render that as unavailable,
 * never as 0 %, because a brand-new channel and a flat one are not the same.
 */
export function percentChange(current: number, previous: number): number | null {
  if (!Number.isFinite(current) || !Number.isFinite(previous) || previous === 0) return null;
  return ((current - previous) / previous) * 100;
}

/** "+12.4 %" / "−3.0 %" / "0.0 %" — with a proper minus sign, not a hyphen. */
export function formatPercentDelta(delta: number | null): string | null {
  if (delta === null || !Number.isFinite(delta)) return null;
  const rounded = Math.round(delta * 10) / 10;
  const sign = rounded > 0 ? '+' : rounded < 0 ? '−' : '';
  return `${sign}${Math.abs(rounded).toFixed(1)}%`;
}

/** Fill a dense daily series so gaps (days with no views) plot as zero. */
export function fillDailySeries<T extends { day: string }>(
  rows: T[],
  from: string,
  to: string,
  empty: (day: string) => T
): T[] {
  const byDay = new Map(rows.map((r) => [r.day.slice(0, 10), r]));
  const out: T[] = [];
  const cursor = new Date(`${from}T00:00:00Z`);
  const end = new Date(`${to}T00:00:00Z`);
  // Hard ceiling: a 366-day window is the API's own bound.
  let guard = 0;
  while (cursor.getTime() <= end.getTime() && guard++ < 366) {
    const iso = cursor.toISOString().slice(0, 10);
    out.push(byDay.get(iso) ?? empty(iso));
    cursor.setUTCDate(cursor.getUTCDate() + 1);
  }
  return out;
}

/** Compact label for a chart axis tick: "3 Oct", "12 Nov", "28 Feb". */
export function formatDayLabel(iso: string): string {
  const d = new Date(`${iso.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleDateString(undefined, { day: 'numeric', month: 'short', timeZone: 'UTC' });
}
