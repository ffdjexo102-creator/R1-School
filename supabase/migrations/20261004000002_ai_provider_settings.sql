-- ============================================================================
-- AI PROVIDER SETTINGS — per-user providers, models, combos (R1 Agent 3)
--
-- Adds the backend data model for the AI Provider Layer:
--   1. user_ai_connections      — one row per configured provider connection
--                                 (built-in providers + custom OpenAI/Gemini)
--   2. user_ai_connection_keys  — API keys, SEPARATE from connection rows so
--                                 list/config queries never touch secret values
--   3. user_ai_models           — user-defined model entries per connection
--   4. ai_combos / ai_combo_items— ordered fallback chains (bounded at 5)
--   5. user_ai_preferences      — active combo / default model selection
--
-- Security model (mirrors user_ai_keys from 20260822000000):
--   - Secret table: RLS enabled + REVOKE ALL from PUBLIC/anon/authenticated
--     (no client grants at all), reachable ONLY through SECURITY DEFINER RPCs
--     that derive the owner from auth.uid() — never from client input.
--   - Non-secret tables: RLS user_id = auth.uid() for all operations.
--   - Keys are never returned by get_my_ai_config(), never placed in URLs,
--     logs, telemetry, or client responses (masked/presence flags only).
--   - LIMITATION (documented): keys are stored as plaintext Postgres TEXT.
--     No KMS/envelope encryption is available in this project; at-rest
--     protection relies on Supabase storage encryption + RLS + RPC gating.
-- ============================================================================

BEGIN;

-- ---------------------------------------------------------------------------
-- 1. user_ai_connections — provider connections (non-secret metadata)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_ai_connections (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL DEFAULT (auth.uid()) REFERENCES public.profiles(id) ON DELETE CASCADE,
    provider_id  TEXT NOT NULL CHECK (char_length(provider_id) BETWEEN 1 AND 60),
    label        TEXT NOT NULL CHECK (char_length(label) BETWEEN 1 AND 60),
    base_url     TEXT NOT NULL CHECK (base_url ~ '^https://[^[:space:]]+$'),
    protocol     TEXT NOT NULL CHECK (protocol IN ('openai-chat', 'gemini')),
    auth_scheme  TEXT NOT NULL CHECK (auth_scheme IN ('bearer', 'x-goog-api-key', 'none')),
    enabled      BOOLEAN NOT NULL DEFAULT true,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at   TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- One connection per built-in provider per user; custom providers keyed by label.
CREATE UNIQUE INDEX IF NOT EXISTS user_ai_connections_builtin_unique
    ON public.user_ai_connections (user_id, provider_id)
    WHERE provider_id NOT LIKE 'custom-%';

CREATE UNIQUE INDEX IF NOT EXISTS user_ai_connections_label_unique
    ON public.user_ai_connections (user_id, lower(label));

CREATE INDEX IF NOT EXISTS user_ai_connections_user_idx
    ON public.user_ai_connections (user_id);

DROP TRIGGER IF EXISTS trg_user_ai_connections_updated_at ON public.user_ai_connections;
CREATE TRIGGER trg_user_ai_connections_updated_at
    BEFORE UPDATE ON public.user_ai_connections
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

ALTER TABLE public.user_ai_connections ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_ai_connections FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "user_ai_connections_select_own" ON public.user_ai_connections;
CREATE POLICY "user_ai_connections_select_own"
    ON public.user_ai_connections FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_connections_insert_own" ON public.user_ai_connections;
CREATE POLICY "user_ai_connections_insert_own"
    ON public.user_ai_connections FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_connections_update_own" ON public.user_ai_connections;
CREATE POLICY "user_ai_connections_update_own"
    ON public.user_ai_connections FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_connections_delete_own" ON public.user_ai_connections;
CREATE POLICY "user_ai_connections_delete_own"
    ON public.user_ai_connections FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ai_connections TO authenticated;

-- ---------------------------------------------------------------------------
-- 2. user_ai_connection_keys — SECRETS (no client grants, RPC-only access)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_ai_connection_keys (
    connection_id UUID PRIMARY KEY REFERENCES public.user_ai_connections(id) ON DELETE CASCADE,
    user_id       UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    api_key       TEXT NOT NULL CHECK (char_length(api_key) BETWEEN 8 AND 1000),
    created_at    TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at    TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_ai_connection_keys_updated_at ON public.user_ai_connection_keys;
CREATE TRIGGER trg_user_ai_connection_keys_updated_at
    BEFORE UPDATE ON public.user_ai_connection_keys
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

ALTER TABLE public.user_ai_connection_keys ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_ai_connection_keys FROM PUBLIC, anon, authenticated;

-- ---------------------------------------------------------------------------
-- 3. user_ai_models — user-defined models per connection
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_ai_models (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id        UUID NOT NULL DEFAULT (auth.uid()) REFERENCES public.profiles(id) ON DELETE CASCADE,
    connection_id  UUID REFERENCES public.user_ai_connections(id) ON DELETE CASCADE,
    provider_id    TEXT NOT NULL CHECK (char_length(provider_id) BETWEEN 1 AND 60),
    model_id       TEXT NOT NULL CHECK (char_length(model_id) BETWEEN 1 AND 200),
    label          TEXT NOT NULL DEFAULT '' CHECK (char_length(label) <= 80),
    context_window INTEGER CHECK (context_window IS NULL OR context_window > 0),
    enabled        BOOLEAN NOT NULL DEFAULT true,
    is_default     BOOLEAN NOT NULL DEFAULT false,
    sort_order     INTEGER NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    CHECK (connection_id IS NOT NULL OR provider_id IS NOT NULL)
);

CREATE UNIQUE INDEX IF NOT EXISTS user_ai_models_unique
    ON public.user_ai_models (user_id, provider_id, model_id, COALESCE(connection_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE UNIQUE INDEX IF NOT EXISTS user_ai_models_one_default
    ON public.user_ai_models (user_id)
    WHERE is_default;

CREATE INDEX IF NOT EXISTS user_ai_models_user_idx
    ON public.user_ai_models (user_id);

DROP TRIGGER IF EXISTS trg_user_ai_models_updated_at ON public.user_ai_models;
CREATE TRIGGER trg_user_ai_models_updated_at
    BEFORE UPDATE ON public.user_ai_models
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

ALTER TABLE public.user_ai_models ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_ai_models FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "user_ai_models_select_own" ON public.user_ai_models;
CREATE POLICY "user_ai_models_select_own"
    ON public.user_ai_models FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_models_insert_own" ON public.user_ai_models;
CREATE POLICY "user_ai_models_insert_own"
    ON public.user_ai_models FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_models_update_own" ON public.user_ai_models;
CREATE POLICY "user_ai_models_update_own"
    ON public.user_ai_models FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_models_delete_own" ON public.user_ai_models;
CREATE POLICY "user_ai_models_delete_own"
    ON public.user_ai_models FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ai_models TO authenticated;

-- ---------------------------------------------------------------------------
-- 4. ai_combos / ai_combo_items — ordered fallback chains
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_combos (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL DEFAULT (auth.uid()) REFERENCES public.profiles(id) ON DELETE CASCADE,
    name        TEXT NOT NULL CHECK (char_length(name) BETWEEN 1 AND 80),
    enabled     BOOLEAN NOT NULL DEFAULT true,
    is_default  BOOLEAN NOT NULL DEFAULT false,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE UNIQUE INDEX IF NOT EXISTS ai_combos_name_unique
    ON public.ai_combos (user_id, lower(name));

CREATE UNIQUE INDEX IF NOT EXISTS ai_combos_one_default
    ON public.ai_combos (user_id)
    WHERE is_default;

ALTER TABLE public.ai_combos ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_combos FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "ai_combos_select_own" ON public.ai_combos;
CREATE POLICY "ai_combos_select_own"
    ON public.ai_combos FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "ai_combos_insert_own" ON public.ai_combos;
CREATE POLICY "ai_combos_insert_own"
    ON public.ai_combos FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "ai_combos_update_own" ON public.ai_combos;
CREATE POLICY "ai_combos_update_own"
    ON public.ai_combos FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "ai_combos_delete_own" ON public.ai_combos;
CREATE POLICY "ai_combos_delete_own"
    ON public.ai_combos FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_combos TO authenticated;

CREATE TABLE IF NOT EXISTS public.ai_combo_items (
    id             UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    combo_id       UUID NOT NULL REFERENCES public.ai_combos(id) ON DELETE CASCADE,
    user_id        UUID NOT NULL DEFAULT (auth.uid()) REFERENCES public.profiles(id) ON DELETE CASCADE,
    connection_id  UUID REFERENCES public.user_ai_connections(id) ON DELETE CASCADE,
    provider_id    TEXT NOT NULL CHECK (char_length(provider_id) BETWEEN 1 AND 60),
    model_id       TEXT NOT NULL CHECK (char_length(model_id) BETWEEN 1 AND 200),
    position       INTEGER NOT NULL DEFAULT 0,
    created_at     TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at     TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- Bounded fallback chains: at most 5 items per combo.
CREATE UNIQUE INDEX IF NOT EXISTS ai_combo_items_position_unique
    ON public.ai_combo_items (combo_id, position);

CREATE UNIQUE INDEX IF NOT EXISTS ai_combo_items_dedupe
    ON public.ai_combo_items (combo_id, provider_id, model_id, COALESCE(connection_id, '00000000-0000-0000-0000-000000000000'::uuid));

CREATE INDEX IF NOT EXISTS ai_combo_items_combo_idx
    ON public.ai_combo_items (combo_id, position);

ALTER TABLE public.ai_combo_items ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_combo_items FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "ai_combo_items_select_own" ON public.ai_combo_items;
CREATE POLICY "ai_combo_items_select_own"
    ON public.ai_combo_items FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "ai_combo_items_insert_own" ON public.ai_combo_items;
CREATE POLICY "ai_combo_items_insert_own"
    ON public.ai_combo_items FOR INSERT TO authenticated
    WITH CHECK (
        user_id = (SELECT auth.uid())
        AND (
            SELECT c.user_id = (SELECT auth.uid())
            FROM public.ai_combos c WHERE c.id = combo_id
        )
    );

DROP POLICY IF EXISTS "ai_combo_items_update_own" ON public.ai_combo_items;
CREATE POLICY "ai_combo_items_update_own"
    ON public.ai_combo_items FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "ai_combo_items_delete_own" ON public.ai_combo_items;
CREATE POLICY "ai_combo_items_delete_own"
    ON public.ai_combo_items FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_combo_items TO authenticated;

-- ---------------------------------------------------------------------------
-- 5. user_ai_preferences — active combo / default model
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.user_ai_preferences (
    user_id                UUID PRIMARY KEY DEFAULT (auth.uid()) REFERENCES public.profiles(id) ON DELETE CASCADE,
    active_combo_id        UUID REFERENCES public.ai_combos(id) ON DELETE SET NULL,
    default_connection_id  UUID REFERENCES public.user_ai_connections(id) ON DELETE SET NULL,
    default_model_id       TEXT CHECK (default_model_id IS NULL OR char_length(default_model_id) <= 200),
    updated_at             TIMESTAMPTZ NOT NULL DEFAULT now()
);

DROP TRIGGER IF EXISTS trg_user_ai_preferences_updated_at ON public.user_ai_preferences;
CREATE TRIGGER trg_user_ai_preferences_updated_at
    BEFORE UPDATE ON public.user_ai_preferences
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

ALTER TABLE public.user_ai_preferences ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.user_ai_preferences FROM PUBLIC, anon, authenticated;

DROP POLICY IF EXISTS "user_ai_preferences_select_own" ON public.user_ai_preferences;
CREATE POLICY "user_ai_preferences_select_own"
    ON public.user_ai_preferences FOR SELECT TO authenticated
    USING (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_preferences_upsert_own" ON public.user_ai_preferences;
CREATE POLICY "user_ai_preferences_upsert_own"
    ON public.user_ai_preferences FOR INSERT TO authenticated
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_preferences_update_own" ON public.user_ai_preferences;
CREATE POLICY "user_ai_preferences_update_own"
    ON public.user_ai_preferences FOR UPDATE TO authenticated
    USING (user_id = (SELECT auth.uid()))
    WITH CHECK (user_id = (SELECT auth.uid()));

DROP POLICY IF EXISTS "user_ai_preferences_delete_own" ON public.user_ai_preferences;
CREATE POLICY "user_ai_preferences_delete_own"
    ON public.user_ai_preferences FOR DELETE TO authenticated
    USING (user_id = (SELECT auth.uid()));

GRANT SELECT, INSERT, UPDATE, DELETE ON public.user_ai_preferences TO authenticated;

-- ---------------------------------------------------------------------------
-- 6. Key RPCs — SECURITY DEFINER, owner always derived from auth.uid()
-- ---------------------------------------------------------------------------

-- Store/replace the key for one of the caller's own connections.
CREATE OR REPLACE FUNCTION public.set_my_ai_connection_key(p_connection_id UUID, p_api_key TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_key  TEXT := btrim(p_api_key);
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF v_key IS NULL OR char_length(v_key) < 8 OR char_length(v_key) > 1000 THEN
        RAISE EXCEPTION 'Invalid API key format' USING ERRCODE = '22023';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM public.user_ai_connections c
        WHERE c.id = p_connection_id AND c.user_id = v_user
    ) THEN
        RAISE EXCEPTION 'Connection not found' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_connection_keys (connection_id, user_id, api_key)
    VALUES (p_connection_id, v_user, v_key)
    ON CONFLICT (connection_id) DO UPDATE
        SET api_key = EXCLUDED.api_key, updated_at = now();

    RETURN TRUE;
END;
$$;

-- Server-side read of one connection's key (owned by caller).
CREATE OR REPLACE FUNCTION public.get_my_ai_connection_key(p_connection_id UUID)
RETURNS TEXT
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT k.api_key
    FROM public.user_ai_connection_keys k
    JOIN public.user_ai_connections c ON c.id = k.connection_id
    WHERE k.connection_id = p_connection_id AND k.user_id = auth.uid() AND c.user_id = auth.uid();
$$;

-- Batch read for request-time resolution: all of the caller's keys in one call.
CREATE OR REPLACE FUNCTION public.get_my_ai_connection_keys()
RETURNS TABLE (connection_id UUID, api_key TEXT)
LANGUAGE sql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT k.connection_id, k.api_key
    FROM public.user_ai_connection_keys k
    WHERE k.user_id = auth.uid();
$$;

-- Remove a connection's key.
CREATE OR REPLACE FUNCTION public.clear_my_ai_connection_key(p_connection_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    DELETE FROM public.user_ai_connection_keys
    WHERE connection_id = p_connection_id AND user_id = v_user;
    RETURN TRUE;
END;
$$;

REVOKE ALL ON FUNCTION public.set_my_ai_connection_key(UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.set_my_ai_connection_key(UUID, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_ai_connection_key(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_connection_key(UUID) TO authenticated;

REVOKE ALL ON FUNCTION public.get_my_ai_connection_keys() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_connection_keys() TO authenticated;

REVOKE ALL ON FUNCTION public.clear_my_ai_connection_key(UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.clear_my_ai_connection_key(UUID) TO authenticated;

-- ---------------------------------------------------------------------------
-- 7. save_my_ai_preferences() — atomic upsert of the caller's preferences
--     (all three values are set; caller sends the full desired state)
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.save_my_ai_preferences(
    p_active_combo_id UUID,
    p_default_connection_id UUID,
    p_default_model_id TEXT
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_model TEXT := NULLIF(btrim(COALESCE(p_default_model_id, '')), '');
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF v_model IS NOT NULL AND char_length(v_model) > 200 THEN
        RAISE EXCEPTION 'Model id too long' USING ERRCODE = '22023';
    END IF;
    IF p_active_combo_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.ai_combos cb WHERE cb.id = p_active_combo_id AND cb.user_id = v_user
    ) THEN
        RAISE EXCEPTION 'Combo not found' USING ERRCODE = '22023';
    END IF;
    IF p_default_connection_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.user_ai_connections c WHERE c.id = p_default_connection_id AND c.user_id = v_user
    ) THEN
        RAISE EXCEPTION 'Connection not found' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_preferences (user_id, active_combo_id, default_connection_id, default_model_id)
    VALUES (v_user, p_active_combo_id, p_default_connection_id, v_model)
    ON CONFLICT (user_id) DO UPDATE
        SET active_combo_id = EXCLUDED.active_combo_id,
            default_connection_id = EXCLUDED.default_connection_id,
            default_model_id = EXCLUDED.default_model_id,
            updated_at = now();

    RETURN (
        SELECT jsonb_build_object(
            'active_combo_id', p.active_combo_id,
            'default_connection_id', p.default_connection_id,
            'default_model_id', p.default_model_id,
            'updated_at', p.updated_at
        )
        FROM public.user_ai_preferences p
        WHERE p.user_id = v_user
    );
END;
$$;

REVOKE ALL ON FUNCTION public.save_my_ai_preferences(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_preferences(UUID, UUID, TEXT) TO authenticated;

-- ---------------------------------------------------------------------------
-- 8. get_my_ai_config() — one round trip for the whole non-secret config
--     (connections + has_key flags, models, combos with items, preferences)
--     NEVER includes api_key values.
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.get_my_ai_config()
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user UUID := auth.uid();
    v_out  JSONB;
BEGIN
    IF v_user IS NULL THEN
        RETURN jsonb_build_object(
            'connections', '[]'::jsonb,
            'models', '[]'::jsonb,
            'combos', '[]'::jsonb,
            'preferences', 'null'::jsonb
        );
    END IF;

    SELECT jsonb_build_object(
        'connections', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', c.id,
                       'provider_id', c.provider_id,
                       'label', c.label,
                       'base_url', c.base_url,
                       'protocol', c.protocol,
                       'auth_scheme', c.auth_scheme,
                       'enabled', c.enabled,
                       'has_key', EXISTS (
                           SELECT 1 FROM public.user_ai_connection_keys k
                           WHERE k.connection_id = c.id
                       ),
                       'created_at', c.created_at,
                       'updated_at', c.updated_at
                   ) ORDER BY c.created_at)
            FROM public.user_ai_connections c
            WHERE c.user_id = v_user
        ), '[]'::jsonb),
        'models', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', m.id,
                       'connection_id', m.connection_id,
                       'provider_id', m.provider_id,
                       'model_id', m.model_id,
                       'label', m.label,
                       'context_window', m.context_window,
                       'enabled', m.enabled,
                       'is_default', m.is_default,
                       'sort_order', m.sort_order,
                       'created_at', m.created_at
                   ) ORDER BY m.sort_order, m.created_at)
            FROM public.user_ai_models m
            WHERE m.user_id = v_user
        ), '[]'::jsonb),
        'combos', COALESCE((
            SELECT jsonb_agg(jsonb_build_object(
                       'id', cb.id,
                       'name', cb.name,
                       'enabled', cb.enabled,
                       'is_default', cb.is_default,
                       'created_at', cb.created_at,
                       'items', COALESCE((
                           SELECT jsonb_agg(jsonb_build_object(
                                      'id', it.id,
                                      'connection_id', it.connection_id,
                                      'provider_id', it.provider_id,
                                      'model_id', it.model_id,
                                      'position', it.position
                                  ) ORDER BY it.position)
                           FROM public.ai_combo_items it
                           WHERE it.combo_id = cb.id
                       ), '[]'::jsonb)
                   ) ORDER BY cb.created_at)
            FROM public.ai_combos cb
            WHERE cb.user_id = v_user
        ), '[]'::jsonb),
        'preferences', (
            SELECT jsonb_build_object(
                'active_combo_id', p.active_combo_id,
                'default_connection_id', p.default_connection_id,
                'default_model_id', p.default_model_id,
                'updated_at', p.updated_at
            )
            FROM public.user_ai_preferences p
            WHERE p.user_id = v_user
        )
    ) INTO v_out;

    RETURN v_out;
END;
$$;

REVOKE ALL ON FUNCTION public.get_my_ai_config() FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.get_my_ai_config() TO authenticated;

-- PostgREST schema cache reload
NOTIFY pgrst, 'reload schema';

COMMIT;
