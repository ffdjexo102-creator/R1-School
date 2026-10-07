import type { SupabaseClient } from '@supabase/supabase-js';
import { createServiceSupabaseClient } from '@/lib/supabase/server';
import type { PlanId } from '@/lib/plans/config';
import { deriveLaunchState, unavailableLaunchState } from './status';
import {
  FAILED_CLAIM,
  type LaunchAccessConfig,
  type LaunchAccessState,
  type LaunchClaimResult,
} from './types';
import type { LaunchAccessRow, LaunchAccessUpdate } from './validate';

/**
 * Database access for Global Free Launch Access.
 *
 * Two clients are used deliberately:
 *   - the cookie (RLS) client for admin reads/writes, so `launch_access_config`
 *     and `launch_access_audit`'s `is_admin()` policies are exercised on every
 *     admin request, exactly like the promotion routes;
 *   - the service client for the claim RPC and cross-user counters, which a
 *     user must never be able to reach with their own session.
 */

/**
 * Error codes meaning "this migration is not deployed here" — same set the
 * promotion service uses. Everything derived from them FAILS CLOSED: no
 * window, no free plan, normal pricing.
 */
const MISSING_SCHEMA_CODES = new Set(['PGRST202', 'PGRST205', 'PGRST204', '42P01', '42883']);

function isMissingSchemaCode(code: unknown): boolean {
  return typeof code === 'string' && MISSING_SCHEMA_CODES.has(code);
}

type RpcClient = {
  rpc: (
    name: string,
    params: Record<string, unknown>
  ) => Promise<{ data: unknown; error: { code?: string; message?: string } | null }>;
};

export function defaultServiceClient(): SupabaseClient {
  if (!process.env.SUPABASE_SERVICE_ROLE_KEY) {
    // Fail loudly instead of silently downgrading to an RLS-constrained anon
    // client, which would make claims fail in confusing, easily-misread ways.
    throw new Error('Launch Access requires SUPABASE_SERVICE_ROLE_KEY.');
  }
  return createServiceSupabaseClient();
}

function rowToConfig(row: LaunchAccessRow): LaunchAccessConfig {
  const planIds = Array.isArray(row.plan_ids)
    ? (row.plan_ids.filter((p) => p === 'MAX' || p === 'X-MAX' || p === 'ULTRA MAX') as PlanId[])
    : [];

  return {
    enabled: row.enabled === true,
    startAt: row.start_at ?? new Date(0).toISOString(),
    endAt: row.end_at ?? new Date(0).toISOString(),
    planIds,
    updatedBy: row.updated_by ?? null,
    updatedAt: row.updated_at ?? null,
  };
}

export type LaunchConfigRead =
  | { available: true; config: LaunchAccessConfig }
  | { available: false };

/** Read the singleton config. Missing schema -> `{ available: false }`, never a throw. */
export async function readLaunchAccessConfig(
  client: SupabaseClient
): Promise<LaunchConfigRead> {
  try {
    const { data, error } = await (client as any)
      .from('launch_access_config')
      .select('enabled, start_at, end_at, plan_ids, updated_by, updated_at')
      .eq('id', true)
      .maybeSingle();

    if (error) {
      const code = String(error.code ?? '');
      if (isMissingSchemaCode(code)) return { available: false };
      console.warn('[launch-access] config read failed:', code || error.message);
      return { available: false };
    }
    if (!data) return { available: false };
    return { available: true, config: rowToConfig(data as LaunchAccessRow) };
  } catch (e) {
    console.warn('[launch-access] config read threw:', (e as Error)?.message);
    return { available: false };
  }
}

/** Derived launch state for the request, from the SERVER clock. */
export async function getLaunchAccessState(
  now: Date = new Date(),
  client: SupabaseClient = defaultServiceClient()
): Promise<LaunchAccessState> {
  const read = await readLaunchAccessConfig(client);
  if (!read.available) return unavailableLaunchState(now);
  return deriveLaunchState(read.config, now);
}

export interface ClaimArgs {
  userId: string;
  plan: PlanId;
  billingPeriod?: string;
  now?: Date;
  client?: SupabaseClient;
}

/**
 * Ask the database to grant a launch entitlement.
 *
 * The client supplies nothing here beyond identity, plan and period: the
 * window, the enabled flag, the plan list and `access_expires_at` are all
 * re-read and re-checked inside `claim_launch_access()`. Any failure — missing
 * schema, missing service key, RPC error — comes back as a failed claim so the
 * caller falls through to normal paid checkout.
 */
export async function claimLaunchAccess(args: ClaimArgs): Promise<LaunchClaimResult> {
  try {
    const client = (args.client ?? defaultServiceClient()) as unknown as RpcClient;
    const { data, error } = await client.rpc('claim_launch_access', {
      p_user_id: args.userId,
      p_plan: args.plan,
      p_billing_period: args.billingPeriod ?? 'monthly',
      p_now: (args.now ?? new Date()).toISOString(),
    });

    if (error) {
      const code = String(error.code ?? '');
      if (isMissingSchemaCode(code)) {
        return { ...FAILED_CLAIM, reason: 'unavailable' };
      }
      console.error('[launch-access] claim failed:', code || error.message);
      return { ...FAILED_CLAIM, reason: 'unavailable' };
    }

    const raw = (data ?? {}) as Record<string, unknown>;
    const reason = String(raw.reason ?? 'unavailable') as LaunchClaimResult['reason'];

    return {
      ok: raw.ok === true,
      reason,
      alreadyGranted: raw.already_granted === true || reason === 'already_granted',
      plan: (raw.plan as PlanId | null) ?? null,
      billingPeriod: (raw.billing_period as string | null) ?? null,
      source: (raw.source as string | null) ?? null,
      grantedAt: (raw.granted_at as string | null) ?? null,
      accessExpiresAt: (raw.access_expires_at as string | null) ?? null,
    };
  } catch (e) {
    console.warn('[launch-access] claim threw:', (e as Error)?.message);
    return { ...FAILED_CLAIM, reason: 'unavailable' };
  }
}

/** How many users are inside an unexpired launch entitlement right now. */
export async function countActiveLaunchUsers(
  now: Date = new Date(),
  client: SupabaseClient = defaultServiceClient()
): Promise<number | null> {
  try {
    const { count, error } = await (client as any)
      .from('user_subscriptions')
      .select('user_id', { count: 'exact', head: true })
      .eq('source', 'global_launch_access')
      .gt('access_expires_at', now.toISOString());

    if (error) return null;
    return count ?? 0;
  } catch {
    return null;
  }
}

export interface LaunchAuditEntry {
  id: string;
  enabled: boolean;
  startAt: string;
  endAt: string;
  planIds: PlanId[];
  changedBy: string | null;
  changedAt: string;
}

export async function listLaunchAccessAudit(
  limit = 5,
  client: SupabaseClient = defaultServiceClient()
): Promise<LaunchAuditEntry[]> {
  try {
    const { data, error } = await (client as any)
      .from('launch_access_audit')
      .select('id, enabled, start_at, end_at, plan_ids, changed_by, changed_at')
      .order('changed_at', { ascending: false })
      .limit(limit);

    if (error || !Array.isArray(data)) return [];

    return data.map((row: any) => ({
      id: String(row.id),
      enabled: row.enabled === true,
      startAt: String(row.start_at ?? ''),
      endAt: String(row.end_at ?? ''),
      planIds: (Array.isArray(row.plan_ids) ? row.plan_ids : []) as PlanId[],
      changedBy: row.changed_by ?? null,
      changedAt: String(row.changed_at ?? ''),
    }));
  } catch {
    return [];
  }
}

/**
 * Persist a configuration change and append the audit record.
 *
 * `updated_by` / the audit row are the only places the admin identity is
 * written, and both come from the server-side session — never the body.
 */
export async function saveLaunchAccessConfig(
  input: LaunchAccessUpdate,
  changedBy: string | null,
  current: LaunchAccessConfig | null,
  client: SupabaseClient
): Promise<LaunchConfigRead> {
  const merged: LaunchAccessConfig = {
    enabled: input.enabled ?? current?.enabled ?? false,
    startAt: input.startAt ?? current?.startAt ?? new Date().toISOString(),
    endAt: input.endAt ?? current?.endAt ?? new Date().toISOString(),
    planIds: (input.planIds?.length ? input.planIds : current?.planIds ?? []) as PlanId[],
    updatedBy: changedBy,
    updatedAt: new Date().toISOString(),
  };

  const { error } = await (client as any)
    .from('launch_access_config')
    .upsert(
      {
        id: true,
        enabled: merged.enabled,
        start_at: merged.startAt,
        end_at: merged.endAt,
        plan_ids: merged.planIds,
        updated_by: changedBy,
      },
      { onConflict: 'id' }
    );

  if (error) {
    const code = String(error.code ?? '');
    if (isMissingSchemaCode(code)) return { available: false };
    console.error('[launch-access] config save failed:', code || error.message);
    throw new Error(error.message || 'Failed to save launch access configuration.');
  }

  await (client as any).from('launch_access_audit').insert({
    enabled: merged.enabled,
    start_at: merged.startAt,
    end_at: merged.endAt,
    plan_ids: merged.planIds,
    changed_by: changedBy,
  });

  return { available: true, config: merged };
}
