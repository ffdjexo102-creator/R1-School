import { describe, expect, it } from 'vitest';
import { formatCompactCount, formatDurationBadge, formatRelativeTime } from './relative-time';

const NOW = Date.parse('2026-10-10T12:00:00Z');

describe('formatRelativeTime', () => {
  it('formats past moments across units', () => {
    expect(formatRelativeTime('2026-10-10T11:59:30Z', NOW, 'en')).toBe('this minute');
    expect(formatRelativeTime('2026-10-10T11:00:00Z', NOW, 'en')).toBe('1 hour ago');
    expect(formatRelativeTime('2026-10-09T12:00:00Z', NOW, 'en')).toBe('yesterday');
    expect(formatRelativeTime('2026-09-10T12:00:00Z', NOW, 'en')).toBe('last month');
    expect(formatRelativeTime('2025-10-10T12:00:00Z', NOW, 'en')).toBe('last year');
  });

  it('formats future moments', () => {
    expect(formatRelativeTime('2026-10-11T12:00:00Z', NOW, 'en')).toBe('tomorrow');
  });

  it('handles null/invalid input without throwing', () => {
    expect(formatRelativeTime(null)).toBe('');
    expect(formatRelativeTime(undefined)).toBe('');
    expect(formatRelativeTime('not-a-date')).toBe('not-a-date'.slice(0, 10));
  });

  it('produces non-English output for fr and ar', () => {
    const fr = formatRelativeTime('2026-10-09T12:00:00Z', NOW, 'fr');
    expect(fr).not.toBe('yesterday');
    const ar = formatRelativeTime('2026-10-09T12:00:00Z', NOW, 'ar');
    expect(ar).not.toBe('yesterday');
  });
});

describe('formatCompactCount', () => {
  it('compacts thousands and millions', () => {
    expect(formatCompactCount(999, 'en')).toBe('999');
    expect(formatCompactCount(1500, 'en')).toBe('1.5K');
    expect(formatCompactCount(2_400_000, 'en')).toBe('2.4M');
  });

  it('clamps invalid values to 0', () => {
    expect(formatCompactCount(-5)).toBe('0');
    expect(formatCompactCount(Number.NaN)).toBe('0');
  });
});

describe('formatDurationBadge', () => {
  it('renders m:ss and h:mm:ss', () => {
    expect(formatDurationBadge(65)).toBe('1:05');
    expect(formatDurationBadge(600)).toBe('10:00');
    expect(formatDurationBadge(3725)).toBe('1:02:05');
    expect(formatDurationBadge(59)).toBe('0:59');
  });

  it('returns empty for missing or invalid durations', () => {
    expect(formatDurationBadge(null)).toBe('');
    expect(formatDurationBadge(0)).toBe('');
    expect(formatDurationBadge(-3)).toBe('');
    expect(formatDurationBadge(Number.NaN)).toBe('');
  });
});
