import { describe, expect, it } from 'vitest';
import {
  computeEarningsCents,
  lastClosedMonth,
  meetsPartnerThresholds,
  monthPeriod,
  thresholdProgress,
} from './earnings';

describe('computeEarningsCents', () => {
  it('matches the documented MAD examples exactly', () => {
    // 100,000 views × 500 cents/1000 = 50,000 cents = 500 MAD
    expect(computeEarningsCents(100_000, 500)).toBe(50_000);
    // 1,000,000 views = 5,000 MAD
    expect(computeEarningsCents(1_000_000, 500)).toBe(500_000);
    // 5,000,000 views = 25,000 MAD
    expect(computeEarningsCents(5_000_000, 500)).toBe(2_500_000);
  });

  it('floors fractional cents as integer arithmetic', () => {
    expect(computeEarningsCents(1, 500)).toBe(0); // 500/1000 = 0.5 → 0
    expect(computeEarningsCents(2, 500)).toBe(1); // 1.0 → 1
    expect(computeEarningsCents(3, 500)).toBe(1); // 1.5 → 1
    expect(computeEarningsCents(1999, 500)).toBe(999); // 999.5 → 999
  });

  it('matches the SQL expression for random cases', () => {
    for (const views of [0, 7, 1234, 99_999, 1_234_567]) {
      for (const rate of [1, 250, 500, 1337]) {
        expect(computeEarningsCents(views, rate)).toBe(
          Math.floor((views * rate) / 1000)
        );
      }
    }
  });

  it('rejects non-integer or negative inputs', () => {
    expect(() => computeEarningsCents(1.5, 500)).toThrow('invalid_eligible_views');
    expect(() => computeEarningsCents(-1, 500)).toThrow('invalid_eligible_views');
    expect(() => computeEarningsCents(100, 0)).toThrow('invalid_rate');
    expect(() => computeEarningsCents(100, -5)).toThrow('invalid_rate');
  });
});

describe('meetsPartnerThresholds', () => {
  it('requires subscribers STRICTLY greater than 50,000', () => {
    expect(meetsPartnerThresholds(50_000, 5_000_000).subscribersMet).toBe(false);
    expect(meetsPartnerThresholds(50_001, 5_000_000).subscribersMet).toBe(true);
  });

  it('requires views of AT LEAST 5,000,000', () => {
    expect(meetsPartnerThresholds(60_000, 4_999_999).viewsMet).toBe(false);
    expect(meetsPartnerThresholds(60_000, 5_000_000).viewsMet).toBe(true);
  });

  it('needs BOTH conditions', () => {
    expect(meetsPartnerThresholds(100_000, 4_000_000).thresholdsMet).toBe(false);
    expect(meetsPartnerThresholds(40_000, 6_000_000).thresholdsMet).toBe(false);
    expect(meetsPartnerThresholds(50_001, 5_000_000).thresholdsMet).toBe(true);
  });
});

describe('monthPeriod / lastClosedMonth', () => {
  it('returns the calendar month as an exclusive-ended period', () => {
    expect(monthPeriod('2026-10-10')).toEqual({ start: '2026-10-01', end: '2026-11-01' });
    expect(monthPeriod('2026-12-31')).toEqual({ start: '2026-12-01', end: '2027-01-01' });
  });

  it('never picks a partially-elapsed month', () => {
    expect(lastClosedMonth(new Date('2026-10-10T12:00:00Z'))).toEqual({
      start: '2026-09-01',
      end: '2026-10-01',
    });
    expect(lastClosedMonth(new Date('2026-11-01T00:00:00Z'))).toEqual({
      start: '2026-10-01',
      end: '2026-11-01',
    });
  });

  it('rejects malformed dates', () => {
    expect(() => monthPeriod('not-a-date')).toThrow('invalid_date');
  });
});

describe('thresholdProgress', () => {
  it('clamps to the 0..1 range', () => {
    expect(thresholdProgress(25_000, 50_000)).toBe(0.5);
    expect(thresholdProgress(0, 50_000)).toBe(0);
    expect(thresholdProgress(99_999, 50_000)).toBe(1);
  });
});
