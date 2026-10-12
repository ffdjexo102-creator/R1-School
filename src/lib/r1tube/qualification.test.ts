import { describe, expect, it } from 'vitest';
import { qualifiesView, resolveViewThreshold } from './qualification';

describe('resolveViewThreshold', () => {
  it('applies the 10s floor to very short videos', () => {
    expect(resolveViewThreshold(4)).toBe(4); // capped at duration
    expect(resolveViewThreshold(20)).toBe(10); // 25% = 5s, floored to 10s
  });

  it('uses the 25% share for normal lengths (below the 60s cap)', () => {
    expect(resolveViewThreshold(100)).toBe(25);
    expect(resolveViewThreshold(200)).toBe(50);
    expect(resolveViewThreshold(160)).toBe(40);
  });

  it('caps the requirement at 60s for very long videos', () => {
    expect(resolveViewThreshold(3600)).toBe(60); // 25% would be 900s
    expect(resolveViewThreshold(240)).toBe(60); // exactly at the cap
  });

  it('falls back to the floor when duration is unknown', () => {
    expect(resolveViewThreshold(null)).toBe(10);
    expect(resolveViewThreshold(undefined)).toBe(10);
    expect(resolveViewThreshold(0)).toBe(10);
    expect(resolveViewThreshold(-5)).toBe(10);
  });
});

describe('qualifiesView', () => {
  it('requires at least the threshold', () => {
    expect(qualifiesView(25, 100)).toBe(true);
    expect(qualifiesView(24, 100)).toBe(false);
  });

  it('honours the exact threshold as qualifying', () => {
    expect(qualifiesView(10, 20)).toBe(true);
    expect(qualifiesView(9, 20)).toBe(false);
  });

  it('rejects negative or non-finite durations', () => {
    expect(qualifiesView(-1, 100)).toBe(false);
    expect(qualifiesView(Number.NaN, 100)).toBe(false);
  });

  it('ignores refreshes that never reach the floor', () => {
    expect(qualifiesView(0, 100)).toBe(false);
    expect(qualifiesView(3, 100)).toBe(false);
  });
});
