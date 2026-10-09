import { describe, expect, it } from 'vitest';
import { sameMinuteInstant } from './AdminLaunchAccess';

/**
 * The dirty check decides whether "Save launch access" is clickable. It used to
 * compare ISO strings, so `...00.000Z` never equalled the stored
 * `...00+00:00` and every freshly loaded window looked like unsaved changes —
 * a Save click could then silently re-write the previous state (including an
 * admin's "disable" click that never took effect).
 */
describe('sameMinuteInstant', () => {
  it('treats differently formatted representations of the same instant as equal', () => {
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', '2026-10-09T13:18:00+00:00')).toBe(true);
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', '2026-10-09T13:18:00Z')).toBe(true);
    expect(sameMinuteInstant('2026-10-09T14:18:00.000+01:00', '2026-10-09T13:18:00+00:00')).toBe(true);
  });

  it('ignores sub-minute precision, which datetime-local cannot hold', () => {
    // A window saved straight from SQL carries seconds; the input round-trips
    // to whole minutes.
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', '2026-10-09T13:18:47.123456+00:00')).toBe(true);
    expect(sameMinuteInstant('2026-10-09T13:18:59.000Z', '2026-10-09T13:18:01+00:00')).toBe(true);
  });

  it('reports a genuinely different instant as not equal', () => {
    expect(sameMinuteInstant('2026-10-09T13:19:00.000Z', '2026-10-09T13:18:00+00:00')).toBe(false);
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', '2026-10-09T13:19:00+00:00')).toBe(false);
    expect(sameMinuteInstant('2026-10-10T13:18:00.000Z', '2026-10-09T13:18:00+00:00')).toBe(false);
  });

  it('never treats a missing or unparseable value as a match', () => {
    expect(sameMinuteInstant(null, '2026-10-09T13:18:00+00:00')).toBe(false);
    expect(sameMinuteInstant('', '2026-10-09T13:18:00+00:00')).toBe(false);
    expect(sameMinuteInstant('not-a-date', '2026-10-09T13:18:00+00:00')).toBe(false);
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', 'garbage')).toBe(false);
    expect(sameMinuteInstant('2026-10-09T13:18:00.000Z', '')).toBe(false);
  });
});
