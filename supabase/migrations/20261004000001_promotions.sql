-- ============================================================================
-- PROMOTIONS — promo codes, server-authoritative redemption, usage analytics
-- ============================================================================
--
-- Purpose:
--   Administrators create promotion codes in the Admin Panel. A student
--   redeems a code during plan checkout. Every rule (discount, eligibility,
--   usage limit, validity window) is decided HERE, on the server, in one
--   transaction. The browser never supplies a discount, a final price, a
--   redemption count, or an eligibility verdict.
--
-- Design rules baked into the schema:
--   1. THE CODE NEVER ENCODES THE USAGE LIMIT. `code` is an opaque lookup
--      key. The redemption cap lives in the separate `max_redemptions`
--      column, so `ALPHACONNECT150` grants exactly as many uses as an admin
--      typed into the limit field — the trailing digits are cosmetic.
--   2. Discount values are range-constrained at the table level
--      (0 < value <= 100) so an out-of-range discount cannot be persisted by
--      any writer, including a direct SQL client.
--   3. The global usage cap is enforced by an ATOMIC conditional UPDATE
--      (`WHERE redemption_count < max_redemptions`), never by
--      SELECT-count -> check -> INSERT. Two concurrent redemptions of the
--      last remaining slot cannot both win: the row lock serialises them and
--      the loser matches zero rows.
--   4. `promotions.redemption_count <= max_redemptions` is a CHECK
--      constraint: even a buggy writer can never drive the counter past the cap.
--   5. Redemption records are immutable financial-ish rows. Amounts must
--      satisfy `discount + final = original` (enforced by CHECK) so analytics
--      derived from them are always arithmetically sound.
--   6. Repeat-redemption policy is EXPLICIT: `per_user_limit` on the
--      promotion, plus a `promotion_user_usage` counter row per
--      (promotion, user). The default of 1 means "once per user". Allowing
--      more is a deliberate admin choice, never an accident.
--
-- Security model (four layers, matching the ai_provider_configs precedent):
--   L1  RLS is enabled on every table. Student/client roles are REVOKEd.
--   L2  Policies grant admin-only writes; students may read ONLY their own
--       redemption rows. Clients can never insert/delete a redemption.
--   L3  All redemption logic runs inside SECURITY DEFINER functions that are
--       executable by `service_role` ONLY — revoked from PUBLIC, anon and
--       authenticated. A student cannot call redeem_promotion directly, only
--       the Next.js API route can.
--   L4  The API routes re-check requireAdmin()/requireAuth() server-side.
--       Hiding the UI is never the control.
--
-- Extensibility: `discount_type` is a registry column, not a hardcoded
-- boolean. Adding 'fixed_amount' or 'free_trial' means widening the CHECK
-- constraint and adding a branch in `promotion_assess` — the tables, the
-- admin UI, and the checkout flow do not need rewriting.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. promotions
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.promotions (
    id                UUID PRIMARY KEY DEFAULT gen_random_uuid(),

    -- Presentation (shown to the student once the code validates)
    name              TEXT NOT NULL
                      CHECK (char_length(btrim(name)) BETWEEN 1 AND 120),
    -- Opaque lookup key. Normalised on write by the API (upper + trim) and
    -- constrained here. It carries NO usage semantics whatsoever.
    code              TEXT NOT NULL
                      CHECK (code ~ '^[A-Z0-9][A-Z0-9_-]{2,31}$'),
    description       TEXT
                      CHECK (description IS NULL OR char_length(description) <= 500),

    -- Discount. `discount_type` is the registry key that selects the
    -- interpretation of `discount_value`.
    discount_type     TEXT NOT NULL DEFAULT 'percentage'
                      CHECK (discount_type IN ('percentage')),
    -- Percentage semantics: a value in (0, 100]. 100 is legal and means the
    -- final payable amount is 0 (see redeem_promotion). 0 and >100 are
    -- rejected by the database itself, not only by application code.
    discount_value    NUMERIC(6,2) NOT NULL
                      CHECK (discount_value > 0 AND discount_value <= 100),

    -- Plans this code may be applied to. Empty is rejected: a promotion that
    -- matches no plan can never do anything and is almost always a mistake.
    eligible_plans    TEXT[] NOT NULL
                      CHECK (cardinality(eligible_plans) > 0)
                      CHECK (eligible_plans <@ ARRAY['FREE','MAX','X-MAX','ULTRA MAX']::TEXT[]),

    -- ---- Usage accounting (separate from `code`, by design) ----
    -- NULL = unlimited.
    max_redemptions   INTEGER
                      CHECK (max_redemptions IS NULL OR max_redemptions > 0),
    -- Server-maintained. Only ever incremented by redeem_promotion.
    redemption_count  INTEGER NOT NULL DEFAULT 0
                      CHECK (redemption_count >= 0)
                      -- The cap can never be exceeded, whatever the caller does.
                      CHECK (max_redemptions IS NULL OR redemption_count <= max_redemptions),
    -- Explicit repeat-redemption policy. 1 (default) = one use per student.
    per_user_limit    INTEGER NOT NULL DEFAULT 1
                      CHECK (per_user_limit > 0),

    -- ---- Validity window ----
    starts_at         TIMESTAMPTZ NOT NULL,
    ends_at           TIMESTAMPTZ,
    CHECK (ends_at IS NULL OR ends_at > starts_at),

    -- Admin kill-switch. Independent of the validity window.
    is_active         BOOLEAN NOT NULL DEFAULT true,

    created_by        UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    created_at        TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at        TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Case-insensitive uniqueness: normalisation happens in the API, this index
-- makes a duplicate impossible even if a second writer disagrees on casing.
CREATE UNIQUE INDEX IF NOT EXISTS promotions_code_key
    ON public.promotions (code);

CREATE INDEX IF NOT EXISTS promotions_active_window_idx
    ON public.promotions (is_active, starts_at, ends_at);

CREATE INDEX IF NOT EXISTS promotions_created_at_idx
    ON public.promotions (created_at DESC);

DROP TRIGGER IF EXISTS trg_promotions_updated_at ON public.promotions;
CREATE TRIGGER trg_promotions_updated_at
    BEFORE UPDATE ON public.promotions
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ---------------------------------------------------------------------------
-- 2. promotion_redemptions — immutable record of every accepted redemption
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.promotion_redemptions (
    id                      UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    promotion_id            UUID NOT NULL
                            REFERENCES public.promotions(id) ON DELETE RESTRICT,
    user_id                 UUID NOT NULL
                            REFERENCES public.profiles(id) ON DELETE CASCADE,

    -- What was bought, and at what price. Discount fields are a SNAPSHOT of
    -- the promotion at redemption time, so later edits to a promotion never
    -- rewrite historical revenue figures.
    plan                    TEXT NOT NULL
                            CHECK (plan IN ('FREE','MAX','X-MAX','ULTRA MAX')),
    billing_period          TEXT NOT NULL
                            CHECK (billing_period IN ('monthly','3months','yearly')),
    discount_type           TEXT NOT NULL,
    discount_value          NUMERIC(6,2) NOT NULL
                            CHECK (discount_value > 0 AND discount_value <= 100),

    -- All amounts in integer minor units (DH * 100). No floats anywhere.
    original_amount_cents   INTEGER NOT NULL CHECK (original_amount_cents >= 0),
    discount_amount_cents   INTEGER NOT NULL CHECK (discount_amount_cents >= 0),
    final_amount_cents      INTEGER NOT NULL CHECK (final_amount_cents >= 0),
    -- Server's verdict on whether this redemption needed a payment method.
    requires_payment        BOOLEAN NOT NULL,

    status                  TEXT NOT NULL DEFAULT 'applied'
                            CHECK (status IN ('applied','revoked')),
    redeemed_at             TIMESTAMPTZ NOT NULL DEFAULT now(),

    -- The arithmetic behind every analytics figure must hold at the row level.
    CONSTRAINT promotion_redemptions_amounts_balance
        CHECK (discount_amount_cents + final_amount_cents = original_amount_cents)
);

CREATE INDEX IF NOT EXISTS promotion_redemptions_promotion_idx
    ON public.promotion_redemptions (promotion_id, redeemed_at DESC);

CREATE INDEX IF NOT EXISTS promotion_redemptions_user_idx
    ON public.promotion_redemptions (user_id, redeemed_at DESC);

-- NOTE: there is deliberately NO unique index on (promotion_id, user_id) here.
-- A partial index predicate cannot reference another table's per_user_limit, so
-- any such index would apply to every promotion and abort the SECOND
-- redemption of a promotion that legitimately allows repeats
-- (per_user_limit > 1) with a 23505 unique violation.
--
-- Duplicate prevention is handled where it can actually honour that policy:
-- promotion_user_usage is bumped with an atomic conditional UPDATE inside
-- redeem_promotion (see below), which enforces per_user_limit == 1 and
-- per_user_limit > 1 equally well. That counter is authoritative because the
-- table grants clients no INSERT/UPDATE/DELETE and redeem_promotion is
-- executable only by service_role.

-- ---------------------------------------------------------------------------
-- 3. promotion_user_usage — per-user counter backing `per_user_limit`
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.promotion_user_usage (
    promotion_id        UUID NOT NULL
                        REFERENCES public.promotions(id) ON DELETE CASCADE,
    user_id             UUID NOT NULL
                        REFERENCES public.profiles(id) ON DELETE CASCADE,
    redemption_count    INTEGER NOT NULL DEFAULT 0 CHECK (redemption_count >= 0),
    first_redeemed_at   TIMESTAMPTZ,
    last_redeemed_at    TIMESTAMPTZ,
    PRIMARY KEY (promotion_id, user_id)
);

-- ---------------------------------------------------------------------------
-- 4. promotion_assess() — the single source of truth for "may this be used?"
-- ---------------------------------------------------------------------------
-- Pure read. Performs checks 1-8 of the validation contract and computes the
-- quote. It MUTATES NOTHING, so it is safe to call from the checkout preview.
-- Both evaluate_promotion() and redeem_promotion() delegate here, which is
-- what guarantees a preview can never disagree with the redemption it
-- precedes.
--
-- `reason` is a stable machine token, safe to branch on and to map to a
-- user-facing message:
--   not_found | inactive | not_started | expired | plan_not_eligible
--   | invalid_discount | already_redeemed | exhausted | payment_required
--
-- Composite twin of promotion_assess()'s RETURNS TABLE row. PostgreSQL
-- resolves `X%ROWTYPE` against a relation or a composite type only — never a
-- function — so the wrapper functions below type their `v` variable against
-- this type and populate it with `SELECT * INTO v FROM promotion_assess(...)`.
-- Column order is identical to the RETURNS TABLE declaration, so the rows line
-- up positionally; promotion_assess() itself keeps its exact signature and
-- return shape, so every caller (routes and PostgREST) is unaffected.
DROP TYPE IF EXISTS public.promotion_assessment CASCADE;
CREATE TYPE public.promotion_assessment AS (
    ok                       BOOLEAN,
    reason                   TEXT,
    promotion_id             UUID,
    promotion_name           TEXT,
    discount_type            TEXT,
    discount_value           NUMERIC,
    original_amount_cents    INTEGER,
    discount_amount_cents    INTEGER,
    final_amount_cents       INTEGER,
    requires_payment         BOOLEAN,
    redemption_count         INTEGER,
    max_redemptions          INTEGER,
    user_redemption_count    INTEGER,
    per_user_limit           INTEGER
);

CREATE OR REPLACE FUNCTION public.promotion_assess(
    p_code                   TEXT,
    p_plan                   TEXT,
    p_billing_period         TEXT,
    p_original_amount_cents  INTEGER,
    p_user_id                UUID,
    p_now                    TIMESTAMPTZ DEFAULT now()
)
RETURNS TABLE (
    ok                       BOOLEAN,
    reason                   TEXT,
    promotion_id             UUID,
    promotion_name           TEXT,
    discount_type            TEXT,
    discount_value           NUMERIC,
    original_amount_cents    INTEGER,
    discount_amount_cents    INTEGER,
    final_amount_cents       INTEGER,
    requires_payment         BOOLEAN,
    redemption_count         INTEGER,
    max_redemptions          INTEGER,
    user_redemption_count    INTEGER,
    per_user_limit           INTEGER
)
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_promo          public.promotions%ROWTYPE;
    v_used           INTEGER := 0;
    v_discount_cents INTEGER;
    v_final_cents    INTEGER;
    v_user_used      INTEGER := 0;
    v_now_ts         TIMESTAMPTZ := COALESCE(p_now, now());
BEGIN
    -- 1. Promotion exists.
    SELECT * INTO v_promo
    FROM public.promotions
    WHERE code = upper(btrim(COALESCE(p_code, '')));

    IF NOT FOUND THEN
        RETURN QUERY SELECT false, 'not_found'::TEXT, NULL::UUID, NULL::TEXT,
            NULL::TEXT, NULL::NUMERIC, NULL::INTEGER, NULL::INTEGER,
            NULL::INTEGER, NULL::BOOLEAN, NULL::INTEGER, NULL::INTEGER,
            NULL::INTEGER, NULL::INTEGER;
        RETURN;
    END IF;

    -- 2. Promotion is active (admin kill-switch).
    IF NOT v_promo.is_active THEN
        RETURN QUERY SELECT false, 'inactive'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            NULL::INTEGER, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- 3. Current time is inside the validity window (start inclusive,
    --    end EXCLUSIVE so back-to-back promotions cannot both match).
    IF v_now_ts < v_promo.starts_at THEN
        RETURN QUERY SELECT false, 'not_started'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            NULL::INTEGER, v_promo.per_user_limit;
        RETURN;
    END IF;

    IF v_promo.ends_at IS NOT NULL AND v_now_ts >= v_promo.ends_at THEN
        RETURN QUERY SELECT false, 'expired'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            NULL::INTEGER, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- 4. Requested plan is eligible.
    IF NOT (p_plan = ANY (v_promo.eligible_plans)) THEN
        RETURN QUERY SELECT false, 'plan_not_eligible'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            NULL::INTEGER, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- 5. Discount is itself valid. The CHECK constraint already guarantees
    --    this for any row that exists; re-asserting here means a promotion
    --    can never be applied with a nonsensical discount even if the table
    --    were ever altered out from under us.
    IF v_promo.discount_value <= 0 OR v_promo.discount_value > 100 THEN
        RETURN QUERY SELECT false, 'invalid_discount'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            NULL::INTEGER, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- Already-used count for this user (advisory here; the authoritative
    -- atomic check happens in redeem_promotion).
    IF p_user_id IS NOT NULL THEN
        SELECT COALESCE(u.redemption_count, 0) INTO v_user_used
        FROM public.promotion_user_usage u
        WHERE u.promotion_id = v_promo.id AND u.user_id = p_user_id;
    END IF;

    -- 6. This user has not exhausted their own allowance.
    IF v_user_used >= v_promo.per_user_limit THEN
        RETURN QUERY SELECT false, 'already_redeemed'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            v_user_used, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- 7. Global cap not reached. `redemption_count` is maintained
    --    transactionally by redeem_promotion, so this read is accurate.
    IF v_promo.max_redemptions IS NOT NULL
       AND v_promo.redemption_count >= v_promo.max_redemptions THEN
        RETURN QUERY SELECT false, 'exhausted'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            NULL::INTEGER, NULL::INTEGER, NULL::INTEGER, NULL::BOOLEAN,
            v_promo.redemption_count, v_promo.max_redemptions,
            v_user_used, v_promo.per_user_limit;
        RETURN;
    END IF;

    -- ---- Quote: integer arithmetic only ----
    -- percentage: discount = round(original * value / 100), clamped so the
    -- final amount can never go negative. 100% yields final = 0.
    v_discount_cents := LEAST(
        p_original_amount_cents,
        ROUND(p_original_amount_cents * v_promo.discount_value / 100.0)
    );
    v_final_cents := p_original_amount_cents - v_discount_cents;

    IF v_final_cents < 0 THEN
        v_final_cents := 0;
    END IF;

    -- The server decides whether a payment method is needed. A fully
    -- discounted (100%) promotion yields final = 0 and therefore no
    -- payment collection — never a client-side bypass.
    IF v_final_cents > 0 THEN
        RETURN QUERY SELECT false, 'payment_required'::TEXT, v_promo.id, v_promo.name,
            v_promo.discount_type, v_promo.discount_value,
            p_original_amount_cents, v_discount_cents, v_final_cents, true,
            v_promo.redemption_count, v_promo.max_redemptions,
            v_user_used, v_promo.per_user_limit;
        RETURN;
    END IF;

    RETURN QUERY SELECT true, NULL::TEXT, v_promo.id, v_promo.name,
        v_promo.discount_type, v_promo.discount_value,
        p_original_amount_cents, v_discount_cents, v_final_cents, false,
        v_promo.redemption_count, v_promo.max_redemptions,
        v_user_used, v_promo.per_user_limit;
END;
$$;

-- ---------------------------------------------------------------------------
-- 5. evaluate_promotion() — non-mutating preview for the checkout screen
-- ---------------------------------------------------------------------------
-- Returns the server's quote for a code without consuming anything. Used by
-- POST /api/promotions/validate.
CREATE OR REPLACE FUNCTION public.evaluate_promotion(
    p_code                   TEXT,
    p_plan                   TEXT,
    p_billing_period         TEXT,
    p_original_amount_cents  INTEGER,
    p_user_id                UUID,
    p_now                    TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v public.promotion_assessment;
BEGIN
    SELECT * INTO v
    FROM public.promotion_assess(
        p_code, p_plan, p_billing_period, p_original_amount_cents, p_user_id, p_now
    );

    RETURN jsonb_build_object(
        'ok', v.ok,
        'reason', v.reason,
        'promotionId', v.promotion_id,
        'promotionName', v.promotion_name,
        'discountType', v.discount_type,
        'discountValue', v.discount_value,
        'originalAmountCents', v.original_amount_cents,
        'discountAmountCents', v.discount_amount_cents,
        'finalAmountCents', v.final_amount_cents,
        'requiresPayment', v.requires_payment,
        'redemptionCount', v.redemption_count,
        'maxRedemptions', v.max_redemptions,
        'userRedemptionCount', v.user_redemption_count,
        'perUserLimit', v.per_user_limit
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 6. redeem_promotion() — the atomic, server-authoritative redemption
-- ---------------------------------------------------------------------------
-- Runs as ONE transaction (Postgres wraps the function body implicitly), so
-- the two usage counters, the redemption record and the entitlement write
-- either all land or none do.
--
-- Concurrency: the global cap is claimed with a conditional UPDATE
--     UPDATE ... SET redemption_count = redemption_count + 1
--      WHERE id = ... AND (max_redemptions IS NULL
--                          OR redemption_count < max_redemptions)
-- A conditional UPDATE takes a row lock and re-evaluates the predicate after
-- the lock is granted (READ COMMITTED re-check), so when two transactions
-- race for the final slot exactly one matches a row. There is no
-- count-then-insert window.
--
-- Any failure after a counter has been bumped raises, which rolls the whole
-- function back — a partially consumed slot is not representable.
--
-- p_original_amount_cents is the only money input, and it is supplied by the
-- server from the authoritative plan price table (src/lib/plans/config.ts).
-- The caller cannot influence the discount or the final amount: both are
-- recomputed here from promotions.discount_value.
CREATE OR REPLACE FUNCTION public.redeem_promotion(
    p_code                   TEXT,
    p_plan                   TEXT,
    p_billing_period         TEXT,
    p_original_amount_cents  INTEGER,
    p_user_id                UUID,
    p_now                    TIMESTAMPTZ DEFAULT now()
)
RETURNS JSONB
LANGUAGE plpgsql
VOLATILE
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v               public.promotion_assessment;
    v_user_count    INTEGER;
    v_global_count  INTEGER;
    v_redemption_id UUID;
    v_existing_plan TEXT;
    -- Mirrors PLAN_RANK in src/lib/plans/config.ts. Position == rank.
    v_plan_order    CONSTANT TEXT[] := ARRAY['FREE','MAX','X-MAX','ULTRA MAX'];
BEGIN
    IF p_user_id IS NULL THEN
        RAISE EXCEPTION 'promotion_user_required' USING ERRCODE = 'P0001';
    END IF;

    IF p_plan IS NULL OR NOT (p_plan = ANY (v_plan_order)) THEN
        RAISE EXCEPTION 'promotion_invalid_plan' USING ERRCODE = 'P0001';
    END IF;

    IF p_billing_period IS NOT NULL
       AND p_billing_period NOT IN ('monthly','3months','yearly') THEN
        RAISE EXCEPTION 'promotion_invalid_billing_period' USING ERRCODE = 'P0001';
    END IF;

    IF p_original_amount_cents IS NULL OR p_original_amount_cents < 0 THEN
        RAISE EXCEPTION 'promotion_invalid_amount' USING ERRCODE = 'P0001';
    END IF;

    -- ---- Steps 1-8: reuse the exact validation the preview used. ----
    SELECT * INTO v
    FROM public.promotion_assess(
        p_code, p_plan, p_billing_period, p_original_amount_cents, p_user_id, p_now
    );

    -- A quote that still needs money cannot be redeemed here. Charging is a
    -- separate, provider-bound step that must settle BEFORE this function is
    -- called; this refuses to hand out an unpaid entitlement.
    IF v.reason = 'payment_required' THEN
        RETURN jsonb_build_object(
            'ok', false,
            'reason', 'payment_required',
            'promotionId', v.promotion_id,
            'promotionName', v.promotion_name,
            'originalAmountCents', v.original_amount_cents,
            'discountAmountCents', v.discount_amount_cents,
            'finalAmountCents', v.final_amount_cents,
            'requiresPayment', true
        );
    END IF;

    IF NOT v.ok THEN
        RETURN jsonb_build_object(
            'ok', false,
            'reason', v.reason,
            'promotionId', v.promotion_id,
            'promotionName', v.promotion_name,
            'discountType', v.discount_type,
            'discountValue', v.discount_value,
            'redemptionCount', v.redemption_count,
            'maxRedemptions', v.max_redemptions,
            'userRedemptionCount', v.user_redemption_count,
            'perUserLimit', v.per_user_limit
        );
    END IF;

    -- ---- Claim the per-user allowance (atomic). ----
    -- The ON CONFLICT DO UPDATE ... WHERE re-checks the predicate under the
    -- row lock, so concurrent repeats by the same user cannot both pass.
    INSERT INTO public.promotion_user_usage AS u
        (promotion_id, user_id, redemption_count, first_redeemed_at, last_redeemed_at)
    VALUES (v.promotion_id, p_user_id, 1, COALESCE(p_now, now()), COALESCE(p_now, now()))
    ON CONFLICT (promotion_id, user_id) DO UPDATE
        SET redemption_count = u.redemption_count + 1,
            last_redeemed_at  = COALESCE(p_now, now())
        WHERE u.redemption_count < (
            SELECT per_user_limit FROM public.promotions WHERE id = v.promotion_id
        )
    RETURNING u.redemption_count INTO v_user_count;

    IF v_user_count IS NULL THEN
        RAISE EXCEPTION 'promotion_already_redeemed' USING ERRCODE = 'P0001';
    END IF;

    -- ---- Claim the global allowance (atomic, concurrency-safe). ----
    UPDATE public.promotions
       SET redemption_count = redemption_count + 1,
           updated_at = COALESCE(p_now, now())
     WHERE id = v.promotion_id
       AND (max_redemptions IS NULL OR redemption_count < max_redemptions)
    RETURNING redemption_count INTO v_global_count;

    IF v_global_count IS NULL THEN
        -- Lost the race for the last slot. Raising rolls back the per-user
        -- bump above, so the failed attempt consumes nothing.
        RAISE EXCEPTION 'promotion_exhausted' USING ERRCODE = 'P0001';
    END IF;

    -- ---- Record the redemption (amounts satisfy the balancing CHECK). ----
    INSERT INTO public.promotion_redemptions (
        promotion_id, user_id, plan, billing_period,
        discount_type, discount_value,
        original_amount_cents, discount_amount_cents, final_amount_cents,
        requires_payment, status, redeemed_at
    ) VALUES (
        v.promotion_id, p_user_id, p_plan,
        COALESCE(p_billing_period, 'monthly'),
        v.discount_type, v.discount_value,
        v.original_amount_cents, v.discount_amount_cents, v.final_amount_cents,
        v.requires_payment, 'applied', COALESCE(p_now, now())
    )
    RETURNING id INTO v_redemption_id;

    -- ---- Activate the entitlement, same transaction. ----
    -- Never downgrade: applying a MAX code to someone already on ULTRA MAX
    -- must not strip their higher plan.
    SELECT plan INTO v_existing_plan
    FROM public.user_subscriptions
    WHERE user_id = p_user_id;

    IF v_existing_plan IS NULL
       OR COALESCE(
            array_position(v_plan_order, p_plan),
            0
          ) > COALESCE(array_position(v_plan_order, v_existing_plan), 0) THEN
        INSERT INTO public.user_subscriptions (
            user_id, plan, billing_period, status, created_at, updated_at
        ) VALUES (
            p_user_id, p_plan, COALESCE(p_billing_period, 'monthly'),
            'active', COALESCE(p_now, now()), COALESCE(p_now, now())
        )
        ON CONFLICT (user_id) DO UPDATE
            SET plan           = EXCLUDED.plan,
                billing_period = EXCLUDED.billing_period,
                status         = 'active',
                updated_at     = COALESCE(p_now, now());
    END IF;

    RETURN jsonb_build_object(
        'ok', true,
        'reason', NULL,
        'redemptionId', v_redemption_id,
        'promotionId', v.promotion_id,
        'promotionName', v.promotion_name,
        'discountType', v.discount_type,
        'discountValue', v.discount_value,
        'plan', p_plan,
        'billingPeriod', COALESCE(p_billing_period, 'monthly'),
        'originalAmountCents', v.original_amount_cents,
        'discountAmountCents', v.discount_amount_cents,
        'finalAmountCents', v.final_amount_cents,
        -- Server-determined: false means the checkout must NOT collect a card.
        'requiresPayment', false,
        'redemptionCount', v_global_count,
        'maxRedemptions', (SELECT max_redemptions FROM public.promotions WHERE id = v.promotion_id),
        'userRedemptionCount', v_user_count,
        'perUserLimit', v.per_user_limit,
        'redeemedAt', COALESCE(p_now, now())
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 7. admin_promotion_analytics() — server-derived usage & revenue figures
-- ---------------------------------------------------------------------------
-- Every number here is computed from promotion_redemptions. Nothing is
-- estimated, rounded up for looks, or supplied by the caller.
CREATE OR REPLACE FUNCTION public.admin_promotion_analytics()
RETURNS JSONB
LANGUAGE plpgsql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Insufficient permissions: admin required'
            USING ERRCODE = '42501';
    END IF;

    RETURN jsonb_build_object(
        'promotions', (
            SELECT COALESCE(jsonb_agg(row_to_json(t) ORDER BY t.created_at DESC), '[]'::jsonb)
            FROM (
                SELECT
                    p.id,
                    p.name,
                    p.code,
                    p.description,
                    p.discount_type,
                    p.discount_value,
                    p.eligible_plans,
                    p.max_redemptions,
                    p.redemption_count,
                    p.per_user_limit,
                    p.starts_at,
                    p.ends_at,
                    p.is_active,
                    p.created_at,
                    (SELECT COUNT(*)::INT FROM public.promotion_redemptions r
                      WHERE r.promotion_id = p.id AND r.status = 'applied')  AS applied_redemptions,
                    (SELECT COALESCE(SUM(r.original_amount_cents), 0)::BIGINT FROM public.promotion_redemptions r
                      WHERE r.promotion_id = p.id AND r.status = 'applied')    AS original_revenue_cents,
                    (SELECT COALESCE(SUM(r.discount_amount_cents), 0)::BIGINT FROM public.promotion_redemptions r
                      WHERE r.promotion_id = p.id AND r.status = 'applied')    AS amount_discounted_cents,
                    (SELECT COALESCE(SUM(r.final_amount_cents), 0)::BIGINT FROM public.promotion_redemptions r
                      WHERE r.promotion_id = p.id AND r.status = 'applied')    AS discounted_revenue_cents
                FROM public.promotions p
            ) t
        ),
        'totals', (
            SELECT jsonb_build_object(
                'promotionCount',   (SELECT COUNT(*)::INT FROM public.promotions),
                'redemptionCount',  (SELECT COUNT(*)::INT FROM public.promotion_redemptions WHERE status = 'applied'),
                'originalRevenueCents',   (SELECT COALESCE(SUM(original_amount_cents), 0)::BIGINT FROM public.promotion_redemptions WHERE status = 'applied'),
                'amountDiscountedCents',  (SELECT COALESCE(SUM(discount_amount_cents), 0)::BIGINT FROM public.promotion_redemptions WHERE status = 'applied'),
                'discountedRevenueCents', (SELECT COALESCE(SUM(final_amount_cents), 0)::BIGINT FROM public.promotion_redemptions WHERE status = 'applied')
            )
        )
    );
END;
$$;

-- ---------------------------------------------------------------------------
-- 8. RLS — admin-only writes, own-rows-only student reads
-- ---------------------------------------------------------------------------

-- --- promotions: admin-only, in every direction ---
ALTER TABLE public.promotions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promotions FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "promotions_select_admin" ON public.promotions;
CREATE POLICY "promotions_select_admin"
    ON public.promotions FOR SELECT TO authenticated
    USING (public.is_admin());

DROP POLICY IF EXISTS "promotions_insert_admin" ON public.promotions;
CREATE POLICY "promotions_insert_admin"
    ON public.promotions FOR INSERT TO authenticated
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "promotions_update_admin" ON public.promotions;
CREATE POLICY "promotions_update_admin"
    ON public.promotions FOR UPDATE TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS "promotions_delete_admin" ON public.promotions;
CREATE POLICY "promotions_delete_admin"
    ON public.promotions FOR DELETE TO authenticated
    USING (public.is_admin());

-- Grant only so the admin policies can be evaluated. Non-admins still get
-- zero rows and denied writes.
GRANT SELECT, INSERT, UPDATE, DELETE ON public.promotions TO authenticated;

-- --- promotion_redemptions: read-only for clients ---
ALTER TABLE public.promotion_redemptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promotion_redemptions FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "promotion_redemptions_select_own" ON public.promotion_redemptions;
CREATE POLICY "promotion_redemptions_select_own"
    ON public.promotion_redemptions FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

-- No INSERT/UPDATE/DELETE policies and no DML grants exist: a redemption can
-- only ever be written by redeem_promotion(). "Unauthorized redemption
-- manipulation" is impossible at the database layer, not merely filtered.
GRANT SELECT ON public.promotion_redemptions TO authenticated;

-- --- promotion_user_usage: internal accounting, admin read only ---
ALTER TABLE public.promotion_user_usage ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.promotion_user_usage FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "promotion_user_usage_select_admin" ON public.promotion_user_usage;
CREATE POLICY "promotion_user_usage_select_admin"
    ON public.promotion_user_usage FOR SELECT TO authenticated
    USING (public.is_admin());

GRANT SELECT ON public.promotion_user_usage TO authenticated;

-- ---------------------------------------------------------------------------
-- 9. Function grants — redemption logic is service_role-only
-- ---------------------------------------------------------------------------
-- Revoked from PUBLIC, anon AND authenticated. A student cannot invoke
-- redeem_promotion directly against PostgREST; only the Next.js API route
-- (which holds the service key and re-validates) can.
REVOKE ALL ON FUNCTION public.promotion_assess(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ)        FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.evaluate_promotion(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ)      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.redeem_promotion(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ)       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.admin_promotion_analytics()                                             FROM PUBLIC, anon;

-- The admin analytics read is reachable by signed-in admins only; the
-- function itself re-checks is_admin() and raises 42501 otherwise.
GRANT EXECUTE ON FUNCTION public.admin_promotion_analytics() TO authenticated;

-- service_role already holds broad EXECUTE rights in Supabase; grant
-- explicitly so the intent is documented rather than assumed.
GRANT EXECUTE ON FUNCTION public.promotion_assess(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ)   TO service_role;
GRANT EXECUTE ON FUNCTION public.evaluate_promotion(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ) TO service_role;
GRANT EXECUTE ON FUNCTION public.redeem_promotion(TEXT, TEXT, TEXT, INTEGER, UUID, TIMESTAMPTZ)  TO service_role;

-- PostgREST schema cache reload (mirrors other migrations)
NOTIFY pgrst, 'reload schema';

COMMIT;
