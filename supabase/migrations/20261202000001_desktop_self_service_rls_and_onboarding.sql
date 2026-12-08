-- ============================================================================
-- 20261202000001 — Desktop self-service onboarding RPC, free-plan RPC, and
--                  owner-scoped storage.objects RLS policies
-- ============================================================================
-- Why this migration exists:
--   R1 University Desktop runs the complete Next.js server locally without
--   SUPABASE_SERVICE_ROLE_KEY. Single-user operations run with the caller's
--   authenticated Supabase session via least-privilege RLS and hardened
--   SECURITY DEFINER RPCs:
--     1. public.submit_my_welcome_onboarding(...) — self-scoped Welcome
--        completion RPC that validates non-empty assessment inputs, recomputes
--        breakdown/score server-side, and updates ONLY auth.uid().
--     2. public.select_my_free_plan(p_billing_period) — self-scoped FREE plan
--        selection RPC; paid plans still require promotion/launch/payment.
--     3. Owner-scoped RLS policies on storage.objects for private buckets:
--        r1-files, presentation-images, work-files, assets, r1tube-media.
--
-- Security invariants preserved:
--   * No table-level SELECT or UPDATE is re-granted on public.profiles.
--   * No anon access is opened to any private bucket or onboarding function.
--   * storage.objects.owner_id is TEXT on this project; path checks use
--     auth.uid()::text and parent-table ownership predicates avoid raw ::uuid
--     casts on arbitrary object keys.
-- ============================================================================

BEGIN;

-- ----------------------------------------------------------------------------
-- 1. Hardened self-service Welcome onboarding completion RPC
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.submit_my_welcome_onboarding(
    p_first_name             TEXT,
    p_last_name              TEXT,
    p_education_level        TEXT,
    p_specialization         TEXT DEFAULT NULL,
    p_academic_year          TEXT DEFAULT NULL,
    p_questions              JSONB DEFAULT '[]'::jsonb,
    p_answers                JSONB DEFAULT '[]'::jsonb,
    p_source                 TEXT DEFAULT 'gemini',
    p_insufficient_evidence  BOOLEAN DEFAULT FALSE,
    p_reason                 TEXT DEFAULT NULL,
    p_recommendation         TEXT DEFAULT ''
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid            UUID := auth.uid();
    v_first          TEXT := btrim(coalesce(p_first_name, ''));
    v_last           TEXT := btrim(coalesce(p_last_name, ''));
    v_display        TEXT;
    v_spec           TEXT := NULLIF(left(btrim(coalesce(p_specialization, '')), 80), '');
    v_year_raw       TEXT := NULLIF(btrim(coalesce(p_academic_year, '')), '');
    v_year           TEXT;
    v_source         TEXT := CASE WHEN p_source = 'fallback' THEN 'fallback' ELSE 'gemini' END;
    v_insufficient   BOOLEAN := coalesce(p_insufficient_evidence, FALSE) OR v_source = 'fallback';
    v_stage          INTEGER;
    v_total          INTEGER;
    v_correct        INTEGER;
    v_pct            INTEGER;
    v_breakdown      JSONB;
    v_strong         JSONB;
    v_weak           JSONB;
    v_recommendation TEXT := left(btrim(coalesce(p_recommendation, '')), 1000);
    v_snapshot       JSONB;
    v_now            TIMESTAMPTZ := now();
    v_q              JSONB;
    v_a              JSONB;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated.' USING ERRCODE = '42501';
    END IF;

    IF char_length(v_first) < 1 OR char_length(v_first) > 60 THEN
        RAISE EXCEPTION 'Invalid first name.' USING ERRCODE = '22023';
    END IF;
    IF char_length(v_last) < 1 OR char_length(v_last) > 60 THEN
        RAISE EXCEPTION 'Invalid last name.' USING ERRCODE = '22023';
    END IF;
    IF p_education_level NOT IN ('primary', 'middle', 'secondary', 'baccalaureate', 'university', 'other') THEN
        RAISE EXCEPTION 'Invalid education level.' USING ERRCODE = '22023';
    END IF;

    IF p_questions IS NULL OR jsonb_typeof(p_questions) <> 'array'
       OR jsonb_array_length(p_questions) < 1 OR jsonb_array_length(p_questions) > 20 THEN
        RAISE EXCEPTION 'Assessment questions are required.' USING ERRCODE = '22023';
    END IF;
    IF p_answers IS NULL OR jsonb_typeof(p_answers) <> 'array'
       OR jsonb_array_length(p_answers) < 1 OR jsonb_array_length(p_answers) > 20 THEN
        RAISE EXCEPTION 'Assessment answers are required.' USING ERRCODE = '22023';
    END IF;

    -- Structural validation prevents empty/forged one-call bypass payloads.
    FOR v_q IN SELECT value FROM jsonb_array_elements(p_questions) LOOP
        IF jsonb_typeof(v_q) <> 'object'
           OR btrim(coalesce(v_q->>'id', '')) = ''
           OR btrim(coalesce(v_q->>'prompt', '')) = ''
           OR coalesce(v_q->>'question_type', '') NOT IN ('multiple_choice', 'passage', 'ordering', 'matching') THEN
            RAISE EXCEPTION 'Malformed assessment question.' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    FOR v_a IN SELECT value FROM jsonb_array_elements(p_answers) LOOP
        IF jsonb_typeof(v_a) <> 'object'
           OR btrim(coalesce(v_a->>'questionId', '')) = ''
           OR btrim(coalesce(v_a->>'subject', '')) = ''
           OR jsonb_typeof(v_a->'correct') <> 'boolean' THEN
            RAISE EXCEPTION 'Malformed assessment answer.' USING ERRCODE = '22023';
        END IF;
    END LOOP;

    v_year := CASE
        WHEN v_year_raw IN ('1', '2', '3', '4', '5', '6', 'master', 'phd') THEN v_year_raw
        ELSE NULL
    END;

    v_stage := CASE p_education_level
        WHEN 'primary' THEN 1
        WHEN 'middle' THEN 1
        WHEN 'secondary' THEN 2
        WHEN 'baccalaureate' THEN 2
        WHEN 'university' THEN 3
        ELSE NULL
    END;

    v_display := btrim(v_first || ' ' || v_last);
    v_total := jsonb_array_length(p_answers);

    SELECT count(*)::int INTO v_correct
      FROM jsonb_array_elements(p_answers) AS elem
     WHERE coalesce((elem->>'correct')::boolean, FALSE);

    v_pct := CASE WHEN v_total > 0 THEN round((v_correct::numeric / v_total::numeric) * 100)::int ELSE 0 END;

    WITH per_subject AS (
        SELECT
            elem->>'subject' AS subject,
            count(*)::int AS total,
            count(*) FILTER (WHERE coalesce((elem->>'correct')::boolean, FALSE))::int AS correct
        FROM jsonb_array_elements(p_answers) AS elem
        GROUP BY elem->>'subject'
    ),
    scored AS (
        SELECT
            subject,
            total,
            correct,
            round((correct::numeric / greatest(total, 1)::numeric) * 100)::int AS pct
        FROM per_subject
        ORDER BY pct DESC, subject ASC
    )
    SELECT
        coalesce(
            jsonb_agg(jsonb_build_object('subject', subject, 'total', total, 'correct', correct, 'pct', pct) ORDER BY pct DESC, subject ASC),
            '[]'::jsonb
        ),
        coalesce(jsonb_agg(subject ORDER BY pct DESC, subject ASC) FILTER (WHERE pct >= 70), '[]'::jsonb),
        coalesce(jsonb_agg(subject ORDER BY pct DESC, subject ASC) FILTER (WHERE pct < 50), '[]'::jsonb)
    INTO v_breakdown, v_strong, v_weak
    FROM scored;

    IF v_insufficient THEN
        v_strong := '[]'::jsonb;
        v_weak := '[]'::jsonb;
    END IF;

    IF v_recommendation = '' THEN
        IF v_insufficient THEN
            v_recommendation := format(
                'Offline general placement (%s%%). This was not an AI diagnostic — connect your Gemini key and retry for an accurate specialized placement. R1 will use a conservative starting point and refine as you learn.',
                v_pct
            );
        ELSIF v_pct >= 80 THEN
            v_recommendation := format('Strong performance overall (%s%%). You are ready for accelerated material.', v_pct);
        ELSIF v_pct >= 55 THEN
            v_recommendation := format('Solid foundation (%s%%). R1 will set your Stage to consolidate weak areas first.', v_pct);
        ELSE
            v_recommendation := format('Foundational level identified (%s%%). R1 will start with core concepts and build progressively.', v_pct);
        END IF;
    END IF;

    v_snapshot := jsonb_build_object(
        'educationLevel', p_education_level,
        'specialization', v_spec,
        'academicYear', v_year,
        'questions', p_questions,
        'answers', p_answers,
        'scoredAt', v_now,
        'score', jsonb_build_object(
            'total', v_total,
            'correct', v_correct,
            'pct', v_pct,
            'breakdown', v_breakdown
        ),
        'strongSubjects', v_strong,
        'weakSubjects', v_weak,
        'recommendation', v_recommendation,
        'source', v_source,
        'insufficient_evidence', v_insufficient,
        'reason', p_reason
    );

    UPDATE public.profiles
       SET display_name             = v_display,
           first_name               = v_first,
           last_name                = v_last,
           education_level          = p_education_level,
           education_specialization = v_spec,
           academic_year            = v_year,
           welcome_assessment       = v_snapshot,
           r1_onboarded             = TRUE,
           r1_onboarded_at          = v_now,
           declared_stage           = coalesce(v_stage, declared_stage),
           declared_stage_at        = CASE WHEN v_stage IS NOT NULL THEN v_now ELSE declared_stage_at END,
           updated_at               = v_now
     WHERE id = v_uid;

    IF NOT FOUND THEN
        RAISE EXCEPTION 'Profile not found for authenticated user.' USING ERRCODE = 'P0002';
    END IF;

    RETURN jsonb_build_object(
        'ok', TRUE,
        'score', jsonb_build_object('total', v_total, 'correct', v_correct, 'pct', v_pct),
        'breakdown', v_breakdown,
        'strongSubjects', v_strong,
        'weakSubjects', v_weak,
        'recommendation', v_recommendation
    );
END;
$$;

REVOKE ALL ON FUNCTION public.submit_my_welcome_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT, BOOLEAN, TEXT, TEXT)
    FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.submit_my_welcome_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT, BOOLEAN, TEXT, TEXT)
    TO authenticated;

-- ----------------------------------------------------------------------------
-- 2. Self-scoped FREE plan selection RPC (never grants paid tiers)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.select_my_free_plan(
    p_billing_period TEXT DEFAULT 'monthly'
)
RETURNS JSONB
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
DECLARE
    v_uid    UUID := auth.uid();
    v_period TEXT := CASE WHEN p_billing_period IN ('monthly', '3months', 'yearly') THEN p_billing_period ELSE 'monthly' END;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Not authenticated.' USING ERRCODE = '42501';
    END IF;

    INSERT INTO public.user_subscriptions (
        user_id, plan, billing_period, status, source, granted_at, access_expires_at, updated_at
    )
    VALUES (
        v_uid, 'FREE', v_period, 'active', NULL, NULL, NULL, now()
    )
    ON CONFLICT (user_id) DO UPDATE SET
        plan              = 'FREE',
        billing_period    = EXCLUDED.billing_period,
        status            = 'active',
        source            = NULL,
        granted_at        = NULL,
        access_expires_at = NULL,
        updated_at        = now();

    RETURN jsonb_build_object(
        'ok', TRUE,
        'plan', 'FREE',
        'billingPeriod', v_period
    );
END;
$$;

REVOKE ALL ON FUNCTION public.select_my_free_plan(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.select_my_free_plan(TEXT) TO authenticated;

-- ----------------------------------------------------------------------------
-- 3. Owner-scoped storage.objects RLS policies for private R1 buckets
--    Guarded with to_regclass so plain Postgres test containers remain valid.
-- ----------------------------------------------------------------------------
DO $storage$
BEGIN
    IF to_regclass('storage.buckets') IS NOT NULL THEN
        INSERT INTO storage.buckets (id, name, public)
        VALUES
            ('r1-files', 'r1-files', false),
            ('presentation-images', 'presentation-images', false),
            ('work-files', 'work-files', false),
            ('assets', 'assets', false),
            ('r1tube-media', 'r1tube-media', false)
        ON CONFLICT (id) DO NOTHING;
    END IF;

    IF to_regclass('storage.objects') IS NULL THEN
        RAISE NOTICE 'storage.objects not present; skipping storage object policies';
        RETURN;
    END IF;

    -- 3a. r1-files: {ownerId}/{fileId}/v{version}/{sanitizedName}
    DROP POLICY IF EXISTS "r1_files_storage_select_own" ON storage.objects;
    CREATE POLICY "r1_files_storage_select_own" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'r1-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "r1_files_storage_insert_own" ON storage.objects;
    CREATE POLICY "r1_files_storage_insert_own" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'r1-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "r1_files_storage_update_own" ON storage.objects;
    CREATE POLICY "r1_files_storage_update_own" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'r1-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = auth.uid()::text
        )
        WITH CHECK (
            bucket_id = 'r1-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "r1_files_storage_delete_own" ON storage.objects;
    CREATE POLICY "r1_files_storage_delete_own" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'r1-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = auth.uid()::text
        );

    -- 3b. presentation-images: presentations/{presentationId}/{filename}
    DROP POLICY IF EXISTS "presentation_images_select_own" ON storage.objects;
    CREATE POLICY "presentation_images_select_own" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'presentation-images'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'presentations'
            AND EXISTS (
                SELECT 1 FROM public.presentations p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND p.creator_id = auth.uid()
            )
        );

    DROP POLICY IF EXISTS "presentation_images_insert_own" ON storage.objects;
    CREATE POLICY "presentation_images_insert_own" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'presentation-images'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'presentations'
            AND EXISTS (
                SELECT 1 FROM public.presentations p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND p.creator_id = auth.uid()
            )
        );

    DROP POLICY IF EXISTS "presentation_images_update_own" ON storage.objects;
    CREATE POLICY "presentation_images_update_own" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'presentation-images'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'presentations'
            AND EXISTS (
                SELECT 1 FROM public.presentations p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND p.creator_id = auth.uid()
            )
        )
        WITH CHECK (
            bucket_id = 'presentation-images'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'presentations'
            AND EXISTS (
                SELECT 1 FROM public.presentations p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND p.creator_id = auth.uid()
            )
        );

    DROP POLICY IF EXISTS "presentation_images_delete_own" ON storage.objects;
    CREATE POLICY "presentation_images_delete_own" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'presentation-images'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'presentations'
            AND EXISTS (
                SELECT 1 FROM public.presentations p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND p.creator_id = auth.uid()
            )
        );

    -- 3c. work-files: projects/{projectId}/files/{fileId}
    DROP POLICY IF EXISTS "work_files_storage_select_member" ON storage.objects;
    CREATE POLICY "work_files_storage_select_member" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'work-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'projects'
            AND EXISTS (
                SELECT 1 FROM public.work_projects p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND public.work_can_read_project(p.id)
            )
        );

    DROP POLICY IF EXISTS "work_files_storage_insert_editor" ON storage.objects;
    CREATE POLICY "work_files_storage_insert_editor" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'work-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'projects'
            AND EXISTS (
                SELECT 1 FROM public.work_projects p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND public.work_can_write_project(p.id)
            )
        );

    DROP POLICY IF EXISTS "work_files_storage_update_editor" ON storage.objects;
    CREATE POLICY "work_files_storage_update_editor" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'work-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'projects'
            AND EXISTS (
                SELECT 1 FROM public.work_projects p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND public.work_can_write_project(p.id)
            )
        )
        WITH CHECK (
            bucket_id = 'work-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'projects'
            AND EXISTS (
                SELECT 1 FROM public.work_projects p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND public.work_can_write_project(p.id)
            )
        );

    DROP POLICY IF EXISTS "work_files_storage_delete_editor" ON storage.objects;
    CREATE POLICY "work_files_storage_delete_editor" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'work-files'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'projects'
            AND EXISTS (
                SELECT 1 FROM public.work_projects p
                WHERE p.id::text = (storage.foldername(name))[2]
                  AND public.work_can_write_project(p.id)
            )
        );

    -- 3d. assets: u/{ownerId}/{sha256}.{ext}
    DROP POLICY IF EXISTS "assets_storage_select_own" ON storage.objects;
    CREATE POLICY "assets_storage_select_own" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'assets'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'u'
            AND (storage.foldername(name))[2] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "assets_storage_insert_own" ON storage.objects;
    CREATE POLICY "assets_storage_insert_own" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'assets'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'u'
            AND (storage.foldername(name))[2] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "assets_storage_update_own" ON storage.objects;
    CREATE POLICY "assets_storage_update_own" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'assets'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'u'
            AND (storage.foldername(name))[2] = auth.uid()::text
        )
        WITH CHECK (
            bucket_id = 'assets'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'u'
            AND (storage.foldername(name))[2] = auth.uid()::text
        );

    DROP POLICY IF EXISTS "assets_storage_delete_own" ON storage.objects;
    CREATE POLICY "assets_storage_delete_own" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'assets'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'u'
            AND (storage.foldername(name))[2] = auth.uid()::text
        );

    -- 3e. r1tube-media: banners/{userId}.{ext} and videos/{videoId}/source.* | thumb.*
    DROP POLICY IF EXISTS "r1tube_media_banner_select_authenticated" ON storage.objects;
    CREATE POLICY "r1tube_media_banner_select_authenticated" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND (storage.foldername(name))[1] = 'banners'
        );

    DROP POLICY IF EXISTS "r1tube_media_banner_insert_own" ON storage.objects;
    CREATE POLICY "r1tube_media_banner_insert_own" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'banners'
            AND (
                name = 'banners/' || auth.uid()::text || '.jpg'
                OR name = 'banners/' || auth.uid()::text || '.png'
                OR name = 'banners/' || auth.uid()::text || '.webp'
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_banner_update_own" ON storage.objects;
    CREATE POLICY "r1tube_media_banner_update_own" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'banners'
            AND (
                name = 'banners/' || auth.uid()::text || '.jpg'
                OR name = 'banners/' || auth.uid()::text || '.png'
                OR name = 'banners/' || auth.uid()::text || '.webp'
            )
        )
        WITH CHECK (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'banners'
            AND (
                name = 'banners/' || auth.uid()::text || '.jpg'
                OR name = 'banners/' || auth.uid()::text || '.png'
                OR name = 'banners/' || auth.uid()::text || '.webp'
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_banner_delete_own" ON storage.objects;
    CREATE POLICY "r1tube_media_banner_delete_own" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'banners'
            AND (
                name = 'banners/' || auth.uid()::text || '.jpg'
                OR name = 'banners/' || auth.uid()::text || '.png'
                OR name = 'banners/' || auth.uid()::text || '.webp'
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_video_select_allowed" ON storage.objects;
    CREATE POLICY "r1tube_media_video_select_allowed" ON storage.objects
        FOR SELECT TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'videos'
            AND EXISTS (
                SELECT 1 FROM public.r1tube_videos v
                WHERE v.id::text = (storage.foldername(name))[2]
                  AND (
                      v.owner_id = auth.uid()
                      OR public.is_admin()
                      OR (
                          v.status = 'published'
                          AND (
                              v.access_mode = 'free'
                              OR name LIKE 'videos/' || v.id::text || '/thumb.%'
                          )
                      )
                  )
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_video_insert_own" ON storage.objects;
    CREATE POLICY "r1tube_media_video_insert_own" ON storage.objects
        FOR INSERT TO authenticated
        WITH CHECK (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'videos'
            AND EXISTS (
                SELECT 1 FROM public.r1tube_videos v
                WHERE v.id::text = (storage.foldername(name))[2]
                  AND v.owner_id = auth.uid()
                  AND v.status IN ('draft', 'rejected')
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_video_update_own" ON storage.objects;
    CREATE POLICY "r1tube_media_video_update_own" ON storage.objects
        FOR UPDATE TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'videos'
            AND EXISTS (
                SELECT 1 FROM public.r1tube_videos v
                WHERE v.id::text = (storage.foldername(name))[2]
                  AND v.owner_id = auth.uid()
                  AND v.status IN ('draft', 'rejected')
            )
        )
        WITH CHECK (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'videos'
            AND EXISTS (
                SELECT 1 FROM public.r1tube_videos v
                WHERE v.id::text = (storage.foldername(name))[2]
                  AND v.owner_id = auth.uid()
                  AND v.status IN ('draft', 'rejected')
            )
        );

    DROP POLICY IF EXISTS "r1tube_media_video_delete_own" ON storage.objects;
    CREATE POLICY "r1tube_media_video_delete_own" ON storage.objects
        FOR DELETE TO authenticated
        USING (
            bucket_id = 'r1tube-media'
            AND auth.uid() IS NOT NULL
            AND (storage.foldername(name))[1] = 'videos'
            AND EXISTS (
                SELECT 1 FROM public.r1tube_videos v
                WHERE v.id::text = (storage.foldername(name))[2]
                  AND v.owner_id = auth.uid()
                  AND v.status IN ('draft', 'rejected')
            )
        );
END $storage$;

NOTIFY pgrst, 'reload schema';

COMMIT;

-- ============================================================================
-- ROLLBACK PROCEDURE — execute manually if reverting this migration
-- ============================================================================
-- BEGIN;
-- REVOKE EXECUTE ON FUNCTION public.submit_my_welcome_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT, BOOLEAN, TEXT, TEXT) FROM authenticated;
-- DROP FUNCTION IF EXISTS public.submit_my_welcome_onboarding(TEXT, TEXT, TEXT, TEXT, TEXT, JSONB, JSONB, TEXT, BOOLEAN, TEXT, TEXT);
-- REVOKE EXECUTE ON FUNCTION public.select_my_free_plan(TEXT) FROM authenticated;
-- DROP FUNCTION IF EXISTS public.select_my_free_plan(TEXT);
-- DROP POLICY IF EXISTS "r1_files_storage_select_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1_files_storage_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1_files_storage_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1_files_storage_delete_own" ON storage.objects;
-- DROP POLICY IF EXISTS "presentation_images_select_own" ON storage.objects;
-- DROP POLICY IF EXISTS "presentation_images_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "presentation_images_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "presentation_images_delete_own" ON storage.objects;
-- DROP POLICY IF EXISTS "work_files_storage_select_member" ON storage.objects;
-- DROP POLICY IF EXISTS "work_files_storage_insert_editor" ON storage.objects;
-- DROP POLICY IF EXISTS "work_files_storage_update_editor" ON storage.objects;
-- DROP POLICY IF EXISTS "work_files_storage_delete_editor" ON storage.objects;
-- DROP POLICY IF EXISTS "assets_storage_select_own" ON storage.objects;
-- DROP POLICY IF EXISTS "assets_storage_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "assets_storage_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "assets_storage_delete_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_banner_select_authenticated" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_banner_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_banner_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_banner_delete_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_video_select_allowed" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_video_insert_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_video_update_own" ON storage.objects;
-- DROP POLICY IF EXISTS "r1tube_media_video_delete_own" ON storage.objects;
-- NOTIFY pgrst, 'reload schema';
-- COMMIT;
