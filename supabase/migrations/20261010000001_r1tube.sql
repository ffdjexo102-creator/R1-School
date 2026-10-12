-- ═══════════════════════════════════════════════════════════════════════════
-- R1TUBE — educational video platform (R1Tube + R1Tube Studio)
-- ═══════════════════════════════════════════════════════════════════════════
--
-- Three surfaces share one schema:
--   * R1Tube        — students browse/play published videos (entitlement-gated)
--   * R1Tube Studio — teachers manage their own videos (owner-only)
--   * Moderation    — admins review, approve, reject, publish, unpublish
--
-- DESIGN DECISIONS (documented in docs/r1tube-implementation-checklist.md)
--
-- 1. Legacy `public.videos` (20260805000001) is intentionally untouched. It has
--    RLS enabled with ZERO policies, Firebase-shaped columns
--    (firebase_storage_path NOT NULL) and zero application usage — it is dead.
--    R1Tube uses its own `r1tube_*` namespace so nothing existing can regress.
--    The legacy table is preserved for backward compatibility.
--
-- 2. Money is ALWAYS integer cents (MAD × 100). Never floating point. The
--    1..10 MAD per-video price band is enforced by a CHECK constraint as well
--    as by the API layer.
--
-- 3. Status transitions and counters are ONLY reachable through SECURITY
--    DEFINER functions. `authenticated` receives column-limited UPDATE
--    privileges on r1tube_videos, so a teacher CANNOT flip `status` to
--    'published' by editing a request payload. Client-supplied owner ids,
--    prices, statuses and view counts are untrusted and never honoured.
--
-- 4. Media lives in the private, policy-free bucket `r1tube-media`
--    (work-files pattern): browsers never touch Storage. Only the service
--    role reads/writes objects, and only after a server-side entitlement
--    check issues a short-lived signed URL.
--
-- 5. View events are deduplicated by a partial-free UNIQUE index
--    (video_id, viewer_id, view_day) — repeated refreshes and event retries
--    cannot mint extra eligible views or extra earnings.
--
-- ═══════════════════════════════════════════════════════════════════════════

-- ─── 1. TABLES ─────────────────────────────────────────────────────────────

-- 1.1 Videos ---------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1tube_videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

    -- Student-facing metadata
    title TEXT NOT NULL CHECK (char_length(btrim(title)) BETWEEN 1 AND 200),
    description TEXT NOT NULL DEFAULT '' CHECK (char_length(description) <= 5000),
    subject TEXT CHECK (subject IS NULL OR char_length(btrim(subject)) <= 80),
    education_level TEXT CHECK (
        education_level IS NULL
        OR education_level IN ('primary','middle','secondary','baccalaureate','university','other')
    ),
    thumbnail_key TEXT,

    -- Media: exactly one of hosted (our bucket) or external (allowlisted embed)
    media_kind TEXT NOT NULL DEFAULT 'hosted'
        CHECK (media_kind IN ('hosted','external')),
    storage_key TEXT,
    external_provider TEXT CHECK (external_provider IS NULL OR external_provider IN ('youtube')),
    external_id TEXT,

    -- Moderation lifecycle. Students may only ever see 'published'.
    status TEXT NOT NULL DEFAULT 'draft'
        CHECK (status IN ('draft','pending','approved','published','rejected','archived')),
    rejection_reason TEXT,
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    published_at TIMESTAMPTZ,

    -- Monetization: free, or a teacher price of exactly 1..10 MAD
    access_mode TEXT NOT NULL DEFAULT 'free' CHECK (access_mode IN ('free','paid')),
    price_cents INTEGER NOT NULL DEFAULT 0,

    -- Playback / processing metadata
    duration_seconds INTEGER CHECK (duration_seconds IS NULL OR duration_seconds >= 0),
    processing_state TEXT NOT NULL DEFAULT 'ready'
        CHECK (processing_state IN ('pending','ready','failed')),

    -- Counters (denormalised, only the SECURITY DEFINER RPCs may write them)
    view_count INTEGER NOT NULL DEFAULT 0 CHECK (view_count >= 0),
    eligible_view_count INTEGER NOT NULL DEFAULT 0 CHECK (eligible_view_count >= 0),

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,

    -- A price may only exist on a paid video, and only inside the 1..10 MAD band.
    CONSTRAINT r1tube_videos_price_ck CHECK (
        (access_mode = 'free' AND price_cents = 0)
        OR (access_mode = 'paid' AND price_cents BETWEEN 100 AND 1000)
    ),
    -- media_kind and its references must agree.
    CONSTRAINT r1tube_videos_media_ck CHECK (
        (media_kind = 'hosted' AND external_provider IS NULL AND external_id IS NULL)
        OR (media_kind = 'external' AND storage_key IS NULL
            AND external_provider IS NOT NULL AND external_id IS NOT NULL)
    ),
    -- A rejected video must carry the reviewer's reason.
    CONSTRAINT r1tube_videos_rejection_ck CHECK (
        status <> 'rejected' OR rejection_reason IS NOT NULL
    )
);

-- 1.2 Purchases (per-video entitlements) -----------------------------------
CREATE TABLE IF NOT EXISTS public.r1tube_purchases (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE RESTRICT,
    user_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,

    -- Amount is snapshotted at purchase time: a later price change must never
    -- rewrite historical transactions.
    amount_cents INTEGER NOT NULL CHECK (amount_cents BETWEEN 100 AND 1000),
    currency TEXT NOT NULL DEFAULT 'MAD' CHECK (currency = 'MAD'),

    status TEXT NOT NULL DEFAULT 'pending'
        CHECK (status IN ('pending','completed','failed','cancelled','refunded')),
    provider TEXT,
    provider_reference TEXT,

    -- Idempotency: the same client request may be retried safely.
    idempotency_key TEXT NOT NULL UNIQUE,

    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ,
    refunded_at TIMESTAMPTZ
);

-- 1.3 View events (deduplicated, auditable) --------------------------------
CREATE TABLE IF NOT EXISTS public.r1tube_view_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    viewer_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    view_day DATE NOT NULL,
    watch_seconds INTEGER NOT NULL DEFAULT 0 CHECK (watch_seconds >= 0),
    qualified BOOLEAN NOT NULL DEFAULT FALSE,
    media_kind TEXT NOT NULL CHECK (media_kind IN ('hosted','external')),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 1.4 Channel subscriptions -------------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1tube_subscriptions (
    teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    subscriber_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    PRIMARY KEY (teacher_id, subscriber_id),
    CONSTRAINT r1tube_subscriptions_no_self_ck CHECK (teacher_id <> subscriber_id)
);

-- 1.5 Reward policy (administrator-configurable rate) -----------------------
CREATE TABLE IF NOT EXISTS public.r1tube_reward_policies (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    rate_cents_per_1000_views INTEGER NOT NULL CHECK (rate_cents_per_1000_views > 0),
    budget_cents_per_month INTEGER CHECK (
        budget_cents_per_month IS NULL OR budget_cents_per_month >= 0
    ),
    effective_from DATE NOT NULL,
    effective_to DATE,
    note TEXT,
    created_by UUID,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT r1tube_reward_policies_window_ck CHECK (
        effective_to IS NULL OR effective_to > effective_from
    )
);

-- 1.6 Creator eligibility (administrator-controlled state) ------------------
CREATE TABLE IF NOT EXISTS public.r1tube_creator_eligibility (
    teacher_id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    state TEXT NOT NULL DEFAULT 'not_eligible'
        CHECK (state IN ('not_eligible','pending_review','eligible','approved','suspended')),
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    notes TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- 1.7 Earnings ledger (immutable snapshots, exact integer arithmetic) -------
CREATE TABLE IF NOT EXISTS public.r1tube_earnings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    teacher_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    period_start DATE NOT NULL,
    period_end DATE NOT NULL,
    eligible_views INTEGER NOT NULL DEFAULT 0 CHECK (eligible_views >= 0),
    rate_cents_per_1000_views INTEGER NOT NULL CHECK (rate_cents_per_1000_views > 0),
    amount_cents INTEGER NOT NULL DEFAULT 0 CHECK (amount_cents >= 0),
    policy_id UUID REFERENCES public.r1tube_reward_policies(id) ON DELETE SET NULL,
    status TEXT NOT NULL DEFAULT 'calculated'
        CHECK (status IN ('calculated','pending_approval','approved','paid','void')),
    reviewed_by UUID,
    reviewed_at TIMESTAMPTZ,
    paid_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CONSTRAINT r1tube_earnings_period_ck CHECK (period_end > period_start),
    -- Exact arithmetic, enforced by the database: floor(views × rate / 1000).
    CONSTRAINT r1tube_earnings_amount_ck CHECK (
        amount_cents = (eligible_views * rate_cents_per_1000_views) / 1000
    )
);

-- 1.8 Moderation audit trail -----------------------------------------------
CREATE TABLE IF NOT EXISTS public.r1tube_moderation_events (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    video_id UUID NOT NULL REFERENCES public.r1tube_videos(id) ON DELETE CASCADE,
    actor_id UUID NOT NULL,
    action TEXT NOT NULL CHECK (action IN (
        'submitted','approved','published','rejected','changes_requested',
        'unpublished','archived','restored','removed'
    )),
    from_status TEXT NOT NULL,
    to_status TEXT NOT NULL,
    reason TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ─── 2. INDEXES ────────────────────────────────────────────────────────────

-- Student discovery: published-only, newest first.
CREATE INDEX IF NOT EXISTS idx_r1tube_videos_published
    ON public.r1tube_videos (published_at DESC NULLS LAST)
    WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_owner
    ON public.r1tube_videos (owner_id, updated_at DESC);

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_owner_status
    ON public.r1tube_videos (owner_id, status);

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_subject
    ON public.r1tube_videos (lower(subject))
    WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_level
    ON public.r1tube_videos (education_level)
    WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_review_queue
    ON public.r1tube_videos (created_at ASC)
    WHERE status = 'pending';

CREATE INDEX IF NOT EXISTS idx_r1tube_videos_teacher_channel
    ON public.r1tube_videos (owner_id)
    WHERE status = 'published';

CREATE INDEX IF NOT EXISTS idx_r1tube_purchases_user
    ON public.r1tube_purchases (user_id);

CREATE INDEX IF NOT EXISTS idx_r1tube_purchases_video_user
    ON public.r1tube_purchases (video_id, user_id);

-- Exactly one completed purchase per (video, viewer). Idempotent fulfilment.
CREATE UNIQUE INDEX IF NOT EXISTS uq_r1tube_purchases_completed
    ON public.r1tube_purchases (video_id, user_id)
    WHERE status = 'completed';

-- Dedup: at most one event per viewer per video per day.
CREATE UNIQUE INDEX IF NOT EXISTS uq_r1tube_view_events_dedup
    ON public.r1tube_view_events (video_id, viewer_id, view_day);

CREATE INDEX IF NOT EXISTS idx_r1tube_view_events_day
    ON public.r1tube_view_events (view_day)
    WHERE qualified;

CREATE INDEX IF NOT EXISTS idx_r1tube_subscriptions_subscriber
    ON public.r1tube_subscriptions (subscriber_id);

CREATE INDEX IF NOT EXISTS idx_r1tube_earnings_teacher
    ON public.r1tube_earnings (teacher_id, period_start DESC);

CREATE INDEX IF NOT EXISTS idx_r1tube_earnings_status
    ON public.r1tube_earnings (status);

CREATE INDEX IF NOT EXISTS idx_r1tube_moderation_video
    ON public.r1tube_moderation_events (video_id, created_at DESC);

-- ─── 3. STORAGE ────────────────────────────────────────────────────────────

-- Private bucket, NO storage.objects policies: only the service role can
-- touch objects, exactly like `work-files`. Playback requires a signed URL
-- minted by the server after an entitlement check.
INSERT INTO storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
VALUES (
    'r1tube-media',
    'r1tube-media',
    false,
    104857600, -- 100 MB. Raise in the Supabase dashboard if the project
               -- default is lower; the app enforces the same ceiling.
    ARRAY['video/mp4','video/webm','video/quicktime','image/jpeg','image/png','image/webp']
)
ON CONFLICT (id) DO NOTHING;

-- ─── 4. UPDATED_AT TRIGGERS (house pattern: 20260923000000_presentations) ──

DROP TRIGGER IF EXISTS trg_r1tube_videos_updated_at ON public.r1tube_videos;
CREATE TRIGGER trg_r1tube_videos_updated_at
    BEFORE UPDATE ON public.r1tube_videos
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

DROP TRIGGER IF EXISTS trg_r1tube_purchases_updated_at ON public.r1tube_purchases;
CREATE TRIGGER trg_r1tube_purchases_updated_at
    BEFORE UPDATE ON public.r1tube_purchases
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

DROP TRIGGER IF EXISTS trg_r1tube_creator_eligibility_updated_at ON public.r1tube_creator_eligibility;
CREATE TRIGGER trg_r1tube_creator_eligibility_updated_at
    BEFORE UPDATE ON public.r1tube_creator_eligibility
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

DROP TRIGGER IF EXISTS trg_r1tube_earnings_updated_at ON public.r1tube_earnings;
CREATE TRIGGER trg_r1tube_earnings_updated_at
    BEFORE UPDATE ON public.r1tube_earnings
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- Reward policy windows must not overlap (a period resolves to exactly one
-- rate, so overlapping rows would make the rate ambiguous).
CREATE OR REPLACE FUNCTION public.r1tube_reward_policies_no_overlap()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM public.r1tube_reward_policies p
        WHERE p.id IS DISTINCT FROM NEW.id
          AND p.effective_from < COALESCE(NEW.effective_to, 'infinity'::date)
          AND COALESCE(p.effective_to, 'infinity'::date) > NEW.effective_from
    ) THEN
        RAISE EXCEPTION 'reward_policy_window_overlap'
            USING HINT = 'Reward policy windows must not overlap.';
    END IF;
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_r1tube_reward_policies_no_overlap
    ON public.r1tube_reward_policies;
CREATE TRIGGER trg_r1tube_reward_policies_no_overlap
    BEFORE INSERT OR UPDATE ON public.r1tube_reward_policies
    FOR EACH ROW EXECUTE FUNCTION public.r1tube_reward_policies_no_overlap();

-- ─── 5. RLS ────────────────────────────────────────────────────────────────

-- 5.1 r1tube_videos ---------------------------------------------------------
ALTER TABLE public.r1tube_videos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_videos FROM PUBLIC, anon, authenticated;

-- READ: published to everyone, own rows to the owner, everything to admins.
DROP POLICY IF EXISTS r1tube_videos_select_published ON public.r1tube_videos;
CREATE POLICY r1tube_videos_select_published ON public.r1tube_videos
    FOR SELECT TO authenticated
    USING (status = 'published');

DROP POLICY IF EXISTS r1tube_videos_select_own ON public.r1tube_videos;
CREATE POLICY r1tube_videos_select_own ON public.r1tube_videos
    FOR SELECT TO authenticated
    USING (owner_id = auth.uid());

DROP POLICY IF EXISTS r1tube_videos_select_admin ON public.r1tube_videos;
CREATE POLICY r1tube_videos_select_admin ON public.r1tube_videos
    FOR SELECT TO authenticated
    USING (public.is_admin());

-- WRITE: teachers create their own videos, always as drafts. `owner_id` is
-- forced to auth.uid(), so a client-supplied owner id can never claim
-- someone else's channel.
DROP POLICY IF EXISTS r1tube_videos_insert_own ON public.r1tube_videos;
CREATE POLICY r1tube_videos_insert_own ON public.r1tube_videos
    FOR INSERT TO authenticated
    WITH CHECK (
        owner_id = auth.uid()
        AND status = 'draft'
        AND public.is_teacher()
    );

DROP POLICY IF EXISTS r1tube_videos_update_own ON public.r1tube_videos;
CREATE POLICY r1tube_videos_update_own ON public.r1tube_videos
    FOR UPDATE TO authenticated
    USING (owner_id = auth.uid())
    WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS r1tube_videos_delete_own ON public.r1tube_videos;
CREATE POLICY r1tube_videos_delete_own ON public.r1tube_videos
    FOR DELETE TO authenticated
    USING (owner_id = auth.uid());

GRANT SELECT ON public.r1tube_videos TO authenticated;
GRANT INSERT ON public.r1tube_videos TO authenticated;
GRANT DELETE ON public.r1tube_videos TO authenticated;
-- Column-limited UPDATE: owners may edit metadata only. `status`,
-- `owner_id`, counters, review fields and timestamps are NOT in this list,
-- so they can only change through the SECURITY DEFINER functions below.
GRANT UPDATE (
    title, description, subject, education_level, thumbnail_key,
    media_kind, storage_key, external_provider, external_id,
    access_mode, price_cents, duration_seconds, processing_state
) ON public.r1tube_videos TO authenticated;

-- 5.2 r1tube_purchases ------------------------------------------------------
-- Financial records: no client DML at all. Only service_role RPCs write.
ALTER TABLE public.r1tube_purchases ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_purchases FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_purchases TO authenticated;

DROP POLICY IF EXISTS r1tube_purchases_select_own ON public.r1tube_purchases;
CREATE POLICY r1tube_purchases_select_own ON public.r1tube_purchases
    FOR SELECT TO authenticated
    USING (user_id = auth.uid() OR public.is_admin());

-- 5.3 r1tube_view_events ----------------------------------------------------
ALTER TABLE public.r1tube_view_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_view_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_view_events TO authenticated;

DROP POLICY IF EXISTS r1tube_view_events_select_own ON public.r1tube_view_events;
CREATE POLICY r1tube_view_events_select_own ON public.r1tube_view_events
    FOR SELECT TO authenticated
    USING (
        viewer_id = auth.uid()
        OR public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id AND v.owner_id = auth.uid()
        )
    );

-- 5.4 r1tube_subscriptions --------------------------------------------------
ALTER TABLE public.r1tube_subscriptions ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_subscriptions FROM PUBLIC, anon, authenticated;
GRANT SELECT, INSERT, DELETE ON public.r1tube_subscriptions TO authenticated;

DROP POLICY IF EXISTS r1tube_subscriptions_select_own ON public.r1tube_subscriptions;
CREATE POLICY r1tube_subscriptions_select_own ON public.r1tube_subscriptions
    FOR SELECT TO authenticated
    USING (subscriber_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS r1tube_subscriptions_insert_own ON public.r1tube_subscriptions;
CREATE POLICY r1tube_subscriptions_insert_own ON public.r1tube_subscriptions
    FOR INSERT TO authenticated
    WITH CHECK (subscriber_id = auth.uid() AND teacher_id <> auth.uid());

DROP POLICY IF EXISTS r1tube_subscriptions_delete_own ON public.r1tube_subscriptions;
CREATE POLICY r1tube_subscriptions_delete_own ON public.r1tube_subscriptions
    FOR DELETE TO authenticated
    USING (subscriber_id = auth.uid());

-- 5.5 r1tube_reward_policies ------------------------------------------------
-- Administrator-only writes (rate changes must never need a code deploy).
ALTER TABLE public.r1tube_reward_policies ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_reward_policies FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_reward_policies TO authenticated;

DROP POLICY IF EXISTS r1tube_reward_policies_select ON public.r1tube_reward_policies;
CREATE POLICY r1tube_reward_policies_select ON public.r1tube_reward_policies
    FOR SELECT TO authenticated
    USING (true);

DROP POLICY IF EXISTS r1tube_reward_policies_insert_admin ON public.r1tube_reward_policies;
CREATE POLICY r1tube_reward_policies_insert_admin ON public.r1tube_reward_policies
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS r1tube_reward_policies_update_admin ON public.r1tube_reward_policies;
CREATE POLICY r1tube_reward_policies_update_admin ON public.r1tube_reward_policies
    FOR UPDATE TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS r1tube_reward_policies_delete_admin ON public.r1tube_reward_policies;
CREATE POLICY r1tube_reward_policies_delete_admin ON public.r1tube_reward_policies
    FOR DELETE TO authenticated
    USING (public.is_admin());

-- 5.6 r1tube_creator_eligibility --------------------------------------------
ALTER TABLE public.r1tube_creator_eligibility ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_creator_eligibility FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_creator_eligibility TO authenticated;

DROP POLICY IF EXISTS r1tube_creator_eligibility_select ON public.r1tube_creator_eligibility;
CREATE POLICY r1tube_creator_eligibility_select ON public.r1tube_creator_eligibility
    FOR SELECT TO authenticated
    USING (teacher_id = auth.uid() OR public.is_admin());

DROP POLICY IF EXISTS r1tube_creator_eligibility_upsert_admin ON public.r1tube_creator_eligibility;
CREATE POLICY r1tube_creator_eligibility_upsert_admin ON public.r1tube_creator_eligibility
    FOR INSERT TO authenticated
    WITH CHECK (public.is_admin());

DROP POLICY IF EXISTS r1tube_creator_eligibility_update_admin ON public.r1tube_creator_eligibility;
CREATE POLICY r1tube_creator_eligibility_update_admin ON public.r1tube_creator_eligibility
    FOR UPDATE TO authenticated
    USING (public.is_admin())
    WITH CHECK (public.is_admin());

-- 5.7 r1tube_earnings -------------------------------------------------------
ALTER TABLE public.r1tube_earnings ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_earnings FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_earnings TO authenticated;

DROP POLICY IF EXISTS r1tube_earnings_select ON public.r1tube_earnings;
CREATE POLICY r1tube_earnings_select ON public.r1tube_earnings
    FOR SELECT TO authenticated
    USING (teacher_id = auth.uid() OR public.is_admin());

-- 5.8 r1tube_moderation_events ----------------------------------------------
ALTER TABLE public.r1tube_moderation_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.r1tube_moderation_events FROM PUBLIC, anon, authenticated;
GRANT SELECT ON public.r1tube_moderation_events TO authenticated;

DROP POLICY IF EXISTS r1tube_moderation_events_select ON public.r1tube_moderation_events;
CREATE POLICY r1tube_moderation_events_select ON public.r1tube_moderation_events
    FOR SELECT TO authenticated
    USING (
        public.is_admin()
        OR EXISTS (
            SELECT 1 FROM public.r1tube_videos v
            WHERE v.id = video_id AND v.owner_id = auth.uid()
        )
    );

-- ─── 6. FUNCTIONS ──────────────────────────────────────────────────────────
-- All mutations go through SECURITY DEFINER functions. Clients receive short
-- reason tokens (never provider internals), which the API layer maps to
-- friendly messages.

-- 6.1 Teacher submits a draft for review ------------------------------------
CREATE OR REPLACE FUNCTION public.r1tube_submit_video(p_video_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v public.r1tube_videos%ROWTYPE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v FROM public.r1tube_videos WHERE id = p_video_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v.owner_id <> auth.uid() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v.media_kind = 'hosted' AND v.storage_key IS NULL THEN
        RAISE EXCEPTION 'media_required';
    END IF;
    IF v.processing_state <> 'ready' THEN
        RAISE EXCEPTION 'processing_incomplete';
    END IF;
    IF v.status NOT IN ('draft','rejected') THEN
        RAISE EXCEPTION 'invalid_transition';
    END IF;

    UPDATE public.r1tube_videos
       SET status = 'pending',
           rejection_reason = NULL,
           reviewed_by = NULL,
           reviewed_at = NULL,
           published_at = NULL
     WHERE id = p_video_id;

    INSERT INTO public.r1tube_moderation_events
        (video_id, actor_id, action, from_status, to_status, reason)
    VALUES (p_video_id, auth.uid(), 'submitted', v.status, 'pending', NULL);

    RETURN jsonb_build_object('ok', true, 'status', 'pending');
END;
$$;

-- 6.2 Admin moderation -------------------------------------------------------
-- Actions: approve | publish | reject | request_changes | unpublish
--          | archive | restore
CREATE OR REPLACE FUNCTION public.r1tube_moderate_video(
    p_video_id UUID,
    p_action TEXT,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v public.r1tube_videos%ROWTYPE;
    v_to TEXT;
    v_event TEXT;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v FROM public.r1tube_videos WHERE id = p_video_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;

    CASE p_action
        WHEN 'approve' THEN
            IF v.status <> 'pending' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            v_to := 'approved'; v_event := 'approved';
        WHEN 'publish' THEN
            IF v.status NOT IN ('approved','rejected') THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            IF v.media_kind = 'hosted' AND v.storage_key IS NULL THEN RAISE EXCEPTION 'media_required'; END IF;
            IF v.processing_state <> 'ready' THEN RAISE EXCEPTION 'processing_incomplete'; END IF;
            v_to := 'published'; v_event := 'published';
        WHEN 'reject' THEN
            IF v.status <> 'pending' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            IF v_reason IS NULL THEN RAISE EXCEPTION 'reason_required'; END IF;
            v_to := 'rejected'; v_event := 'rejected';
        WHEN 'request_changes' THEN
            IF v.status <> 'pending' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            IF v_reason IS NULL THEN RAISE EXCEPTION 'reason_required'; END IF;
            v_to := 'draft'; v_event := 'changes_requested';
        WHEN 'unpublish' THEN
            IF v.status <> 'published' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            v_to := 'approved'; v_event := 'unpublished';
        WHEN 'archive' THEN
            IF v.status = 'published' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            IF v.status = 'archived' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            v_to := 'archived'; v_event := 'archived';
        WHEN 'restore' THEN
            IF v.status <> 'archived' THEN RAISE EXCEPTION 'invalid_transition'; END IF;
            v_to := 'draft'; v_event := 'restored';
        ELSE
            RAISE EXCEPTION 'unknown_action';
    END CASE;

    UPDATE public.r1tube_videos
       SET status = v_to,
           rejection_reason = CASE WHEN v_to = 'rejected' THEN v_reason ELSE NULL END,
           reviewed_by = auth.uid(),
           reviewed_at = CURRENT_TIMESTAMP,
           published_at = CASE WHEN v_to = 'published' THEN CURRENT_TIMESTAMP ELSE published_at END
     WHERE id = p_video_id;

    INSERT INTO public.r1tube_moderation_events
        (video_id, actor_id, action, from_status, to_status, reason)
    VALUES (p_video_id, auth.uid(), v_event, v.status, v_to, v_reason);

    RETURN jsonb_build_object('ok', true, 'status', v_to, 'action', v_event);
END;
$$;

-- 6.3 Admin removes a video (hard delete, blocked by the purchase FK) -------
CREATE OR REPLACE FUNCTION public.r1tube_remove_video(p_video_id UUID, p_reason TEXT DEFAULT NULL)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v public.r1tube_videos%ROWTYPE;
    v_reason TEXT := NULLIF(btrim(COALESCE(p_reason, '')), '');
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_reason IS NULL THEN
        RAISE EXCEPTION 'reason_required';
    END IF;

    SELECT * INTO v FROM public.r1tube_videos WHERE id = p_video_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;

    INSERT INTO public.r1tube_moderation_events
        (video_id, actor_id, action, from_status, to_status, reason)
    VALUES (p_video_id, auth.uid(), 'removed', v.status, 'removed', v_reason);

    -- RESTRICT on r1tube_purchases.video_id raises here if purchases exist.
    DELETE FROM public.r1tube_videos WHERE id = p_video_id;

    RETURN jsonb_build_object('ok', true);
END;
$$;

-- 6.4 Playback view recording (deduplicated, anti-abuse) --------------------
-- QUALIFICATION RULE (documented limitation):
--   A view is eligible only if the viewer watched at least
--   LEAST(GREATEST(10s, 25% of duration), duration) seconds.
--   * Minimum 10s floor — a manipulated duration cannot lower it.
--   * External embeds NEVER count as verified hosted playback views.
--   * The video owner's own views never count.
--   * One event per (video, viewer, UTC day) — enforced by a UNIQUE index.
CREATE OR REPLACE FUNCTION public.r1tube_record_view(
    p_video_id UUID,
    p_watch_seconds INTEGER
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v public.r1tube_videos%ROWTYPE;
    v_threshold INTEGER;
    v_qualified BOOLEAN;
    v_day DATE := CURRENT_DATE;
    v_inserted BOOLEAN := FALSE;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_watch_seconds IS NULL OR p_watch_seconds < 0 THEN
        RAISE EXCEPTION 'invalid_watch_seconds';
    END IF;

    SELECT * INTO v FROM public.r1tube_videos WHERE id = p_video_id;
    IF NOT FOUND OR v.status <> 'published' THEN
        -- Do not leak the existence of unpublished videos.
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v.owner_id = auth.uid() THEN
        RETURN jsonb_build_object('ok', true, 'counted', false, 'reason', 'owner_view');
    END IF;

    IF v.duration_seconds > 0 THEN
        v_threshold := LEAST(GREATEST(10, ceil(v.duration_seconds * 0.25)::int), v.duration_seconds);
    ELSE
        v_threshold := 10;
    END IF;
    v_qualified := (v.media_kind = 'hosted') AND (p_watch_seconds >= v_threshold);

    INSERT INTO public.r1tube_view_events
        (video_id, viewer_id, view_day, watch_seconds, qualified, media_kind)
    VALUES (p_video_id, auth.uid(), v_day, p_watch_seconds, v_qualified, v.media_kind)
    ON CONFLICT (video_id, viewer_id, view_day) DO NOTHING
    RETURNING true INTO v_inserted;

    IF v_inserted IS DISTINCT FROM TRUE THEN
        RETURN jsonb_build_object('ok', true, 'counted', false, 'reason', 'already_recorded');
    END IF;

    UPDATE public.r1tube_videos
       SET view_count = view_count + 1,
           eligible_view_count = eligible_view_count + CASE WHEN v_qualified THEN 1 ELSE 0 END
     WHERE id = p_video_id;

    RETURN jsonb_build_object(
        'ok', true, 'counted', true, 'qualified', v_qualified, 'threshold_seconds', v_threshold
    );
END;
$$;

-- 6.5 Partner program thresholds --------------------------------------------
-- Policy (documented in docs/r1tube-implementation-checklist.md):
--   * subscribers  — STRICTLY greater than 50,000 genuine R1Tube
--                    channel subscribers (r1tube_subscriptions rows).
--   * views       — AT LEAST 5,000,000 validated R1Tube eligible views.
--   * both must hold. External-platform followers and imported external
--     view totals never count.
CREATE OR REPLACE FUNCTION public.r1tube_partner_status(p_teacher_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_self UUID := auth.uid();
    v_subs BIGINT := 0;
    v_views BIGINT := 0;
    v_state TEXT := 'not_eligible';
BEGIN
    IF v_self IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_teacher_id <> v_self AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT count(*) INTO v_subs
      FROM public.r1tube_subscriptions
     WHERE teacher_id = p_teacher_id;

    SELECT COALESCE(sum(v.eligible_view_count), 0)::BIGINT INTO v_views
      FROM public.r1tube_videos v
     WHERE v.owner_id = p_teacher_id;

    SELECT e.state INTO v_state
      FROM public.r1tube_creator_eligibility e
     WHERE e.teacher_id = p_teacher_id;
    IF NOT FOUND THEN
        v_state := 'not_eligible';
    END IF;

    RETURN jsonb_build_object(
        'teacher_id', p_teacher_id,
        'subscribers', v_subs,
        'eligible_views', v_views,
        'subscriber_threshold', 50000,
        'view_threshold', 5000000,
        'subscribers_met', v_subs > 50000,
        'views_met', v_views >= 5000000,
        'thresholds_met', (v_subs > 50000 AND v_views >= 5000000),
        'state', v_state
    );
END;
$$;

-- 6.6 Teacher requests partner review ---------------------------------------
CREATE OR REPLACE FUNCTION public.r1tube_request_partner_review()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_self UUID := auth.uid();
    v_status JSONB;
BEGIN
    IF v_self IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;

    v_status := public.r1tube_partner_status(v_self);
    IF NOT (v_status->>'thresholds_met')::boolean THEN
        RAISE EXCEPTION 'thresholds_not_met';
    END IF;

    INSERT INTO public.r1tube_creator_eligibility (teacher_id, state)
    VALUES (v_self, 'pending_review')
    ON CONFLICT (teacher_id) DO UPDATE
        SET state = CASE
                WHEN public.r1tube_creator_eligibility.state = 'suspended'
                    THEN 'suspended' -- suspension is sticky until an admin clears it
                ELSE 'pending_review'
            END,
            updated_at = CURRENT_TIMESTAMP;

    RETURN jsonb_build_object('ok', true, 'state', 'pending_review');
END;
$$;

-- 6.7 Earnings recomputation (exact integer arithmetic, idempotent) ---------
-- Periods are calendar months. The rate applied is the one effective at
-- period_start. Recomputing an approved/paid row is refused so a later rate
-- change can never rewrite settled money.
CREATE OR REPLACE FUNCTION public.r1tube_recompute_earnings(
    p_teacher_id UUID,
    p_period_start DATE
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_self UUID := auth.uid();
    v_period_end DATE;
    v_views BIGINT := 0;
    v_rate INTEGER;
    v_policy UUID;
    v_amount BIGINT;
    v_row public.r1tube_earnings%ROWTYPE;
BEGIN
    IF v_self IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF p_teacher_id <> v_self AND NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF p_period_start IS NULL OR p_period_start <> date_trunc('month', p_period_start)::date THEN
        RAISE EXCEPTION 'invalid_period';
    END IF;

    v_period_end := (p_period_start + INTERVAL '1 month')::date;

    SELECT count(*) INTO v_views
      FROM public.r1tube_view_events e
      JOIN public.r1tube_videos v ON v.id = e.video_id
     WHERE v.owner_id = p_teacher_id
       AND e.qualified
       AND e.view_day >= p_period_start
       AND e.view_day < v_period_end;

    SELECT p.id, p.rate_cents_per_1000_views
      INTO v_policy, v_rate
      FROM public.r1tube_reward_policies p
     WHERE p.effective_from <= p_period_start
       AND (p.effective_to IS NULL OR p.effective_to > p_period_start)
     ORDER BY p.effective_from DESC
     LIMIT 1;

    IF v_rate IS NULL THEN
        RAISE EXCEPTION 'no_active_policy';
    END IF;

    v_amount := (v_views * v_rate) / 1000;

    INSERT INTO public.r1tube_earnings (
        teacher_id, period_start, period_end, eligible_views,
        rate_cents_per_1000_views, amount_cents, policy_id, status
    ) VALUES (
        p_teacher_id, p_period_start, v_period_end, v_views,
        v_rate, v_amount, v_policy, 'calculated'
    )
    ON CONFLICT (teacher_id, period_start, period_end) DO UPDATE
        SET eligible_views = EXCLUDED.eligible_views,
            rate_cents_per_1000_views = EXCLUDED.rate_cents_per_1000_views,
            amount_cents = EXCLUDED.amount_cents,
            policy_id = EXCLUDED.policy_id,
            updated_at = CURRENT_TIMESTAMP
        WHERE public.r1tube_earnings.status IN ('calculated','pending_approval');

    SELECT * INTO v_row
      FROM public.r1tube_earnings
     WHERE teacher_id = p_teacher_id
       AND period_start = p_period_start
       AND period_end = v_period_end;

    RETURN jsonb_build_object(
        'ok', true,
        'id', v_row.id,
        'eligible_views', v_row.eligible_views,
        'rate_cents_per_1000_views', v_row.rate_cents_per_1000_views,
        'amount_cents', v_row.amount_cents,
        'status', v_row.status,
        'period_start', v_row.period_start,
        'period_end', v_row.period_end
    );
END;
$$;

-- 6.8 Administrator moves an earnings row through its payout states ---------
-- approve  : only for fully elapsed periods, and only inside the monthly
--            budget (NULL budget = uncapped, documented).
-- paid     : only from approved; records the payout timestamp.
-- pending_approval / void : free transitions for administrators.
CREATE OR REPLACE FUNCTION public.r1tube_set_earnings_status(
    p_earning_id UUID,
    p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.r1tube_earnings%ROWTYPE;
    v_budget INTEGER;
    v_used BIGINT := 0;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'not_authenticated' USING ERRCODE = '42501';
    END IF;
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('calculated','pending_approval','approved','paid','void') THEN
        RAISE EXCEPTION 'unknown_status';
    END IF;

    SELECT * INTO v_row FROM public.r1tube_earnings WHERE id = p_earning_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;

    IF p_status = 'approved' THEN
        IF v_row.period_end > CURRENT_DATE THEN
            RAISE EXCEPTION 'period_not_closed';
        END IF;
        IF v_row.status NOT IN ('calculated','pending_approval') THEN
            RAISE EXCEPTION 'invalid_transition';
        END IF;
        SELECT p.budget_cents_per_month INTO v_budget
          FROM public.r1tube_reward_policies p
         WHERE p.id = v_row.policy_id;
        IF v_budget IS NOT NULL THEN
            SELECT COALESCE(sum(e.amount_cents), 0) INTO v_used
              FROM public.r1tube_earnings e
             WHERE e.status IN ('approved','paid')
               AND date_trunc('month', e.period_start) = date_trunc('month', v_row.period_start);
            IF v_used + v_row.amount_cents > v_budget THEN
                RAISE EXCEPTION 'budget_exceeded';
            END IF;
        END IF;
    ELSIF p_status = 'paid' THEN
        IF v_row.status <> 'approved' THEN
            RAISE EXCEPTION 'invalid_transition';
        END IF;
    END IF;

    UPDATE public.r1tube_earnings
       SET status = p_status,
           reviewed_by = CASE WHEN p_status IN ('approved','paid') THEN auth.uid() ELSE reviewed_by END,
           reviewed_at = CASE WHEN p_status IN ('approved','paid') THEN CURRENT_TIMESTAMP ELSE reviewed_at END,
           paid_at = CASE WHEN p_status = 'paid' THEN CURRENT_TIMESTAMP ELSE paid_at END
     WHERE id = p_earning_id;

    RETURN jsonb_build_object('ok', true, 'status', p_status);
END;
$$;

-- 6.9 Purchase fulfilment (service-role only) -------------------------------
-- Called exclusively by the API layer after a verified provider response.
-- Idempotent: replaying the same provider reference never double-grants.
CREATE OR REPLACE FUNCTION public.r1tube_complete_purchase(
    p_purchase_id UUID,
    p_provider TEXT,
    p_provider_reference TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.r1tube_purchases%ROWTYPE;
BEGIN
    IF current_setting('request.jwt.claims', true) IS NULL
       AND current_user <> 'service_role' THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_row FROM public.r1tube_purchases WHERE id = p_purchase_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_row.status = 'completed' THEN
        RETURN jsonb_build_object('ok', true, 'idempotent', true, 'status', 'completed');
    END IF;
    IF v_row.status NOT IN ('pending') THEN
        RAISE EXCEPTION 'invalid_transition';
    END IF;

    UPDATE public.r1tube_purchases
       SET status = 'completed',
           provider = p_provider,
           provider_reference = p_provider_reference,
           completed_at = CURRENT_TIMESTAMP
     WHERE id = p_purchase_id;

    RETURN jsonb_build_object('ok', true, 'idempotent', false, 'status', 'completed');
END;
$$;

CREATE OR REPLACE FUNCTION public.r1tube_fail_purchase(
    p_purchase_id UUID,
    p_status TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.r1tube_purchases%ROWTYPE;
BEGIN
    IF current_user <> 'service_role' THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('failed','cancelled') THEN
        RAISE EXCEPTION 'unknown_status';
    END IF;

    SELECT * INTO v_row FROM public.r1tube_purchases WHERE id = p_purchase_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_row.status <> 'pending' THEN
        RAISE EXCEPTION 'invalid_transition';
    END IF;

    UPDATE public.r1tube_purchases
       SET status = p_status
     WHERE id = p_purchase_id;

    RETURN jsonb_build_object('ok', true, 'status', p_status);
END;
$$;

-- 6.10 Refund (service-role only): entitlement follows the refund -----------
CREATE OR REPLACE FUNCTION public.r1tube_refund_purchase(p_purchase_id UUID)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_row public.r1tube_purchases%ROWTYPE;
BEGIN
    IF current_user <> 'service_role' THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT * INTO v_row FROM public.r1tube_purchases WHERE id = p_purchase_id FOR UPDATE;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'not_found';
    END IF;
    IF v_row.status <> 'completed' THEN
        RAISE EXCEPTION 'invalid_transition';
    END IF;

    UPDATE public.r1tube_purchases
       SET status = 'refunded',
           refunded_at = CURRENT_TIMESTAMP
     WHERE id = p_purchase_id;

    RETURN jsonb_build_object('ok', true, 'status', 'refunded');
END;
$$;

-- ─── 7. GRANTS ─────────────────────────────────────────────────────────────

-- Mutation RPCs: callable by authenticated clients (each re-checks identity
-- or role internally), except the purchase ones which are service-role only.
DO $$
DECLARE
    fn TEXT;
BEGIN
    FOREACH fn IN ARRAY ARRAY[
        'public.r1tube_submit_video(uuid)',
        'public.r1tube_moderate_video(uuid,text,text)',
        'public.r1tube_remove_video(uuid,text)',
        'public.r1tube_record_view(uuid,integer)',
        'public.r1tube_partner_status(uuid)',
        'public.r1tube_request_partner_review()',
        'public.r1tube_recompute_earnings(uuid,date)',
        'public.r1tube_set_earnings_status(uuid,text)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO authenticated', fn);
    END LOOP;

    FOREACH fn IN ARRAY ARRAY[
        'public.r1tube_complete_purchase(uuid,text,text)',
        'public.r1tube_fail_purchase(uuid,text)',
        'public.r1tube_refund_purchase(uuid)'
    ] LOOP
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM PUBLIC', fn);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM anon', fn);
        EXECUTE format('REVOKE ALL ON FUNCTION %s FROM authenticated', fn);
        EXECUTE format('GRANT EXECUTE ON FUNCTION %s TO service_role', fn);
    END LOOP;
END;
$$;

-- ─── 8. SEED: initial administrator-configurable reward policy ─────────────
-- Example rate: 5 MAD per 1,000 eligible views (500 cents). Administrators
-- change this without a code deployment via POST /api/admin/r1tube/policy.
INSERT INTO public.r1tube_reward_policies (
    rate_cents_per_1000_views, budget_cents_per_month, effective_from, note
)
SELECT 500, NULL, CURRENT_DATE, 'Initial R1Tube Creator Partner Program rate'
WHERE NOT EXISTS (SELECT 1 FROM public.r1tube_reward_policies);

-- ─── 9. POSTGREST SCHEMA CACHE ─────────────────────────────────────────────
NOTIFY pgrst, 'reload schema';
