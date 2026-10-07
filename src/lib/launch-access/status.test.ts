import { describe, expect, it } from 'vitest';
import {
  deriveLaunchState,
  deriveLaunchStatus,
  formatRemaining,
  isPlanFreeNow,
  isPlanIncluded,
  parseIso,
  unavailableLaunchState,
} from './status';
import type { LaunchAccessConfig } from './types';

function config(over: Partial<LaunchAccessConfig> = {}): LaunchAccessConfig {
  return {
    enabled: true,
    startAt: '2026-10-01T00:00:00.000Z',
    endAt: '2026-10-22T00:00:00.000Z',
    planIds: ['MAX', 'X-MAX', 'ULTRA MAX'],
    updatedBy: null,
    updatedAt: null,
    ...over,
  };
}

const at = (iso: string) => new Date(iso);

describe('deriveLaunchStatus — four mutually exclusive states', () => {
  it('disabled when the switch is off, whatever the dates say', () => {
    expect(deriveLaunchStatus(config({ enabled: false }), at('2026-10-10T00:00:00.000Z'))).toBe('disabled');
  });

  it('scheduled before the start time', () => {
    expect(deriveLaunchStatus(config(), at('2026-09-30T23:59:59.999Z'))).toBe('scheduled');
    // exactly at start the window is already open
    expect(deriveLaunchStatus(config(), at('2026-10-01T00:00:00.000Z'))).toBe('active');
  });

  it('active inside the window', () => {
    expect(deriveLaunchStatus(config(), at('2026-10-15T12:00:00.000Z'))).toBe('active');
  });

  it('expired at the end time (end is exclusive)', () => {
    expect(deriveLaunchStatus(config(), at('2026-10-21T23:59:59.999Z'))).toBe('active');
    expect(deriveLaunchStatus(config(), at('2026-10-22T00:00:00.000Z'))).toBe('expired');
    expect(deriveLaunchStatus(config(), at('2026-12-01T00:00:00.000Z'))).toBe('expired');
  });

  it('treats unparseable dates as disabled rather than free', () => {
    expect(deriveLaunchStatus(config({ startAt: 'nope' }), at('2026-10-10T00:00:00.000Z'))).toBe('disabled');
  });
});

describe('deriveLaunchState', () => {
  it('reports remaining seconds only while active', () => {
    const active = deriveLaunchState(config(), at('2026-10-21T23:00:00.000Z'));
    expect(active.status).toBe('active');
    expect(active.active).toBe(true);
    expect(active.remainingSeconds).toBe(3600);
    expect(active.available).toBe(true);

    const scheduled = deriveLaunchState(config(), at('2026-09-01T00:00:00.000Z'));
    expect(scheduled.status).toBe('scheduled');
    expect(scheduled.remainingSeconds).toBe(0);

    const expired = deriveLaunchState(config(), at('2026-11-01T00:00:00.000Z'));
    expect(expired.status).toBe('expired');
    expect(expired.remainingSeconds).toBe(0);
  });

  it('carries the server clock it was derived from', () => {
    const now = at('2026-10-10T10:00:00.000Z');
    expect(deriveLaunchState(config(), now).now).toBe(now.toISOString());
  });

  it('unavailable state fails closed: no window, not available', () => {
    const state = unavailableLaunchState(at('2026-10-10T00:00:00.000Z'));
    expect(state.available).toBe(false);
    expect(state.active).toBe(false);
    expect(state.status).toBe('disabled');
    expect(state.planIds).toEqual([]);
  });
});

describe('plan inclusion', () => {
  const covered = config({ planIds: ['MAX', 'ULTRA MAX'] });

  it('covers only the plans the admin selected', () => {
    expect(isPlanIncluded(covered, 'MAX')).toBe(true);
    expect(isPlanIncluded(covered, 'ULTRA MAX')).toBe(true);
    expect(isPlanIncluded(covered, 'X-MAX')).toBe(false);
  });

  it('never covers FREE or an unknown plan', () => {
    expect(isPlanIncluded(covered, 'FREE')).toBe(false);
    expect(isPlanIncluded(covered, 'PRO')).toBe(false);
    expect(isPlanIncluded(covered, null)).toBe(false);
    expect(isPlanIncluded(covered, undefined)).toBe(false);
  });

  it('is free only when the window is live AND the plan is included', () => {
    const live = { active: true, planIds: ['MAX'] as LaunchAccessConfig['planIds'] };
    expect(isPlanFreeNow(live, 'MAX')).toBe(true);
    expect(isPlanFreeNow(live, 'X-MAX')).toBe(false);
    expect(isPlanFreeNow({ ...live, active: false }, 'MAX')).toBe(false);
  });
});

describe('helpers', () => {
  it('parseIso returns NaN for junk', () => {
    expect(Number.isNaN(parseIso('junk'))).toBe(true);
    expect(parseIso('2026-10-01T00:00:00.000Z')).toBe(Date.parse('2026-10-01T00:00:00.000Z'));
  });

  it('formatRemaining renders days, hours and minutes', () => {
    expect(formatRemaining(90061)).toBe('1d 01h 01m');
    expect(formatRemaining(3723)).toBe('01h 02m 03s');
    expect(formatRemaining(63)).toBe('01m 03s');
    expect(formatRemaining(0)).toBe('00m 00s');
    expect(formatRemaining(-5)).toBe('00m 00s');
  });
});
