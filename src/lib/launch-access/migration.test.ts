import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';

/**
 * Structural regression guard for the Global Free Launch Access migration.
 *
 * The runtime behaviour is covered by the route and entitlement tests; this
 * pins the properties that would be invisible in a unit test but catastrophic
 * if they silently changed: RLS, the admin-only audit trail, the narrow grant
 * on the claim function, and the promise that nothing here rewrites payment
 * or promotion history.
 */

const ROOT = path.resolve(__dirname, '..', '..', '..');
const sql = readFileSync(
  path.join(ROOT, 'supabase', 'migrations', '20261006000001_launch_access.sql'),
  'utf8'
);

describe('launch access migration — data model', () => {
  it('creates the configuration singleton with the required fields', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.launch_access_config/i);
    for (const column of ['enabled', 'start_at', 'end_at', 'plan_ids', 'updated_by', 'created_at', 'updated_at']) {
      expect(sql).toMatch(new RegExp(`\\b${column}\\b`));
    }
    expect(sql).toMatch(/CHECK \(end_at > start_at\)/i);
  });

  it('ships disabled by default on a 21-day window and never clobbers a saved row', () => {
    expect(sql).toMatch(/VALUES \(TRUE, FALSE, now\(\), now\(\) \+ INTERVAL '21 days'\)/i);
    expect(sql).toMatch(/ON CONFLICT \(id\) DO NOTHING/i);
  });

  it('records provenance and expiry on the existing subscription row', () => {
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS source\s+TEXT/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS granted_at\s+TIMESTAMPTZ/i);
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS access_expires_at\s+TIMESTAMPTZ/i);
    expect(sql).toMatch(/source IN \('global_launch_access', 'promotion'\)/i);
    // The check must stay nullable: every pre-existing row keeps working.
    expect(sql).toMatch(/source IS NULL OR source IN/i);
  });

  it('creates an append-only audit table keyed to the admin who changed it', () => {
    expect(sql).toMatch(/CREATE TABLE IF NOT EXISTS public\.launch_access_audit/i);
    expect(sql).toMatch(/changed_by UUID/i);
    expect(sql).toMatch(/changed_at\s+TIMESTAMPTZ\s+NOT NULL DEFAULT now\(\)/i);
  });
});

describe('launch access migration — security', () => {
  it('enables RLS and restricts both tables to admins', () => {
    expect(sql).toMatch(/ALTER TABLE public\.launch_access_config ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/ALTER TABLE public\.launch_access_audit ENABLE ROW LEVEL SECURITY/i);
    expect(sql).toMatch(/USING \(public\.is_admin \(\)\)/gi);
    expect(sql).toMatch(/WITH CHECK \(public\.is_admin \(\)\)/gi);
    expect(sql).toMatch(/REVOKE ALL ON public\.launch_access_config FROM anon/i);
    expect(sql).toMatch(/REVOKE ALL ON public\.launch_access_audit FROM anon/i);
  });

  it('exposes the claim function to server callers only', () => {
    expect(sql).toMatch(/SECURITY DEFINER/i);
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.claim_launch_access\(UUID, TEXT, TEXT, TIMESTAMPTZ\) FROM anon/i
    );
    expect(sql).toMatch(
      /REVOKE ALL ON FUNCTION public\.claim_launch_access\(UUID, TEXT, TEXT, TIMESTAMPTZ\) FROM authenticated/i
    );
    expect(sql).toMatch(
      /GRANT EXECUTE ON FUNCTION public\.claim_launch_access\(UUID, TEXT, TEXT, TIMESTAMPTZ\)\s*\n?\s*TO postgres, service_role/i
    );
  });
});

describe('launch access migration — claim function', () => {
  it('re-derives every condition server-side before writing', () => {
    expect(sql).toMatch(/IF COALESCE\(cfg\.enabled, FALSE\) IS NOT TRUE THEN/i);
    expect(sql).toMatch(/IF p_now < cfg\.start_at THEN/i);
    expect(sql).toMatch(/IF p_now >= cfg\.end_at THEN/i);
    expect(sql).toMatch(/NOT \(p_plan = ANY \(cfg\.plan_ids\)\)/i);
    expect(sql).toMatch(/FROM public\.profiles WHERE id = p_user_id/i);
  });

  it('serialises and deduplicates concurrent claims for the same user', () => {
    expect(sql).toMatch(/pg_advisory_xact_lock/i);
    expect(sql).toMatch(/FOR UPDATE/i);
    expect(sql).toMatch(/ON CONFLICT \(user_id\) DO UPDATE/i);
    // granted_at is preserved on a repeat grant — no self-extension.
    expect(sql).toMatch(/WHEN public\.user_subscriptions\.source = 'global_launch_access'/i);
  });

  it('always derives access_expires_at from the admin window, never the caller', () => {
    expect(sql).toMatch(/'global_launch_access', p_now, cfg\.end_at, now\(\), now\(\)/i);
    expect(sql).toMatch(/access_expires_at = EXCLUDED\.access_expires_at/i);
    expect(sql).not.toMatch(/p_access_expires_at|p_expiry|p_expires/i);
  });

  it('never overwrites an entitlement that came from payment or a promotion', () => {
    expect(sql).toMatch(/COALESCE\(sub\.source, ''\) <> 'global_launch_access'/i);
    expect(sql).toMatch(/'already_entitled'/i);
  });
});

describe('launch access migration — history is untouchable', () => {
  it('never deletes or rewrites payment or promotion records', () => {
    expect(sql).not.toMatch(/DELETE\s+FROM/i);
    expect(sql).not.toMatch(/TRUNCATE/i);
    expect(sql).not.toMatch(/DROP\s+TABLE/i);
    expect(sql).not.toMatch(/promotion_redemptions\s*(,|\)|USING|SET|=\s*)/i);
    expect(sql).not.toMatch(/INSERT INTO public\.promotion_redemptions/i);
  });

  it('does not add destructive constraints to existing rows', () => {
    // Only the new, permissive source CHECK; no NOT NULL on new columns.
    expect(sql).toMatch(/ADD COLUMN IF NOT EXISTS source\s+TEXT[\s\S]{0,200}?ADD COLUMN IF NOT EXISTS granted_at\s+TIMESTAMPTZ/i);
    expect(sql).not.toMatch(/source\s+TEXT\s+NOT NULL/i);
    expect(sql).not.toMatch(/access_expires_at\s+TIMESTAMPTZ\s+NOT NULL/i);
  });

  it('keeps normal plan pricing out of the database entirely', () => {
    expect(sql).not.toMatch(/monthlyCents|monthly_cents|yearlyCents|price_cents/i);
    expect(sql).not.toMatch(/INSERT INTO public\.user_subscriptions[\s\S]*?'FREE'/i);
  });
});
