-- ─── AI model selection: per-feature model preferences ──────────────────────
-- Extends the EXISTING user_ai_preferences row (no new tables) with a
-- feature-keyed map so a learner can use one model for Study Assistance and
-- another for Presentation Generation:
--
--   feature_models = {
--     "tutor":        {"model_id": "...", "connection_id": "uuid-or-null"},
--     "presentation": {"model_id": "...", "connection_id": null}
--   }
--
-- Selection priority (enforced server-side in src/lib/ai/model-selection):
--   1. explicit model on the request (validated against the user's config)
--   2. feature_models[feature]        (this column)
--   3. default_model_id / active combo / saved models (unchanged)

-- 1. Column ---------------------------------------------------------------------------
ALTER TABLE public.user_ai_preferences
    ADD COLUMN IF NOT EXISTS feature_models JSONB NOT NULL DEFAULT '{}'::jsonb;

ALTER TABLE public.user_ai_preferences
    DROP CONSTRAINT IF EXISTS user_ai_preferences_feature_models_object;

ALTER TABLE public.user_ai_preferences
    ADD CONSTRAINT user_ai_preferences_feature_models_object
    CHECK (jsonb_typeof(feature_models) = 'object');

-- 2. save_my_ai_feature_model(p_feature, p_model_id, p_connection_id) ------------------
--    NULL/empty model clears the feature's override (falls back to the global default).
--    Ownership comes from auth.uid(); a referenced connection must belong to the caller.
CREATE OR REPLACE FUNCTION public.save_my_ai_feature_model(
    p_feature TEXT,
    p_model_id TEXT,
    p_connection_id UUID DEFAULT NULL
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_user    UUID := auth.uid();
    v_feature TEXT := NULLIF(btrim(COALESCE(p_feature, '')), '');
    v_model   TEXT := NULLIF(btrim(COALESCE(p_model_id, '')), '');
    v_map     JSONB;
BEGIN
    IF v_user IS NULL THEN
        RAISE EXCEPTION 'Not authenticated' USING ERRCODE = '42501';
    END IF;
    IF v_feature IS NULL OR char_length(v_feature) > 40 OR v_feature !~ '^[a-z][a-z0-9-]*$' THEN
        RAISE EXCEPTION 'Invalid feature key' USING ERRCODE = '22023';
    END IF;
    IF v_model IS NOT NULL AND char_length(v_model) > 200 THEN
        RAISE EXCEPTION 'Model id too long' USING ERRCODE = '22023';
    END IF;
    IF p_connection_id IS NOT NULL AND v_model IS NULL THEN
        RAISE EXCEPTION 'Connection without a model' USING ERRCODE = '22023';
    END IF;
    IF p_connection_id IS NOT NULL AND NOT EXISTS (
        SELECT 1 FROM public.user_ai_connections c
        WHERE c.id = p_connection_id AND c.user_id = v_user
    ) THEN
        RAISE EXCEPTION 'Connection not found' USING ERRCODE = '22023';
    END IF;

    INSERT INTO public.user_ai_preferences (user_id)
    VALUES (v_user)
    ON CONFLICT (user_id) DO NOTHING;

    UPDATE public.user_ai_preferences p
    SET feature_models = CASE
            WHEN v_model IS NULL THEN p.feature_models - v_feature
            ELSE p.feature_models || jsonb_build_object(
                    v_feature,
                    jsonb_build_object('model_id', v_model, 'connection_id', p_connection_id))
        END,
        updated_at = now()
    WHERE p.user_id = v_user
    RETURNING feature_models INTO v_map;

    RETURN COALESCE(v_map, '{}'::jsonb);
END;
$$;

REVOKE ALL ON FUNCTION public.save_my_ai_feature_model(TEXT, TEXT, UUID) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_feature_model(TEXT, TEXT, UUID) TO authenticated;

-- 3. save_my_ai_preferences() — same signature; now also echoes feature_models so the
--    client keeps one preference shape (the upsert itself never touches the column).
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
            'feature_models', COALESCE(p.feature_models, '{}'::jsonb),
            'updated_at', p.updated_at
        )
        FROM public.user_ai_preferences p
        WHERE p.user_id = v_user
    );
END;
$$;

REVOKE ALL ON FUNCTION public.save_my_ai_preferences(UUID, UUID, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.save_my_ai_preferences(UUID, UUID, TEXT) TO authenticated;

-- 4. get_my_ai_config() — one round trip, now including feature_models.
--    NEVER includes api_key values.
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
                'feature_models', COALESCE(p.feature_models, '{}'::jsonb),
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
