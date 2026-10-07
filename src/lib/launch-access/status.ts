import type { PlanId } from '@/lib/plans/config';
import {
  type LaunchAccessConfig,
  type LaunchAccessState,
  type LaunchAccessStatus,
} from './types';

/**
 * Pure, clock-injected derivation of the launch window.
 *
 * Nothing in here reads a request, a cookie or a client-supplied timestamp:
 * callers pass the server clock, which is exactly what the checkout decision
 * depends on. Keep it free of I/O so it can be tested exhaustively.
 */

export function parseIso(value: string): number {
  const t = Date.parse(value);
  return Number.isNaN(t) ? Number.NaN : t;
}

/**
 * Four mutually exclusive states, evaluated in this order:
 *   disabled  — the admin switch is off (the window is irrelevant)
 *   scheduled — enabled but start_at has not been reached
 *   active    — enabled and start_at <= now < end_at
 *   expired   — enabled but end_at has passed
 */
export function deriveLaunchStatus(
  config: Pick<LaunchAccessConfig, 'enabled' | 'startAt' | 'endAt'>,
  now: Date = new Date()
): LaunchAccessStatus {
  if (!config.enabled) return 'disabled';

  const start = parseIso(config.startAt);
  const end = parseIso(config.endAt);
  const t = now.getTime();

  if (Number.isNaN(start) || Number.isNaN(end)) return 'disabled';
  if (t < start) return 'scheduled';
  if (t >= end) return 'expired';
  return 'active';
}

export function deriveLaunchState(
  config: LaunchAccessConfig,
  now: Date = new Date()
): LaunchAccessState {
  const status = deriveLaunchStatus(config, now);
  const active = status === 'active';
  const end = parseIso(config.endAt);
  const remainingSeconds = active && !Number.isNaN(end)
    ? Math.max(0, Math.floor((end - now.getTime()) / 1000))
    : 0;

  return {
    ...config,
    status,
    active,
    remainingSeconds,
    now: now.toISOString(),
    available: true,
  };
}

/** A launch state for a database that does not have the schema yet — fail closed. */
export function unavailableLaunchState(now: Date = new Date()): LaunchAccessState {
  return {
    enabled: false,
    startAt: now.toISOString(),
    endAt: now.toISOString(),
    planIds: [],
    updatedBy: null,
    updatedAt: null,
    status: 'disabled',
    active: false,
    remainingSeconds: 0,
    now: now.toISOString(),
    available: false,
  };
}

/** FREE is never included, even if a row somehow lists it. */
export function isPlanIncluded(
  config: Pick<LaunchAccessConfig, 'planIds'>,
  plan: string | null | undefined
): plan is PlanId {
  if (!plan || plan === 'FREE') return false;
  return config.planIds.includes(plan as PlanId);
}

/** True only when the window is live AND this specific plan is covered. */
export function isPlanFreeNow(
  state: Pick<LaunchAccessState, 'active' | 'planIds'>,
  plan: string | null | undefined
): boolean {
  return state.active && isPlanIncluded(state, plan);
}

/** "20d 04h 12m" / "04h 12m 09s" — for the admin countdown. */
export function formatRemaining(seconds: number): string {
  const total = Math.max(0, Math.floor(seconds));
  const days = Math.floor(total / 86400);
  const hours = Math.floor((total % 86400) / 3600);
  const minutes = Math.floor((total % 3600) / 60);
  const secs = total % 60;
  const pad = (n: number) => String(n).padStart(2, '0');
  if (days > 0) return `${days}d ${pad(hours)}h ${pad(minutes)}m`;
  if (hours > 0) return `${pad(hours)}h ${pad(minutes)}m ${pad(secs)}s`;
  return `${pad(minutes)}m ${pad(secs)}s`;
}
