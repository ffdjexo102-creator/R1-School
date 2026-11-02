-- ============================================================================
-- 20261031000001: CONTEXT ENGINE FOUNDATION (R1 University — Plan v2.3, M1)
--
-- Implements approved decisions D-1, D-4, D-8, D-9, D-16, D-17, D-18, D-19,
-- D-20 (context tables, registry, write policy, supersession, privileges).
--
-- Internal order (dependency-safe):
--   1. precondition assertions (extensions + upstream tables)
--   2. embedding_models + at-most-one-active index + bootstrap (exactly one)
--   3. embedding_model_events
--   4. context_kinds registry (ownership / user_writes / class / value_keyed)
--   5. context_entities (statuses include 'draft' — D-16 strategy)
--   6. indexes (active-slot partial uniques, retrieval, FTS, HNSW, expiry)
--   7. context_conflict_log (durable rejection audit — P1-8 companion)
--   8. normalization functions (Arabic + Latin, IMMUTABLE)
--   9. shape/search trigger function + TRIGGER
--  10. internal functions (owner-only, unreachable by clients)
--  11. exposed SECURITY DEFINER RPCs (fixed search_path, role dispatch)
--  12. grants/revokes + NOTIFY
--
-- Security model (D-17):
--   * No client role receives direct DML on context tables.
--   * Exposed RPCs are SECURITY DEFINER owned by postgres with a fixed
--     search_path and an explicit request-role dispatch inside each body.
--   * Internal writer functions are revoked from every client role; only the
--     definer RPCs (running as function owner) can execute them.
--   * JWT role claims cannot be forged (signature-verified by PostgREST).
-- ============================================================================

-- ---------------------------------------------------------------------------
-- 1. PRECONDITION ASSERTIONS
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'vector') THEN
        RAISE EXCEPTION 'M1 precondition failed: the vector extension is not installed (expected from migration 20260805000001)';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'uuid-ossp') THEN
        RAISE EXCEPTION 'M1 precondition failed: uuid-ossp extension missing';
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_extension WHERE extname = 'pgcrypto') THEN
        RAISE EXCEPTION 'M1 precondition failed: pgcrypto extension missing';
    END IF;

    IF to_regclass('public.profiles') IS NULL THEN
        RAISE EXCEPTION 'M1 precondition failed: public.profiles does not exist';
    END IF;

    IF to_regclass('public.presentations') IS NULL THEN
        RAISE EXCEPTION 'M1 precondition failed: public.presentations does not exist';
    END IF;

    IF NOT EXISTS (
        SELECT 1 FROM pg_attribute a
        WHERE a.attrelid = 'public.presentations'::regclass
          AND a.attname = 'creator_id' AND NOT a.attisdropped
    ) THEN
        RAISE EXCEPTION 'M1 precondition failed: presentations.creator_id missing';
    END IF;
END $$;

-- ---------------------------------------------------------------------------
-- 2. EMBEDDING MODELS REGISTRY (D-13: at-most-one-active structural index)
--    model_key convention: '<model-name>@<dims>' (e.g. gemini-embedding-001@1536)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.embedding_models (
    model_key    TEXT PRIMARY KEY CHECK (model_key ~ '@[0-9]+$'),
    provider     TEXT NOT NULL,
    model_name   TEXT NOT NULL,
    dims         INT  NOT NULL CHECK (dims BETWEEN 1 AND 4000),
    status       TEXT NOT NULL DEFAULT 'registered'
                 CHECK (status IN ('registered', 'active', 'retired')),
    activated_at TIMESTAMPTZ,
    retired_at   TIMESTAMPTZ,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    metadata     JSONB NOT NULL DEFAULT '{}'::jsonb,
    -- an active model must carry its activation time; retired/registered rows
    -- keep the historical timestamp (activation history is meaningful)
    CHECK (status <> 'active' OR activated_at IS NOT NULL),
    CHECK (retired_at IS NULL OR status = 'retired')
);

-- at-most-one-active: a partial unique index over a constant expression holds
-- for exactly the rows that satisfy the predicate, so two active rows collide.
CREATE UNIQUE INDEX IF NOT EXISTS ux_embedding_single_active
    ON public.embedding_models ((1))
    WHERE status = 'active';

-- Bootstrap: D-1 primary pick gemini-embedding-001@1536 active; the OpenAI
-- alternative stays registered for the activation RPC to switch into.
INSERT INTO public.embedding_models (model_key, provider, model_name, dims, status, activated_at)
VALUES
    ('gemini-embedding-001@1536',    'google', 'gemini-embedding-001',    1536, 'active',    now()),
    ('text-embedding-3-small@1536',  'openai', 'text-embedding-3-small',  1536, 'registered', NULL)
ON CONFLICT (model_key) DO NOTHING;

-- Bootstrap assertion: the service requires exactly-one-active AFTER seed.
DO $$
DECLARE v_active INT;
BEGIN
    SELECT count(*) INTO v_active FROM public.embedding_models WHERE status = 'active';
    IF v_active <> 1 THEN
        RAISE EXCEPTION 'M1 bootstrap failed: expected exactly 1 active embedding model, found %', v_active;
    END IF;
END $$;

ALTER TABLE public.embedding_models ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 3. EMBEDDING MODEL EVENTS (activation/rollback/health audit trail)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.embedding_model_events (
    id         BIGINT GENERATED ALWAYS AS IDENTITY PRIMARY KEY,
    model_key  TEXT NOT NULL REFERENCES public.embedding_models (model_key) ON DELETE CASCADE,
    action     TEXT NOT NULL CHECK (action IN ('activate', 'rollback', 'retire', 'bootstrap', 'health_alert')),
    actor      TEXT NOT NULL,
    reason     TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_emb_events_model ON public.embedding_model_events (model_key, created_at DESC);

ALTER TABLE public.embedding_model_events ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.embedding_models       FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.embedding_model_events FROM PUBLIC, anon, authenticated;

INSERT INTO public.embedding_model_events (model_key, action, actor, reason)
VALUES ('gemini-embedding-001@1536', 'bootstrap', 'migration:M1', 'D-1 primary pick seeded active');

-- ---------------------------------------------------------------------------
-- 4. CONTEXT KINDS REGISTRY (D-20)
--    ownership ∈ {user, system, shared, extracted}
--    user_writes ∈ {none, correction_only, full}  (governs ONLY system-owned kinds;
--    'none' is the most-restrictive default for system-owned kinds)
--    class ∈ {keyed, ref_bound}
--    ref_kind: required for ref_bound kinds; user-sourced writes may only use
--    user-owned ref kinds whose refs are presentation ids (validated by
--    ctx_assert_ref_owner).
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.context_kinds (
    kind          TEXT PRIMARY KEY,
    label         TEXT NOT NULL,
    ownership     TEXT NOT NULL CHECK (ownership IN ('user', 'system', 'shared', 'extracted')),
    user_writes   TEXT NOT NULL DEFAULT 'none' CHECK (user_writes IN ('none', 'correction_only', 'full')),
    class         TEXT NOT NULL CHECK (class IN ('keyed', 'ref_bound')),
    ref_kind      TEXT,
    value_keyed   BOOLEAN NOT NULL DEFAULT true,
    CHECK ((class = 'ref_bound') = (ref_kind IS NOT NULL))
);

ALTER TABLE public.context_kinds ENABLE ROW LEVEL SECURITY;
-- the kind registry is server-managed: RLS alone is not the only guard, so the
-- table grant is revoked too (Supabase grants ALL on new tables by default).
REVOKE ALL ON public.context_kinds FROM PUBLIC, anon, authenticated;

INSERT INTO public.context_kinds (kind, label, ownership, user_writes, class, ref_kind, value_keyed) VALUES
    -- user-owned preferences
    ('prefer_output_language',    'Preferred output language',        'user',      'full',             'keyed',      NULL,           false),
    ('prefer_design_style',       'Preferred design style',           'user',      'full',             'keyed',      NULL,           false),
    ('prefer_presentation_depth', 'Preferred presentation depth',     'user',      'full',             'keyed',      NULL,           false),
    ('profile_note',              'Free-form user background notes',  'user',      'full',             'keyed',      NULL,           true),
    -- shared, presentation-bound context
    ('presentation_requirements', 'Requirements committed per deck',  'shared',    'full',             'ref_bound',  'presentation', false),
    ('deck_note',                 'Working notes bound to a deck',    'shared',    'full',             'ref_bound',  'presentation', true),
    -- system-owned (all three user_writes tiers represented for the matrix tests)
    ('curriculum_note',           'System curriculum note',           'system',    'none',             'keyed',      NULL,           true),
    ('progress_diagnosis',        'System progress diagnosis',        'system',    'correction_only',  'keyed',      NULL,           false),
    ('adaptive_plan',             'System adaptive plan',             'system',    'full',             'keyed',      NULL,           false),
    -- extraction/derived tiers
    ('course_topic_stats',        'Extracted per-course topic stats', 'extracted', 'none',             'ref_bound',  'course',       true),
    ('derived_learning_profile',  'Derived learning profile',         'extracted', 'none',             'keyed',      NULL,           false)
ON CONFLICT (kind) DO NOTHING;

-- ---------------------------------------------------------------------------
-- 5. CONTEXT ENTITIES (the fact store)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.context_entities (
    id                 UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id            UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    kind               TEXT NOT NULL REFERENCES public.context_kinds (kind),
    canonical_key      TEXT NOT NULL DEFAULT '' CHECK (char_length(canonical_key) <= 200),
    ref_id             UUID,
    ref_kind           TEXT,
    content            TEXT NOT NULL CHECK (char_length(content) BETWEEN 1 AND 8000),
    content_hash       TEXT NOT NULL CHECK (char_length(content_hash) <= 64),
    meta               JSONB NOT NULL DEFAULT '{}'::jsonb,
    source_type        TEXT NOT NULL CHECK (source_type IN ('user_statement', 'user_correction', 'system', 'extraction', 'derived')),
    confidence         NUMERIC(3, 2) CHECK (confidence BETWEEN 0.00 AND 1.00),
    valid_from         TIMESTAMPTZ NOT NULL DEFAULT now(),
    valid_to           TIMESTAMPTZ,
    status             TEXT NOT NULL DEFAULT 'active'
                       CHECK (status IN ('draft', 'active', 'superseded', 'expired', 'retracted')),
    replaces_id        UUID REFERENCES public.context_entities (id) ON DELETE SET NULL,
    superseded_by      UUID REFERENCES public.context_entities (id) ON DELETE SET NULL,
    supersession_reason TEXT,
    revision           INT NOT NULL DEFAULT 1 CHECK (revision > 0),
    status_changed_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    created_at         TIMESTAMPTZ NOT NULL DEFAULT now(),
    lang_hint          TEXT CHECK (lang_hint IS NULL OR lang_hint IN ('ar', 'en', 'fr', 'es')),
    search_lang        TEXT NOT NULL DEFAULT 'simple' CHECK (search_lang IN ('simple', 'english', 'french', 'spanish')),
    search_vector      TSVECTOR,
    embedding          vector(1536),
    embedding_model    TEXT,
    -- constraint set (v2.3 §3.1)
    CHECK (valid_to IS NULL OR valid_to >= valid_from),          -- half-open windows (D-19)
    CHECK (status <> 'superseded' OR superseded_by IS NOT NULL), -- superseded ⇒ successor pointer
    CHECK (superseded_by IS NULL OR status = 'superseded'),      -- only superseded carries a successor
    CHECK ((ref_id IS NULL) = (ref_kind IS NULL)),                 -- ref null-pairing (trigger denormalizes ref_kind)
    CHECK ((embedding IS NULL) = (embedding_model IS NULL)),     -- embedding pair-check (D-9)
    CHECK (
        CASE
            WHEN source_type IN ('extraction', 'derived') THEN confidence IS NOT NULL
            ELSE confidence IS NULL                       -- confidence only within its tier (P0-4)
        END
    )
);

ALTER TABLE public.context_entities ENABLE ROW LEVEL SECURITY;

-- ---------------------------------------------------------------------------
-- 6. INDEXES
--    D-9: single active-slot partial unique; drafts carry the same slot value
--    while invisible to the index, so the draft→supersede→flip sequence never
--    collides with the incumbent.
-- ---------------------------------------------------------------------------
CREATE UNIQUE INDEX IF NOT EXISTS ux_ctx_fact_active
    ON public.context_entities (user_id, kind, canonical_key)
    WHERE status = 'active';

-- Retrieval: currently-truth rows (status ∧ window predicate applied at query time).
CREATE INDEX IF NOT EXISTS idx_ctx_retrievable
    ON public.context_entities (user_id, kind, valid_from DESC)
    WHERE status NOT IN ('draft', 'retracted');

-- Reference lookup (deck/course-bound contexts).
CREATE INDEX IF NOT EXISTS idx_ctx_ref
    ON public.context_entities (user_id, ref_kind, ref_id)
    WHERE ref_id IS NOT NULL;

-- Expiry sweep candidate list.
CREATE INDEX IF NOT EXISTS idx_ctx_expiring
    ON public.context_entities (valid_to)
    WHERE status = 'active' AND valid_to IS NOT NULL;

-- Full-text search (per-row config stored in search_lang).
CREATE INDEX IF NOT EXISTS idx_ctx_fts ON public.context_entities USING gin (search_vector);

-- Vector search (D-1: standard HNSW over 1536 dims).
CREATE INDEX IF NOT EXISTS idx_ctx_vector
    ON public.context_entities USING hnsw (embedding vector_cosine_ops)
    WITH (m = 16, ef_construction = 64);

-- Lineage walk (predecessor repair in supersession).
CREATE INDEX IF NOT EXISTS idx_ctx_lineage_pred
    ON public.context_entities (replaces_id)
    WHERE replaces_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_ctx_lineage_succ
    ON public.context_entities (superseded_by)
    WHERE superseded_by IS NOT NULL;

-- ---------------------------------------------------------------------------
-- 7. CONTEXT CONFLICT LOG (durable, committed with the rejected result — P1-8)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.context_conflict_log (
    id                    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id               UUID NOT NULL REFERENCES auth.users (id) ON DELETE CASCADE,
    kind                  TEXT NOT NULL,
    canonical_key         TEXT NOT NULL,
    decision              TEXT NOT NULL CHECK (decision IN (
                              'rejected_by_policy', 'rejected_lower_authority', 'rejected_stale_timestamp',
                              'rejected_equal_precedence', 'rejected_insufficient_confidence',
                              'superseded_incumbent', 'inserted', 'duplicated',
                              'retracted', 'expired_swept')),
    detail                TEXT,
    incoming_source_type  TEXT,
    incoming_confidence   NUMERIC(3, 2),
    incoming_content_hash TEXT,
    incumbent_id          UUID,
    incumbent_source_type TEXT,
    incumbent_confidence  NUMERIC(3, 2),
    actor_role            TEXT,
    created_at            TIMESTAMPTZ NOT NULL DEFAULT now()
);
CREATE INDEX IF NOT EXISTS idx_ctx_conflict_user ON public.context_conflict_log (user_id, kind, created_at DESC);

ALTER TABLE public.context_conflict_log ENABLE ROW LEVEL SECURITY;

REVOKE ALL ON public.context_entities      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.context_conflict_log  FROM PUBLIC, anon, authenticated;
-- (service_role retains its Supabase defaults: full DML.)

-- ---------------------------------------------------------------------------
-- 8. NORMALIZATION FUNCTIONS (IMMUTABLE — used by trigger AND retrieval)
--    Arabic: strip tashkeel/tatweel/superscript-alef, fold alef variants and
--    ى→ي. Optional folds (ة/ه, ؤ/ئ) deliberately NOT applied here — P-7 of the
--    plan keeps them pending golden-set verification (Phase 9).
--    Latin: lowercase, fold common accents, squash whitespace.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.r1_normalize_ar(t TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT btrim(
        regexp_replace(
            regexp_replace(
                translate(
                    regexp_replace(t, '[' || chr(1611) || '-' || chr(1618) || chr(1600) || chr(1648) || ']', '', 'g'),
                    chr(1571) || chr(1573) || chr(1570) || chr(1649),
                    chr(1575) || chr(1575) || chr(1575) || chr(1575)
                ),
                '[' || chr(1609) || ']', chr(1610), 'g'
            ),
            '\s+', ' ', 'g'
        )
    );
$$;

CREATE OR REPLACE FUNCTION public.r1_normalize_latin(t TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT btrim(
        regexp_replace(
            translate(
                lower(btrim(t)),
                -- áâãäàå éèêë íîïì óôõöò úûüù ç ñ  (lowercased first, so no uppercase pass)
                chr(225) || chr(226) || chr(227) || chr(228) || chr(224) || chr(229) ||
                chr(233) || chr(232) || chr(234) || chr(235) ||
                chr(237) || chr(238) || chr(239) || chr(236) ||
                chr(243) || chr(244) || chr(245) || chr(246) || chr(242) ||
                chr(250) || chr(251) || chr(252) || chr(249) ||
                chr(231) || chr(241),
                'aaaaaa' || 'eeee' || 'iiii' || 'ooooo' || 'uuuu' || 'cn'
            ),
            '\s+', ' ', 'g'
        )
    );
$$;

-- Script auto-detection: any Arabic-block character ⇒ Arabic normalization.
CREATE OR REPLACE FUNCTION public.r1_normalize_auto(t TEXT)
RETURNS TEXT
LANGUAGE sql
IMMUTABLE
AS $$
    SELECT CASE
        WHEN t ~ ('[' || chr(1536) || '-' || chr(1791) || ']') THEN public.r1_normalize_ar(t)
        ELSE public.r1_normalize_latin(t)
    END;
$$;

-- ---------------------------------------------------------------------------
-- 9. SHAPE + SEARCH MAINTENANCE TRIGGER (single backstop over the write path)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.trg_context_entities_shape_search()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
DECLARE
    v_class   TEXT;
    v_keyed   BOOLEAN;
    v_refkind TEXT;
    v_lang    TEXT;
BEGIN
    SELECT class, value_keyed, ref_kind
      INTO v_class, v_keyed, v_refkind
      FROM public.context_kinds
     WHERE kind = NEW.kind;

    IF v_class IS NULL THEN
        RAISE EXCEPTION 'unknown context kind %', NEW.kind
              USING ERRCODE = '23503';
    END IF;

    -- ref binding rules -----------------------------------------------------
    IF v_class = 'ref_bound' THEN
        IF NEW.ref_id IS NULL THEN
            RAISE EXCEPTION 'kind % is ref_bound: ref_id required', NEW.kind;
        END IF;
        NEW.ref_kind := v_refkind;
    ELSE
        IF NEW.ref_id IS NOT NULL THEN
            RAISE EXCEPTION 'kind % is keyed: ref_id must be NULL', NEW.kind;
        END IF;
        NEW.ref_kind := NULL;
    END IF;

    -- canonical slot identity ----------------------------------------------
    NEW.canonical_key :=
        CASE
            WHEN v_class = 'keyed' AND NOT v_keyed THEN 'k:' || NEW.kind
            WHEN v_class = 'keyed'                 THEN 'v:' || NEW.content_hash
            ELSE 'r:' || NEW.ref_id::text
        END
        ||
        CASE
            WHEN v_class = 'ref_bound' AND v_keyed THEN ':v:' || NEW.content_hash
            ELSE ''
        END;

    -- language + normalization + hash + FTS vector ---------------------------
    IF NEW.lang_hint = 'ar' OR (NEW.lang_hint IS NULL AND NEW.content ~ ('[' || chr(1536) || '-' || chr(1791) || ']')) THEN
        v_lang := 'simple';
    ELSIF NEW.lang_hint = 'fr' OR (NEW.lang_hint IS NULL AND NEW.content ~* '\m(le|la|les|des|une|est|avec|pour|dans)\M') THEN
        v_lang := 'french';
    ELSIF NEW.lang_hint = 'es' OR (NEW.lang_hint IS NULL AND NEW.content ~* '\m(el|la|los|las|una|es|con|para|en)\M') THEN
        v_lang := 'spanish';
    ELSE
        v_lang := 'english';
    END IF;
    NEW.search_lang := v_lang;

    IF v_lang = 'simple' THEN
        NEW.content_hash := md5(public.r1_normalize_ar(NEW.content));
        -- regconfig cast is required: a text-typed config has no implicit cast
        NEW.search_vector := to_tsvector('simple'::regconfig, public.r1_normalize_ar(NEW.content));
    ELSE
        NEW.content_hash := md5(public.r1_normalize_latin(NEW.content));
        NEW.search_vector := to_tsvector(v_lang::regconfig, public.r1_normalize_latin(NEW.content));
    END IF;

    -- status_changed_at is the state machine clock (never confused with valid_to)
    IF TG_OP = 'UPDATE' AND NEW.status IS DISTINCT FROM OLD.status THEN
        NEW.status_changed_at := now();
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ctx_shape_search ON public.context_entities;
CREATE TRIGGER trg_ctx_shape_search
    BEFORE INSERT OR UPDATE ON public.context_entities
    FOR EACH ROW
    EXECUTE FUNCTION public.trg_context_entities_shape_search();

-- ---------------------------------------------------------------------------
-- 10. INTERNAL FUNCTIONS (unreachable by any client role)
-- ---------------------------------------------------------------------------

-- request-role dispatch: classifies the caller from the (signature-verified)
-- JWT claims. Absent claims mean a direct SQL context (cron / migrations /
-- admin CLI) — never reachable through PostgREST without a token, and the
-- user-facing RPCs below explicitly reject that class.
CREATE OR REPLACE FUNCTION public.r1_actor()
RETURNS TEXT
LANGUAGE plpgsql
STABLE
AS $$
DECLARE
    v_raw TEXT;
    v_role TEXT;
BEGIN
    v_raw := coalesce(nullif(current_setting('request.jwt.claims', true), ''), '');
    IF v_raw = '' THEN
        RETURN 'server';
    END IF;
    v_role := coalesce(v_raw::jsonb ->> 'role', 'anon');
    RETURN v_role;
END;
$$;

-- user-side ref-owner assertion: user-sourced writes may only reference
-- presentations owned by the acting user (verified owner column creator_id).
CREATE OR REPLACE FUNCTION public.ctx_assert_ref_owner(p_user UUID, p_ref_kind TEXT, p_ref_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
AS $$
BEGIN
    IF p_ref_kind IS NULL OR p_ref_id IS NULL THEN
        RETURN true; -- keyed kinds carry no external reference
    END IF;
    IF p_ref_kind = 'presentation' THEN
        RETURN EXISTS (
            SELECT 1 FROM public.presentations
             WHERE id = p_ref_id AND creator_id = p_user
        );
    END IF;
    -- other ref kinds (course, …) are system-trusted: reached only via
    -- service_role/server writes, whose origin is validated app-side.
    RETURN true;
END;
$$;

-- THE internal fact writer — atomic apply / supersede / expiry / conflict path
-- (v2.3 §6). Runs with the privileges of the SECURITY DEFINER wrapper that
-- calls it (function owner = postgres). Direct EXECUTE is revoked below.
CREATE OR REPLACE FUNCTION public._ctx_apply_fact(
    p_actor       TEXT,          -- 'authenticated' | 'service_role' | 'server'
    p_uid         UUID,          -- resolved acting user
    p_kind        TEXT,
    p_user_id     UUID,          -- target user (validated)
    p_content     TEXT,
    p_source_type TEXT,
    p_confidence  NUMERIC,
    p_valid_from  TIMESTAMPTZ,
    p_ref_id      UUID
)
RETURNS JSONB
LANGUAGE plpgsql
AS $$
DECLARE
    v_kind          RECORD;
    v_hash          TEXT;
    v_key           TEXT;
    v_inc           public.context_entities%ROWTYPE;
    v_decision      TEXT;
    v_detail        TEXT;
    v_new_id        UUID;
    v_out           JSONB;
    v_n             INT;
    v_conf_old      NUMERIC;
    v_auth_in       INT;
    v_auth_inc      INT;
    v_valid_from    TIMESTAMPTZ;
BEGIN
    -- Resolve the effective valid_from ONCE. The stored rows coalesce NULL to
    -- now(); the resolution rules below must compare the SAME value, otherwise
    -- an ordinary write (p_valid_from omitted) would compare NULL against the
    -- incumbent's timestamp and always be rejected as stale.
    v_valid_from := coalesce(p_valid_from, now());

    ------------------------------------------------------------------ guards
    SELECT * INTO v_kind FROM public.context_kinds WHERE kind = p_kind;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'unknown context kind %', p_kind USING ERRCODE = '23503';
    END IF;

    -- content normalization/hash/shape (mirrors the trigger so slot identity
    -- and dedupe are computed from the same values the trigger will store)
    IF v_kind.class = 'keyed' AND NOT v_kind.value_keyed THEN
        v_key := 'k:' || p_kind;
    ELSIF v_kind.class = 'keyed' THEN
        v_key := 'v:' || md5(public.r1_normalize_auto(p_content));
    ELSE
        -- p_ref_id may still be NULL here: the ref-shape checks below reject it
        -- structurally, and that rejection is logged, so the audit key must not
        -- be NULL ('r:' || NULL = NULL would violate context_conflict_log).
        v_key := 'r:' || coalesce(p_ref_id::text, 'unref');
    END IF;
    IF v_kind.class = 'ref_bound' AND v_kind.value_keyed THEN
        v_key := v_key || ':v:' || md5(public.r1_normalize_auto(p_content));
    END IF;
    v_hash := md5(public.r1_normalize_auto(p_content));

    -- eligibility (P0-4 matrix (a)) ------------------------------------------
    IF v_kind.ownership = 'extracted' AND p_source_type IN ('user_statement', 'user_correction', 'system') THEN
        RETURN public._ctx_reject(p_uid, p_kind, v_key, 'rejected_by_policy',
            format('kind %s is extraction-owned; %s source forbidden', p_kind, p_source_type),
            p_source_type, p_confidence, v_hash, NULL, NULL, p_actor);
    END IF;
    IF v_kind.ownership = 'system' AND p_source_type IN ('user_statement', 'user_correction') THEN
        IF (v_kind.user_writes = 'none')
           OR (v_kind.user_writes = 'correction_only' AND p_source_type = 'user_statement') THEN
            RETURN public._ctx_reject(p_uid, p_kind, v_key, 'rejected_by_policy',
                format('system kind %s does not accept %s', p_kind, p_source_type),
                p_source_type, p_confidence, v_hash, NULL, NULL, p_actor);
        END IF;
    END IF;

    -- user-sourced refs must be owned by the acting user (cross-user guard)
    IF p_source_type IN ('user_statement', 'user_correction') THEN
        IF NOT public.ctx_assert_ref_owner(p_uid, v_kind.ref_kind, p_ref_id) THEN
            RAISE EXCEPTION 'forbidden: referenced % % is not owned by caller', v_kind.ref_kind, p_ref_id
                  USING ERRCODE = '42501'; -- security violation → RAISE (audited app-side)
        END IF;
    END IF;

    -- ref-shape validation: structured rejection, not a mid-flight crash
    IF v_kind.class = 'ref_bound' AND p_ref_id IS NULL THEN
        RETURN public._ctx_reject(p_user_id, p_kind, v_key, 'rejected_by_policy',
            format('kind %s is ref_bound: ref_id required', p_kind),
            p_source_type, p_confidence, v_hash, NULL, NULL, p_actor);
    END IF;
    IF v_kind.class = 'keyed' AND p_ref_id IS NOT NULL THEN
        RETURN public._ctx_reject(p_user_id, p_kind, v_key, 'rejected_by_policy',
            format('kind %s is keyed: ref_id must be NULL', p_kind),
            p_source_type, p_confidence, v_hash, NULL, NULL, p_actor);
    END IF;

    -- expiry sweep-before-write (same user+kind scope) ------------------------
    UPDATE public.context_entities
       SET status = 'expired', status_changed_at = now()
     WHERE user_id = p_user_id
       AND kind = p_kind
       AND status = 'active'
       AND valid_to IS NOT NULL
       AND valid_to <= now();
    GET DIAGNOSTICS v_n = ROW_COUNT;
    IF v_n > 0 THEN
        INSERT INTO public.context_conflict_log
            (user_id, kind, canonical_key, decision, detail, actor_role)
        VALUES (p_user_id, p_kind, v_key, 'expired_swept', format('swept %s rows before write', v_n), p_actor);
    END IF;

    -- lock the incumbent (row lock = full serialization for this slot) --------
    SELECT * INTO v_inc
      FROM public.context_entities
     WHERE user_id = p_user_id
       AND kind = p_kind
       AND canonical_key = v_key
       AND status = 'active'
       FOR UPDATE;

    -- idempotency (rule 4): identical hash in the same slot → no-op
    IF FOUND AND v_inc.content_hash = v_hash THEN
        v_out := jsonb_build_object(
            'status', 'duplicate', 'decision', 'duplicated',
            'entity_id', v_inc.id, 'revision', v_inc.revision);
        INSERT INTO public.context_conflict_log
            (user_id, kind, canonical_key, decision, detail,
             incoming_source_type, incoming_confidence, incoming_content_hash,
             incumbent_id, incumbent_source_type, incumbent_confidence, actor_role)
        VALUES (p_user_id, p_kind, v_key, 'duplicated', 'identical content_hash in slot',
                p_source_type, p_confidence, v_hash,
                v_inc.id, v_inc.source_type, v_inc.confidence, p_actor);
        RETURN v_out;
    END IF;

    ---------------------------------------------------------------- resolution
    v_auth_in  := CASE p_source_type
                      WHEN 'user_correction' THEN 40
                      WHEN 'user_statement'  THEN 30
                      WHEN 'system'          THEN 20
                      ELSE 10                -- extraction / derived
                  END;
    IF FOUND THEN
        v_auth_inc := CASE v_inc.source_type
                          WHEN 'user_correction' THEN 40
                          WHEN 'user_statement'  THEN 30
                          WHEN 'system'          THEN 20
                          ELSE 10
                      END;
        v_conf_old := v_inc.confidence;
    END IF;

    IF NOT FOUND THEN
        v_decision := 'insert';
    ELSIF v_auth_in > v_auth_inc THEN
        v_decision := 'supersede'; -- rule 1: authority before time
    ELSIF v_auth_in < v_auth_inc THEN
        v_decision := 'reject';    v_detail := 'rejected_lower_authority';
    ELSE
        -- equal authority -----------------------------------------------------
        IF p_source_type IN ('extraction', 'derived') THEN
            -- C-tier: confidence ladder with ±0.05 deadband
            IF p_confidence >= v_conf_old + 0.05 THEN
                v_decision := 'supersede';
            ELSIF p_confidence >= v_conf_old - 0.05 THEN
                IF v_valid_from > v_inc.valid_from THEN
                    v_decision := 'supersede';
                ELSIF v_valid_from = v_inc.valid_from THEN
                    v_decision := 'reject'; v_detail := 'rejected_equal_precedence';
                ELSE
                    v_decision := 'reject'; v_detail := 'rejected_stale_timestamp';
                END IF;
            ELSE
                v_decision := 'reject'; v_detail := 'rejected_insufficient_confidence';
            END IF;
        ELSE
            IF v_valid_from > v_inc.valid_from THEN
                v_decision := 'supersede';
            ELSIF v_valid_from = v_inc.valid_from THEN
                v_decision := 'reject'; v_detail := 'rejected_equal_precedence';
            ELSE
                v_decision := 'reject'; v_detail := 'rejected_stale_timestamp';
            END IF;
        END IF;
    END IF;

    ------------------------------------------------------------------ reject
    IF v_decision = 'reject' THEN
        RETURN public._ctx_reject(p_user_id, p_kind, v_key, v_detail,
            'incoming write lost to incumbent',
            p_source_type, p_confidence, v_hash, v_inc.id, v_inc.source_type, p_actor);
    END IF;

    IF NOT FOUND THEN
        -- first fact in a fresh slot: no incumbent to touch
        v_new_id := gen_random_uuid();
        INSERT INTO public.context_entities
            (id, user_id, kind, canonical_key, ref_id, content, content_hash,
             source_type, confidence, valid_from, valid_to, status,
             replaces_id, revision)
        VALUES
            (v_new_id, p_user_id, p_kind, v_key, p_ref_id, p_content, v_hash,
             p_source_type, p_confidence, v_valid_from, NULL, 'draft',
             NULL, 1);

        UPDATE public.context_entities SET status = 'active' WHERE id = v_new_id;

        INSERT INTO public.context_conflict_log
            (user_id, kind, canonical_key, decision, detail,
             incoming_source_type, incoming_confidence, incoming_content_hash,
             actor_role)
        VALUES
            (p_user_id, p_kind, v_key, 'inserted', 'new slot',
             p_source_type, p_confidence, v_hash, p_actor);

        RETURN jsonb_build_object(
            'status', 'applied', 'decision', 'inserted',
            'entity_id', v_new_id, 'superseded_id', NULL, 'revision', 1);
    END IF;

    -- supersede path ----------------------------------------------------------
    v_new_id := gen_random_uuid();

    INSERT INTO public.context_entities
        (id, user_id, kind, canonical_key, ref_id, content, content_hash,
         source_type, confidence, valid_from, valid_to, status,
         replaces_id, revision)
    VALUES
        (v_new_id, p_user_id, p_kind, v_key, p_ref_id, p_content, v_hash,
         p_source_type, p_confidence, v_valid_from, NULL, 'draft',
         v_inc.id, v_inc.revision + 1);

    UPDATE public.context_entities
       SET status = 'superseded',
           superseded_by = v_new_id,
           supersession_reason = coalesce(v_detail, format('superseded by %s', p_source_type)),
           valid_to = GREATEST(v_valid_from, v_inc.valid_from),
           status_changed_at = now()
     WHERE id = v_inc.id;

    -- one-generation predecessor repair (future-dated incumbent, P1-9)
    UPDATE public.context_entities p
       SET valid_to = GREATEST(v_valid_from, p.valid_from)
     WHERE p.id = v_inc.replaces_id
       AND v_inc.valid_from > v_valid_from;

    -- enter the active slot (collides under concurrent committer → 23505 abort)
    UPDATE public.context_entities
       SET status = 'active'
     WHERE id = v_new_id;

    INSERT INTO public.context_conflict_log
        (user_id, kind, canonical_key, decision, detail,
         incoming_source_type, incoming_confidence, incoming_content_hash,
         incumbent_id, incumbent_source_type, incumbent_confidence, actor_role)
    VALUES
        (p_user_id, p_kind, v_key, 'superseded_incumbent', v_detail,
         p_source_type, p_confidence, v_hash,
         v_inc.id, v_inc.source_type, v_inc.confidence, p_actor);

    RETURN jsonb_build_object(
        'status', 'applied', 'decision', 'superseded_incumbent',
        'entity_id', v_new_id, 'superseded_id', v_inc.id,
        'revision', v_inc.revision + 1);
END;
$$;

-- structured rejection writer (P1-8: log commits with the result, no RAISE)
CREATE OR REPLACE FUNCTION public._ctx_reject(
    p_user UUID, p_kind TEXT, p_key TEXT, p_decision TEXT, p_detail TEXT,
    p_src TEXT, p_conf NUMERIC, p_hash TEXT,
    p_inc_id UUID, p_inc_src TEXT, p_actor TEXT
)
RETURNS JSONB
LANGUAGE sql
AS $$
    WITH logged AS (
        INSERT INTO public.context_conflict_log
            (user_id, kind, canonical_key, decision, detail,
             incoming_source_type, incoming_confidence, incoming_content_hash,
             incumbent_id, incumbent_source_type, actor_role)
        VALUES
            (p_user, p_kind, p_key, p_decision, p_detail,
             p_src, p_conf, p_hash, p_inc_id, p_inc_src, p_actor)
        RETURNING id
    )
    SELECT jsonb_build_object(
        'status', 'rejected', 'decision', p_decision, 'detail', p_detail,
        'conflict_id', l.id)
      FROM logged l;
$$;

-- ---------------------------------------------------------------------------
-- 11. EXPOSED SECURITY DEFINER RPCs (D-17)
-- ---------------------------------------------------------------------------

-- Act on a fact: user-facing write entry point.
CREATE OR REPLACE FUNCTION public.ctx_upsert(
    p_user        UUID,
    p_kind        TEXT,
    p_content     TEXT,
    p_source_type TEXT DEFAULT 'user_statement',
    p_confidence  NUMERIC DEFAULT NULL,
    p_valid_from  TIMESTAMPTZ DEFAULT NULL,
    p_ref_id      UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_uid   UUID;
    v_target UUID;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF v_actor = 'authenticated' THEN
        v_uid := auth.uid();
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
        -- caller-supplied user is ignored: always the authenticated id
        v_target := v_uid;
        IF p_source_type NOT IN ('user_statement', 'user_correction') THEN
            RAISE EXCEPTION 'forbidden: system sources are not client-writable'
                  USING ERRCODE = '42501';
        END IF;
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        IF NOT EXISTS (SELECT 1 FROM auth.users WHERE id = p_user) THEN
            RAISE EXCEPTION 'p_user does not exist';
        END IF;
        v_target := p_user;
        v_uid     := p_user; -- internal actor = target for ref-ownership checks
    END IF;

    IF p_content IS NULL OR btrim(p_content) = '' THEN
        RETURN jsonb_build_object('status', 'rejected', 'decision', 'rejected_by_policy',
            'detail', 'empty content', 'conflict_id', NULL);
    END IF;
    IF p_source_type IN ('extraction', 'derived') AND p_confidence IS NULL THEN
        RETURN jsonb_build_object('status', 'rejected', 'decision', 'rejected_by_policy',
            'detail', 'extraction/derived requires confidence', 'conflict_id', NULL);
    END IF;

    RETURN public._ctx_apply_fact(
        v_actor, v_uid, p_kind, v_target, btrim(p_content),
        p_source_type, p_confidence, p_valid_from, p_ref_id);
END;
$$;

-- Retract (retract a currently-truth fact).
CREATE OR REPLACE FUNCTION public.ctx_retract(
    p_user   UUID,
    p_kind   TEXT,
    p_ref_id UUID DEFAULT NULL,
    p_search TEXT DEFAULT NULL,
    p_reason TEXT DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_uid   UUID;
    v_target UUID;
    v_rows  INT := 0;
    r       RECORD;
    v_hash  TEXT;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF v_actor = 'authenticated' THEN
        v_uid := auth.uid();
        IF v_uid IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
        v_target := v_uid; -- own scope only
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_target := p_user;
    END IF;

    FOR r IN
        SELECT * FROM public.context_entities
         WHERE user_id = v_target
           AND kind = p_kind
           AND status = 'active'
           AND valid_from <= now()
           AND (valid_to IS NULL OR valid_to > now())
           AND (p_ref_id IS NULL OR ref_id = p_ref_id)
           AND (p_search IS NULL OR (search_vector @@ websearch_to_tsquery(search_lang::regconfig, p_search)))
         FOR UPDATE
    LOOP
        v_hash := r.content_hash;
        UPDATE public.context_entities
           SET status = 'retracted',
               valid_to = GREATEST(now(), r.valid_from),
               supersession_reason = coalesce(p_reason, 'retracted by ' || v_actor),
               status_changed_at = now()
         WHERE id = r.id;
        INSERT INTO public.context_conflict_log
            (user_id, kind, canonical_key, decision, detail, incoming_content_hash, actor_role)
        VALUES (v_target, p_kind, r.canonical_key, 'retracted',
                coalesce(p_reason, 'retracted'), v_hash, v_actor);
        v_rows := v_rows + 1;
    END LOOP;

    RETURN jsonb_build_object('status', 'applied', 'retracted', v_rows);
END;
$$;

-- Read currently-truth facts (status ∧ window predicate — D-19).
CREATE OR REPLACE FUNCTION public.ctx_get_current(
    p_user   UUID,
    p_kind   TEXT DEFAULT NULL,
    p_ref_id UUID DEFAULT NULL,
    p_limit  INT DEFAULT 100
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_target UUID;
    v_result JSONB;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF v_actor = 'authenticated' THEN
        v_target := auth.uid();
        IF v_target IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_target := p_user;
    END IF;

    SELECT coalesce(jsonb_agg(row_data ORDER BY vf DESC), '[]'::jsonb)
      INTO v_result
      FROM (
        SELECT jsonb_build_object(
            'id', ce.id, 'kind', ce.kind, 'canonical_key', ce.canonical_key,
            'ref_id', ce.ref_id, 'ref_kind', ce.ref_kind,
            'content', ce.content, 'meta', ce.meta,
            'source_type', ce.source_type, 'confidence', ce.confidence,
            'valid_from', ce.valid_from, 'valid_to', ce.valid_to,
            'revision', ce.revision, 'lang', ce.search_lang
        ) AS row_data,
        ce.valid_from AS vf
          FROM public.context_entities ce
         WHERE ce.user_id = v_target
           AND (p_kind IS NULL OR ce.kind = p_kind)
           AND (p_ref_id IS NULL OR ce.ref_id = p_ref_id)
           AND ce.status NOT IN ('draft', 'retracted')
           AND ce.valid_from <= now()
           AND (ce.valid_to IS NULL OR ce.valid_to > now())
         LIMIT GREATEST(1, LEAST(coalesce(p_limit, 100), 500))
      ) s;
    RETURN v_result;
END;
$$;

-- Hybrid retrieval (D-4): normalized FTS + vector, merged via RRF; degrades to
-- FTS-only when no active embedding model or no query embedding is supplied.
CREATE OR REPLACE FUNCTION public.match_context_embeddings(
    p_user       UUID,
    p_query      TEXT,
    p_embedding  TEXT DEFAULT NULL,   -- '1536 floats, comma separated' → vector(1536)
    p_kind       TEXT DEFAULT NULL,
    p_ref_id     UUID DEFAULT NULL,
    p_match_count INT DEFAULT 10
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor   TEXT := public.r1_actor();
    v_target  UUID;
    v_model   TEXT;
    v_vec     vector(1536);
    v_mode    TEXT := 'fts-only';
    v_oversample INT;
    v_result  JSONB;
BEGIN
    IF v_actor NOT IN ('authenticated', 'service_role') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    IF v_actor = 'authenticated' THEN
        v_target := auth.uid();
        IF v_target IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
    ELSE
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'service_role must pass p_user';
        END IF;
        v_target := p_user;
    END IF;

    SELECT model_key INTO v_model
      FROM public.embedding_models
     WHERE status = 'active';

    IF p_embedding IS NOT NULL AND v_model IS NOT NULL THEN
        BEGIN
            -- pgvector >= 0.7 requires bracketed input ('[a,b,...]'); the callers
            -- send plain comma-separated floats, so normalise both forms here.
            v_vec := ('[' || btrim(p_embedding, '[]') || ']')::vector(1536);
            v_mode := 'hybrid';
        EXCEPTION WHEN others THEN
            -- dimension/type mismatch: degrade to FTS rather than fail reads
            v_vec := NULL;
            v_mode := 'fts-only';
        END;
    END IF;

    SELECT coalesce(jsonb_agg(s.rec ORDER BY s.score DESC), '[]'::jsonb)
      INTO v_result
      FROM (
        WITH base AS (
            SELECT ce.id, ce.kind, ce.canonical_key, ce.ref_id, ce.ref_kind,
                   ce.content, ce.meta, ce.source_type, ce.confidence,
                   ce.valid_from, ce.valid_to, ce.search_lang, ce.search_vector,
                   ce.embedding, ce.embedding_model
              FROM public.context_entities ce
             WHERE ce.user_id = v_target
               AND (p_kind IS NULL OR ce.kind = p_kind)
               AND (p_ref_id IS NULL OR ce.ref_id = p_ref_id)
               AND ce.status NOT IN ('draft', 'retracted')
               AND ce.valid_from <= now()
               AND (ce.valid_to IS NULL OR ce.valid_to > now())
        ),
        fts AS (
            SELECT id,
                   ts_rank(search_vector, websearch_to_tsquery(search_lang::regconfig,
                       CASE search_lang
                           WHEN 'simple' THEN public.r1_normalize_ar(p_query)
                           ELSE public.r1_normalize_latin(p_query)
                       END)) AS f
              FROM base
        ),
        fts_hit AS (
            SELECT id, f FROM fts WHERE f > 0
        ),
        vec_hit AS (
            SELECT id, 1 - (embedding <=> v_vec) AS d
              FROM base
             WHERE v_vec IS NOT NULL
               AND embedding_model = v_model
               AND embedding IS NOT NULL
             ORDER BY embedding <=> v_vec
             LIMIT GREATEST(coalesce(p_match_count, 10), 1) * 3 -- oversample (HNSW + filter)
        ),
        fts_ranked AS (
            SELECT id, row_number() OVER (ORDER BY f DESC) AS rn FROM fts_hit LIMIT 64
        ),
        vec_ranked AS (
            SELECT id, row_number() OVER (ORDER BY d DESC) AS rn FROM vec_hit LIMIT 64
        )
        SELECT jsonb_build_object(
            'id', b.id, 'kind', b.kind, 'canonical_key', b.canonical_key,
            'ref_id', b.ref_id, 'ref_kind', b.ref_kind,
            'content', b.content, 'meta', b.meta,
            'source_type', b.source_type, 'confidence', b.confidence,
            'valid_from', b.valid_from, 'valid_to', b.valid_to,
            'fts_rank', f.rn, 'vec_rank', v.rn,
            'rrf_score', coalesce(1.0 / (60 + f.rn), 0) + coalesce(1.0 / (60 + v.rn), 0)
        ) AS rec,
        -- the fused score must be projected for the outer aggregate to order by
        coalesce(1.0 / (60 + f.rn), 0) + coalesce(1.0 / (60 + v.rn), 0) AS score
          FROM base b
          LEFT JOIN fts_ranked f ON f.id = b.id
          LEFT JOIN vec_ranked v ON v.id = b.id
         WHERE f.rn IS NOT NULL OR v.rn IS NOT NULL
         ORDER BY coalesce(1.0 / (60 + f.rn), 0) + coalesce(1.0 / (60 + v.rn), 0) DESC
         LIMIT GREATEST(1, LEAST(coalesce(p_match_count, 10), 50))
      ) s;

    RETURN jsonb_build_object(
        'retrieval_mode', v_mode,
        'model_key', v_model,
        'query', p_query,
        'user_id', v_target,
        'results', v_result);
END;
$$;

-- Attach/query-time embedding write (service-only; part of the queue path).
CREATE OR REPLACE FUNCTION public.ctx_set_embedding(
    p_entity_id UUID,
    p_model_key TEXT,
    p_embedding TEXT        -- string of 1536 comma-separated floats
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_uid   UUID;
    v_type  TEXT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;

    SELECT format_type(a.atttypid, a.atttypmod) INTO v_type
      FROM pg_attribute a
     WHERE a.attrelid = 'public.context_entities'::regclass
       AND a.attname = 'embedding' AND NOT a.attisdropped;
    IF v_type IS DISTINCT FROM 'vector(1536)' THEN
        RAISE EXCEPTION 'incompatible_storage: column %', v_type;
    END IF;

    UPDATE public.context_entities
       SET embedding = ('[' || btrim(p_embedding, '[]') || ']')::vector(1536),
           embedding_model = p_model_key
     WHERE id = p_entity_id;
    IF NOT FOUND THEN
        RAISE EXCEPTION 'unknown entity %', p_entity_id;
    END IF;
    RETURN jsonb_build_object('status', 'applied', 'entity_id', p_entity_id, 'model_key', p_model_key);
END;
$$;

-- Expiry sweep (cron-facing; user-facing via service_role claims).
CREATE OR REPLACE FUNCTION public.ctx_expire_sweep(
    p_user UUID DEFAULT NULL,
    p_kind TEXT DEFAULT NULL,
    p_limit INT DEFAULT 1000
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_actor TEXT := public.r1_actor();
    v_rows  INT;
BEGIN
    IF v_actor NOT IN ('service_role', 'server', 'authenticated') THEN
        RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
    END IF;
    IF v_actor = 'authenticated' THEN
        -- authenticated sweeps operate on their own scope only
        IF p_user IS NULL THEN
            p_user := auth.uid();
        ELSIF p_user <> auth.uid() THEN
            RAISE EXCEPTION 'forbidden: scope' USING ERRCODE = '42501';
        END IF;
        IF p_user IS NULL THEN
            RAISE EXCEPTION 'forbidden' USING ERRCODE = '42501';
        END IF;
    END IF;

    WITH swept AS (
        UPDATE public.context_entities
           SET status = 'expired', status_changed_at = now()
         WHERE status = 'active'
           AND valid_to IS NOT NULL
           AND valid_to <= now()
           AND (CASE WHEN v_actor = 'authenticated' THEN user_id = auth.uid() ELSE true END)
           AND (p_user IS NULL OR user_id = p_user)
           AND (p_kind IS NULL OR kind = p_kind)
         RETURNING 1
    )
    SELECT count(*) INTO v_rows FROM swept;

    RETURN jsonb_build_object('status', 'applied', 'expired', v_rows, 'swept_at', now());
END;
$$;

-- ---------------------------------------------------------------------------
-- 12. GRANTS / REVOKES (D-17)
-- ---------------------------------------------------------------------------

-- internal + helpers: unreachable by clients
REVOKE ALL ON FUNCTION public._ctx_apply_fact(TEXT, UUID, TEXT, UUID, TEXT, TEXT, NUMERIC, TIMESTAMPTZ, UUID)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public._ctx_reject(UUID, TEXT, TEXT, TEXT, TEXT, TEXT, NUMERIC, TEXT, UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.ctx_assert_ref_owner(UUID, TEXT, UUID)
    FROM PUBLIC, anon, authenticated, service_role;
REVOKE ALL ON FUNCTION public.r1_actor()
    FROM PUBLIC, anon, authenticated, service_role;

-- exposed RPCs: authenticated + service_role only
REVOKE ALL ON FUNCTION public.ctx_upsert(UUID, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ, UUID)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_upsert(UUID, TEXT, TEXT, TEXT, NUMERIC, TIMESTAMPTZ, UUID)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ctx_retract(UUID, TEXT, UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_retract(UUID, TEXT, UUID, TEXT, TEXT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ctx_get_current(UUID, TEXT, UUID, INT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_get_current(UUID, TEXT, UUID, INT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.match_context_embeddings(UUID, TEXT, TEXT, TEXT, UUID, INT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.match_context_embeddings(UUID, TEXT, TEXT, TEXT, UUID, INT)
    TO authenticated, service_role;

REVOKE ALL ON FUNCTION public.ctx_set_embedding(UUID, TEXT, TEXT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_set_embedding(UUID, TEXT, TEXT)
    TO service_role; -- server-side only (authenticated callers never allowed)

REVOKE ALL ON FUNCTION public.ctx_expire_sweep(UUID, TEXT, INT)
    FROM PUBLIC, anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.ctx_expire_sweep(UUID, TEXT, INT)
    TO authenticated, service_role;

NOTIFY pgrst, 'reload schema';
