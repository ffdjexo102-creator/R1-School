// ─── Creator Partner Program: eligibility + earnings arithmetic ────────────
// Everything here is pure so the exact-integer rules can be unit-tested
// without a database. The SQL that mirrors it is in
// 20261010000001_r1tube.sql (r1tube_partner_status / r1tube_recompute_earnings).

import { ELIGIBLE_VIEW_THRESHOLD, SUBSCRIBER_THRESHOLD } from './constants';

/**
 * A month-long earnings period, [start, end). `start` is always the 1st.
 * All dates are treated as calendar dates, never floating-point.
 */
export interface EarningsPeriod {
  start: string; // 'YYYY-MM-DD'
  end: string; // exclusive
}

/** Calendar month containing `isoDate`, as an exclusive-ended period. */
export function monthPeriod(isoDate: string): EarningsPeriod {
  const d = new Date(`${isoDate.slice(0, 10)}T00:00:00Z`);
  if (Number.isNaN(d.getTime())) throw new Error('invalid_date');
  const start = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth(), 1));
  const end = new Date(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 1, 1));
  return { start: start.toISOString().slice(0, 10), end: end.toISOString().slice(0, 10) };
}

/** The most recent closed month (never a partially-elapsed one). */
export function lastClosedMonth(now: Date = new Date()): EarningsPeriod {
  const p = monthPeriod(now.toISOString());
  // The previous month is the one containing the day before this month's start.
  const dayBeforeStart = new Date(`${p.start}T00:00:00Z`).getTime() - 86_400_000;
  return monthPeriod(new Date(dayBeforeStart).toISOString());
}

/**
 * Reward for a number of eligible views, in integer cents.
 * `rateCentsPer1000Views` is the administrator-configured rate (500 = 5 MAD).
 *
 * Exact integer arithmetic, floored — identical to the SQL expression
 * `(eligible_views * rate) / 1000`, so the ledger and the code can never
 * disagree:
 *   100,000 views × 500 / 1000 =  50,000 cents =    500 MAD
 *   1,000,000    × 500 / 1000 = 500,000 cents =  5,000 MAD
 *   5,000,000    × 500 / 1000 = 2,500,000 cents = 25,000 MAD
 */
export function computeEarningsCents(
  eligibleViews: number,
  rateCentsPer1000Views: number
): number {
  if (!Number.isInteger(eligibleViews) || eligibleViews < 0) {
    throw new Error('invalid_eligible_views');
  }
  if (!Number.isInteger(rateCentsPer1000Views) || rateCentsPer1000Views <= 0) {
    throw new Error('invalid_rate');
  }
  return Math.floor((eligibleViews * rateCentsPer1000Views) / 1000);
}

/**
 * Partner-program eligibility. Both conditions must hold:
 *   subscribers — STRICTLY greater than 50,000
 *   views       — AT LEAST 5,000,000
 */
export function meetsPartnerThresholds(
  subscribers: number,
  eligibleViews: number
): { subscribersMet: boolean; viewsMet: boolean; thresholdsMet: boolean } {
  const subscribersMet = subscribers > SUBSCRIBER_THRESHOLD;
  const viewsMet = eligibleViews >= ELIGIBLE_VIEW_THRESHOLD;
  return { subscribersMet, viewsMet, thresholdsMet: subscribersMet && viewsMet };
}

/** Whole-number progress (0..1) toward a threshold, safe for progress meters. */
export function thresholdProgress(value: number, threshold: number): number {
  if (threshold <= 0) return 1;
  if (value <= 0) return 0;
  return Math.min(1, value / threshold);
}
