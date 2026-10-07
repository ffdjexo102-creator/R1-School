-- =============================================================================
-- Global Free Launch Access
-- =============================================================================
-- A server-authoritative, admin-configurable launch window during which the
-- selected paid plans can be activated for 0 MAD with no payment method.
--
-- Design constraints:
--   * Normal plan prices are untouched — PLANS in src/lib/plans/config.ts and
--     the existing payment/promotion enforcement stay exactly as they are.
--   * This is an override layer, not a new pricing system: `claim_launch_access`
--     is the ONLY path it opens, and it re-checks enabled / window / plan /
--     eligibility on the server before it writes anything.
--   * Grants carry an explicit `access_expires_at` so lapsing is automatic and
--     does not depend on anyone remembering to turn the switch back off.
--   * Nothing here deletes or rewrites subscription history or redemption
--     records; the only row it may touch is the caller's own
--     `user_subscriptions` row, via an idempotent upsert.
--
-- Precedence: launch access only overrides payment while its server-side
-- conditions are valid (enabled AND start_at <= now < end_at AND requested
-- plan is included AND the caller is eligible). Outside that window the
-- request falls through to the pre-existing 402 payment_required path, and
-- promotion redemptions keep their own independent server-side assessment.
-- =============================================================================

-- ---------------------------------------------------------------------------
-- 1. Configuration (singleton row)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.launch_access_config (
  id          BOOLEAN PRIMARY KEY DEFAULT TRUE CHECK (id),
  enabled     BOOLEAN      NOT NULL DEFAULT FALSE,
  start_at    TIMESTAMPTZ  NOT NULL DEFAULT now(),
  end_at      TIMESTAMPTZ  NOT NULL DEFAULT (now() + INTERVAL '21 days'),
  plan_ids    TEXT[]       NOT NULL DEFAULT ARRAY['MAX', 'X-MAX', 'ULTRA MAX'],
  updated_by  UUID         REFERENCES auth.users (id) ON DELETE SET NULL,
  created_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  updated_at  TIMESTAMPTZ  NOT NULL DEFAULT now(),
  CONSTRAINT launch_access_window_ck CHECK (end_at > start_at),
  CONSTRAINT launch_access_plans_ck  CHECK (
    cardinality(plan_ids) > 0
    AND plan_ids <@ ARRAY['MAX', 'X-MAX', 'ULTRA MAX']
  )
);

COMMENT ON TABLE public.launch_access_config IS
  'Singleton configuration for the Global Free Launch Access override. Never read by the client: the checkout decision is re-derived server-side on every request.';

-- Default row: OFF, 21-day window starting now. Idempotent so re-running the
-- migration never clobbers an admin's saved configuration.
INSERT INTO public.launch_access_config (id, enabled, start_at, end_at)
VALUES (TRUE, FALSE, now(), now() + INTERVAL '21 days')
ON CONFLICT (id) DO NOTHING;

DROP TRIGGER IF EXISTS trg_launch_access_config_updated_at ON public.launch_access_config;
CREATE TRIGGER trg_launch_access_config_updated_at
  BEFORE UPDATE ON public.launch_access_config
  FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

ALTER TABLE public.launch_access_config ENABLE ROW LEVEL SECURITY;

-- Read/write are admin-only. Nothing in this table is secret, but keeping the
-- row out of the client's hands is what makes "the client cannot grant itself
-- free access" true by construction.
DROP POLICY IF EXISTS launch_access_select_admin ON public.launch_access_config;
CREATE POLICY launch_access_select_admin
  ON public.launch_access_config FOR SELECT
  TO authenticated
  USING (public.is_admin ());

DROP POLICY IF EXISTS launch_access_update_admin ON public.launch_access_config;
CREATE POLICY launch_access_update_admin
  ON public.launch_access_config FOR UPDATE
  TO authenticated
  USING (public.is_admin ())
  WITH CHECK (public.is_admin ());

DROP POLICY IF EXISTS launch_access_insert_admin ON public.launch_access_config;
CREATE POLICY launch_access_insert_admin
  ON public.launch_access_config FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin ());

REVOKE ALL ON public.launch_access_config FROM anon;
GRANT SELECT, UPDATE ON public.launch_access_config TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. Entitlement provenance on user_subscriptions
-- ---------------------------------------------------------------------------
-- Existing columns are untouched; these three are nullable so every row
-- written before this migration keeps meaning exactly what it meant.
--   source            who granted it: 'global_launch_access' | 'promotion' | null (payment/legacy)
--   granted_at        when this entitlement was written
--   access_expires_at when a launch entitlement stops conferring paid access
ALTER TABLE public.user_subscriptions
  ADD COLUMN IF NOT EXISTS source            TEXT,
  ADD COLUMN IF NOT EXISTS granted_at        TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS access_expires_at TIMESTAMPTZ;

ALTER TABLE public.user_subscriptions
  DROP CONSTRAINT IF EXISTS user_subscriptions_source_ck;
ALTER TABLE public.user_subscriptions
  ADD CONSTRAINT user_subscriptions_source_ck
  CHECK (source IS NULL OR source IN ('global_launch_access', 'promotion'));

-- Supports the admin "users currently on launch access" count and the
-- expiry sweep, without scanning the whole table.
CREATE INDEX IF NOT EXISTS idx_user_subscriptions_launch_access
  ON public.user_subscriptions (access_expires_at)
  WHERE source = 'global_launch_access';

COMMENT ON COLUMN public.user_subscriptions.source IS
  'Provenance of the entitlement. NULL means a legacy/payment/promotion write that does not track provenance; never updated retroactively.';
COMMENT ON COLUMN public.user_subscriptions.access_expires_at IS
  'For launch entitlements: the instant paid access lapses. Set from launch_access_config.end_at by claim_launch_access() only — never from client input, never extended by the user.';

-- ---------------------------------------------------------------------------
-- 3. Audit trail — who enabled, disabled or reconfigured the launch window
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.launch_access_audit (
  id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  enabled    BOOLEAN      NOT NULL,
  start_at   TIMESTAMPTZ  NOT NULL,
  end_at     TIMESTAMPTZ  NOT NULL,
  plan_ids   TEXT[]       NOT NULL,
  changed_by UUID         REFERENCES auth.users (id) ON DELETE SET NULL,
  changed_at TIMESTAMPTZ  NOT NULL DEFAULT now()
);

COMMENT ON TABLE public.launch_access_audit IS
  'Append-only record of every Launch Access configuration change, including the admin who made it.';

ALTER TABLE public.launch_access_audit ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS launch_access_audit_select_admin ON public.launch_access_audit;
CREATE POLICY launch_access_audit_select_admin
  ON public.launch_access_audit FOR SELECT
  TO authenticated
  USING (public.is_admin ());

DROP POLICY IF EXISTS launch_access_audit_insert_admin ON public.launch_access_audit;
CREATE POLICY launch_access_audit_insert_admin
  ON public.launch_access_audit FOR INSERT
  TO authenticated
  WITH CHECK (public.is_admin ());

REVOKE ALL ON public.launch_access_audit FROM anon;
GRANT SELECT ON public.launch_access_audit TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. claim_launch_access() — the single write path
-- ---------------------------------------------------------------------------
-- Every condition is evaluated here, in one transaction, with server time:
--   enabled, start_at <= now < end_at, plan included, caller eligible.
-- The client supplies nothing but its identity, the plan and the billing
-- period; prices, `requiresPayment`, expiry and launch state are all derived.
--
-- Concurrency: a transaction-scoped advisory lock serialises claims per user
-- (two parallel clicks cannot both insert), and the row lock plus the PK
-- upsert make a repeat claim idempotent — `granted_at` and `access_expires_at`
-- are deliberately left alone when the same grant already exists.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.claim_launch_access(
  p_user_id        UUID,
  p_plan           TEXT,
  p_billing_period TEXT DEFAULT 'monthly',
  p_now            TIMESTAMPTZ DEFAULT now()
) RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  cfg          public.launch_access_config%ROWTYPE;
  sub          public.user_subscriptions%ROWTYPE;
  v_period     TEXT;
BEGIN
  IF p_user_id IS NULL THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'not_eligible');
  END IF;

  -- Serialise concurrent claims for the same user (no-row upserts would
  -- otherwise not block on each other).
  PERFORM pg_advisory_xact_lock(hashtextextended('launch_access:' || p_user_id::text, 42));

  -- Eligibility: an authenticated caller must actually exist as a profile.
  IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_user_id) THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'not_eligible');
  END IF;

  SELECT * INTO cfg FROM public.launch_access_config WHERE id = TRUE;
  IF NOT FOUND THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'disabled');
  END IF;

  IF COALESCE(cfg.enabled, FALSE) IS NOT TRUE THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'disabled');
  END IF;

  IF p_now < cfg.start_at THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'not_started');
  END IF;

  IF p_now >= cfg.end_at THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'expired');
  END IF;

  IF p_plan IS NULL OR p_plan = 'FREE' OR NOT (p_plan = ANY (cfg.plan_ids)) THEN
    RETURN jsonb_build_object('ok', FALSE, 'reason', 'plan_not_included');
  END IF;

  v_period := CASE WHEN p_billing_period IN ('monthly', '3months', 'yearly')
                   THEN p_billing_period ELSE 'monthly' END;

  SELECT * INTO sub FROM public.user_subscriptions WHERE user_id = p_user_id FOR UPDATE;

  -- Eligibility: never overwrite or downgrade an entitlement that came from
  -- somewhere else (payment or a promotion code).
  IF FOUND
     AND sub.status = 'active'
     AND COALESCE(sub.plan, 'FREE') <> 'FREE'
     AND COALESCE(sub.source, '') <> 'global_launch_access' THEN
    RETURN jsonb_build_object(
      'ok', FALSE, 'reason', 'already_entitled', 'plan', sub.plan
    );
  END IF;

  -- Idempotent repeat claim inside a still-open window: same plan, same
  -- grant. Return it unchanged so the caller cannot push its own expiry out.
  IF FOUND
     AND sub.status = 'active'
     AND sub.source = 'global_launch_access'
     AND sub.plan = p_plan
     AND sub.access_expires_at IS NOT NULL
     AND sub.access_expires_at > p_now THEN
    RETURN jsonb_build_object(
      'ok', TRUE, 'reason', 'already_granted', 'already_granted', TRUE,
      'plan', sub.plan,
      'billing_period', sub.billing_period,
      'source', sub.source,
      'granted_at', sub.granted_at,
      'access_expires_at', sub.access_expires_at
    );
  END IF;

  INSERT INTO public.user_subscriptions (
    user_id, plan, billing_period, status, source, granted_at, access_expires_at,
    created_at, updated_at
  ) VALUES (
    p_user_id, p_plan, v_period, 'active',
    'global_launch_access', p_now, cfg.end_at, now(), now()
  )
  ON CONFLICT (user_id) DO UPDATE SET
    plan             = EXCLUDED.plan,
    billing_period   = EXCLUDED.billing_period,
    status           = 'active',
    source           = 'global_launch_access',
    -- Preserve the original grant time when re-claiming an existing launch
    -- entitlement; only a genuinely new grant stamps a new granted_at.
    granted_at       = CASE
                          WHEN public.user_subscriptions.source = 'global_launch_access'
                               AND public.user_subscriptions.granted_at IS NOT NULL
                          THEN public.user_subscriptions.granted_at
                          ELSE EXCLUDED.granted_at
                        END,
    -- Always taken from the admin-managed window, never from the caller.
    access_expires_at = EXCLUDED.access_expires_at,
    updated_at       = now();

  RETURN jsonb_build_object(
    'ok', TRUE, 'reason', 'granted', 'already_granted', FALSE,
    'plan', p_plan,
    'billing_period', v_period,
    'source', 'global_launch_access',
    'granted_at', p_now,
    'access_expires_at', cfg.end_at
  );
END;
$$;

COMMENT ON FUNCTION public.claim_launch_access(UUID, TEXT, TEXT, TIMESTAMPTZ) IS
  'Server-authoritative Global Free Launch Access grant. Re-checks enabled/window/plan/eligibility, then upserts the caller''s own subscription row with source and access_expires_at. Touches no other table.';

-- Same audience as the promotion functions: server-side callers only.
REVOKE ALL ON FUNCTION public.claim_launch_access(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.claim_launch_access(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM anon;
REVOKE ALL ON FUNCTION public.claim_launch_access(UUID, TEXT, TEXT, TIMESTAMPTZ) FROM authenticated;
GRANT EXECUTE ON FUNCTION public.claim_launch_access(UUID, TEXT, TEXT, TIMESTAMPTZ)
  TO postgres, service_role;
