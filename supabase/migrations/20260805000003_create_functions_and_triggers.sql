-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000003: Stored Procedures, Functions & Database Triggers
-- Tech Stack: PL/pgSQL Stored Procedures, Gamification Math, RAG Vector Search, Audit Triggers
-- ============================================================================

-- ============================================================================
-- 1. UTILITY TRIGGERS (Auto Update Timestamp & Profile Creation)
-- ============================================================================

-- Function: Automatically update updated_at column
CREATE OR REPLACE FUNCTION public.fn_update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply timestamp trigger to key mutable tables
CREATE OR REPLACE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_schools_updated_at BEFORE UPDATE ON public.schools FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_courses_updated_at BEFORE UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_community_posts_updated_at BEFORE UPDATE ON public.community_posts FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_ai_conversations_updated_at BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- Function: Auto-create public.profiles when auth.users signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_default_role_id UUID;
    v_username VARCHAR(50);
BEGIN
    v_username := COALESCE(NEW.raw_user_meta_data->>'username', 'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8));
    
    -- Insert profile
    INSERT INTO public.profiles (id, display_name, username, phone_number, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'display_name', 'Student'),
        v_username,
        NEW.phone,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
    )
    ON CONFLICT (id) DO NOTHING;

    -- Assign default 'student' role
    SELECT id INTO v_default_role_id FROM public.roles WHERE name = 'student' LIMIT 1;
    IF v_default_role_id IS NOT NULL THEN
        INSERT INTO public.user_roles (user_id, role_id)
        VALUES (NEW.id, v_default_role_id)
        ON CONFLICT DO NOTHING;
    END IF;

    -- Initialize default user settings
    INSERT INTO public.settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users table
CREATE OR REPLACE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. GAMIFICATION & XP CALCULATION ENGINE
-- ============================================================================

-- Procedure: Add XP and calculate level progression
CREATE OR REPLACE FUNCTION public.add_xp_to_user(
    p_user_id UUID,
    p_amount INT,
    p_source_type VARCHAR(100),
    p_source_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT ''
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN) AS $$
DECLARE
    v_old_xp INT;
    v_new_xp INT;
    v_old_level INT;
    v_new_level INT;
    v_is_leveled_up BOOLEAN := FALSE;
BEGIN
    -- Get current XP and level
    SELECT xp_total, current_level INTO v_old_xp, v_old_level
    FROM public.profiles
    WHERE id = p_user_id FOR UPDATE;

    IF v_old_xp IS NULL THEN
        RAISE EXCEPTION 'User profile with ID % not found.', p_user_id;
    END IF;

    v_new_xp := v_old_xp + p_amount;
    IF v_new_xp < 0 THEN v_new_xp := 0; END IF;

    -- Level math equation: Level = Floor(Sqrt(XP / 100)) + 1
    v_new_level := FLOOR(SQRT(v_new_xp / 100.0)) + 1;

    IF v_new_level > v_old_level THEN
        v_is_leveled_up := TRUE;
    END IF;

    -- Update profile
    UPDATE public.profiles
    SET xp_total = v_new_xp,
        current_level = v_new_level
    WHERE id = p_user_id;

    -- Record transaction ledger
    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, description)
    VALUES (p_user_id, p_amount, p_source_type, p_source_id, p_description);

    -- Insert in-app notification if leveled up
    IF v_is_leveled_up THEN
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            p_user_id,
            'Level Up!',
            'Congratulations! You reached Level ' || v_new_level || '!',
            'level_up',
            jsonb_build_object('old_level', v_old_level, 'new_level', v_new_level)
        );
    END IF;

    RETURN QUERY SELECT v_new_xp, v_new_level, v_is_leveled_up;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- 3. AI VECTOR SEARCH (RAG COSINE MATCHING)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.match_course_embeddings(
    query_embedding vector(1536),
    match_threshold FLOAT DEFAULT 0.7,
    match_count INT DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    course_id UUID,
    lesson_id UUID,
    content_chunk TEXT,
    similarity FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        ce.id,
        ce.course_id,
        ce.lesson_id,
        ce.content_chunk,
        1 - (ce.embedding <=> query_embedding) AS similarity
    FROM public.course_embeddings ce
    WHERE 1 - (ce.embedding <=> query_embedding) > match_threshold
    ORDER BY ce.embedding <=> query_embedding
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================================
-- 4. AUDIT LOGGING TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_audit_log_changes()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.audit_logs (actor_id, table_name, operation, old_data, new_data)
    VALUES (
        auth.uid(),
        TG_TABLE_NAME,
        TG_OP,
        CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
        CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
    );
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;
