import { describe, it, expect } from 'vitest';
import { isLaunchTrialActive, getLaunchTrialInfo, LAUNCH_CONFIG } from './launch';

describe('Launch trial', () => {
  it('launch config dates', () => {
    expect(LAUNCH_CONFIG.start.toISOString()).toBe('2026-09-07T00:00:00.000Z');
    expect(LAUNCH_CONFIG.end.toISOString()).toBe('2026-09-14T00:00:00.000Z');
    expect(LAUNCH_CONFIG.enabled).toBe(true);
  });
  it('active during launch window', () => {
    expect(isLaunchTrialActive(new Date('2026-09-07T00:00:00.000Z'))).toBe(true);
    expect(isLaunchTrialActive(new Date('2026-09-10T12:00:00.000Z'))).toBe(true);
    expect(isLaunchTrialActive(new Date('2026-09-13T23:59:59.000Z'))).toBe(true);
  });
  it('inactive before and after', () => {
    expect(isLaunchTrialActive(new Date('2026-09-06T23:59:59.000Z'))).toBe(false);
    expect(isLaunchTrialActive(new Date('2026-09-14T00:00:00.000Z'))).toBe(false);
    expect(isLaunchTrialActive(new Date('2026-09-15T00:00:00.000Z'))).toBe(false);
  });
  it('getLaunchTrialInfo active', () => {
    const info = getLaunchTrialInfo(new Date('2026-09-10T00:00:00.000Z'));
    expect(info.active).toBe(true);
    expect(info.enabled).toBe(true);
  });
  it('getLaunchTrialInfo inactive', () => {
    const info = getLaunchTrialInfo(new Date('2026-09-20T00:00:00.000Z'));
    expect(info.active).toBe(false);
  });
});
