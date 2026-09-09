/**
 * Centralized Launch Trial configuration.
 * Do NOT scatter date checks throughout the app — use isLaunchTrialActive().
 */

export const LAUNCH_CONFIG = {
  // September 7, 2026 00:00:00 UTC
  start: new Date('2026-09-07T00:00:00.000Z'),
  // September 14, 2026 00:00:00 UTC (7 days, end exclusive)
  end: new Date('2026-09-14T00:00:00.000Z'),
  enabled: true,
} as const;

export function isLaunchTrialActive(now: Date = new Date()): boolean {
  if (!LAUNCH_CONFIG.enabled) return false;
  const t = now.getTime();
  return t >= LAUNCH_CONFIG.start.getTime() && t < LAUNCH_CONFIG.end.getTime();
}

export function getLaunchTrialRemaining(now: Date = new Date()): { active: boolean; daysLeft: number; hoursLeft: number } {
  if (!isLaunchTrialActive(now)) return { active: false, daysLeft: 0, hoursLeft: 0 };
  const diff = LAUNCH_CONFIG.end.getTime() - now.getTime();
  const daysLeft = Math.ceil(diff / (1000 * 60 * 60 * 24));
  const hoursLeft = Math.ceil(diff / (1000 * 60 * 60));
  return { active: true, daysLeft, hoursLeft };
}

export function getLaunchTrialInfo(now: Date = new Date()) {
  const remaining = getLaunchTrialRemaining(now);
  return {
    active: isLaunchTrialActive(now),
    start: LAUNCH_CONFIG.start.toISOString(),
    end: LAUNCH_CONFIG.end.toISOString(),
    enabled: LAUNCH_CONFIG.enabled,
    daysLeft: remaining.daysLeft,
    hoursLeft: remaining.hoursLeft,
  };
}
