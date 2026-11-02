-- ============================================================================
-- R1 University — Plan v2.3, M1–M5 P0 TEST SUITE (local validation)
--
-- Run AFTER: context-test-shim.sql, then migrations 20261031000001..05.
-- Every assertion is executed against a real PostgreSQL server; nothing here is
-- a mock. Prints PASS/FAIL notices and aborts on the first failure.
--
-- Concurrency races (same-key writes, activation races, attach-vs-GC) need two
-- sessions and live in scripts/context-concurrency-tests.ps1 instead.
-- ============================================================================
\set ON_ERROR_STOP on
SET client_min_messages TO NOTICE;

-- ---------------------------------------------------------------------------
-- 0. assertion helpers
-- ---------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.t_assert(p_cond BOOLEAN, p_label TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_cond IS NOT TRUE THEN
        RAISE EXCEPTION 'FAIL: %', p_label USING ERRCODE = '99001';
    END IF;
    RAISE NOTICE 'PASS: %', p_label;
END $$;

CREATE OR REPLACE FUNCTION public.t_assert_eq(p_actual TEXT, p_expected TEXT, p_label TEXT)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    IF p_actual IS DISTINCT FROM p_expected THEN
        RAISE EXCEPTION 'FAIL: % (got %, expected %)', p_label, coalesce(p_actual, '<null>'), coalesce(p_expected, '<null>') USING ERRCODE = '99001';
    END IF;
    RAISE NOTICE 'PASS: %', p_label;
END $$;

CREATE OR REPLACE FUNCTION public.t_expect_error(p_sql TEXT, p_label TEXT, p_state TEXT DEFAULT NULL)
RETURNS VOID LANGUAGE plpgsql AS $$
DECLARE v_state TEXT;
BEGIN
    EXECUTE p_sql;
    RAISE EXCEPTION 'FAIL (expected an error, none raised): %', p_label USING ERRCODE = '99001';
EXCEPTION
    WHEN OTHERS THEN
        GET STACKED DIAGNOSTICS v_state = RETURNED_SQLSTATE;
        IF v_state = '99001' THEN RAISE; END IF;
        IF p_state IS NOT NULL AND v_state <> p_state THEN
            RAISE EXCEPTION 'FAIL (sqlstate % , expected %): %', v_state, p_state, p_label USING ERRCODE = '99001';
        END IF;
        RAISE NOTICE 'PASS (rejected, sqlstate %): %', v_state, p_label;
END $$;

-- simulate a PostgREST request: set the signature-verified claims GUC, and
-- model admin-ness the way production does — through user_roles membership,
-- never through a claim. (The real public.is_admin() reads user_roles→roles.)
CREATE OR REPLACE FUNCTION public.t_act(p_role TEXT, p_sub UUID DEFAULT NULL, p_admin BOOLEAN DEFAULT false)
RETURNS VOID LANGUAGE plpgsql AS $$
BEGIN
    PERFORM set_config('request.jwt.claims',
        jsonb_strip_nulls(jsonb_build_object(
            'role', p_role,
            'sub', p_sub))::text,
        true);
    IF p_sub IS NOT NULL THEN
        IF p_admin THEN
            INSERT INTO public.user_roles (user_id, role_id)
            SELECT p_sub, r.id FROM public.roles r WHERE r.name = 'admin'
            ON CONFLICT DO NOTHING;
        ELSE
            DELETE FROM public.user_roles ur
             USING public.roles r
             WHERE ur.user_id = p_sub AND ur.role_id = r.id
               AND r.name IN ('admin', 'super_admin');
        END IF;
    END IF;
END $$;

-- The role-switching suite (S13) runs as anon/authenticated/service_role, so the
-- assertion helpers must be executable by those roles. t_act is intentionally
-- NOT granted: it mutates role membership and is a setup-only helper.
GRANT EXECUTE ON FUNCTION public.t_assert(BOOLEAN, TEXT)           TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.t_assert_eq(TEXT, TEXT, TEXT)     TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION public.t_expect_error(TEXT, TEXT, TEXT)  TO anon, authenticated, service_role;

\echo '=== S1: schema, registry, and structural invariants ==='
DO $$
DECLARE v INT; v_txt TEXT;
BEGIN
    -- registry (D-1 / D-13)
    SELECT count(*) INTO v FROM public.embedding_models WHERE status = 'active';
    PERFORM public.t_assert(v = 1, 'S1 exactly one active embedding model');
    PERFORM public.t_assert_eq((SELECT model_key FROM public.embedding_models WHERE status = 'active'),
                               'gemini-embedding-001@1536', 'S1 D-1 primary pick is active');
    PERFORM public.t_assert((SELECT status FROM public.embedding_models WHERE model_key = 'text-embedding-3-small@1536') = 'registered',
                            'S1 alternate model registered (switchable, not active)');
    PERFORM public.t_assert(to_regclass('public.ux_embedding_single_active') IS NOT NULL, 'S1 at-most-one-active index present');
    PERFORM public.t_assert((SELECT count(*) FROM public.embedding_model_events WHERE action = 'bootstrap') = 1, 'S1 bootstrap audited');

    -- context_kinds registry (D-20)
    SELECT count(*) INTO v FROM public.context_kinds;
    PERFORM public.t_assert(v = 11, 'S1 context_kinds seeded (11)');
    PERFORM public.t_assert((SELECT count(*) FROM public.context_kinds WHERE ownership = 'system' AND user_writes = 'none') >= 1,
                            'S1 user_writes=none tier represented');
    PERFORM public.t_assert((SELECT count(*) FROM public.context_kinds WHERE ownership = 'system' AND user_writes = 'correction_only') >= 1,
                            'S1 user_writes=correction_only tier represented');
    PERFORM public.t_assert((SELECT count(*) FROM public.context_kinds WHERE ownership = 'system' AND user_writes = 'full') >= 1,
                            'S1 user_writes=full tier represented');
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.context_kinds (kind,label,ownership,class) VALUES ('bad','bad','nope','keyed')$q$,
        'S1 context_kinds ownership CHECK rejects unknown tier', '23514');

    -- structural: one active slot per (user,kind,key)
    PERFORM public.t_assert(to_regclass('public.ux_ctx_fact_active') IS NOT NULL, 'S1 active-slot partial unique present');
    PERFORM public.t_assert(to_regclass('public.idx_ctx_fts') IS NOT NULL, 'S1 FTS GIN index present');
    PERFORM public.t_assert(to_regclass('public.idx_ctx_vector') IS NOT NULL, 'S1 HNSW vector index present');
    PERFORM public.t_assert_eq((SELECT a.amname FROM pg_class c JOIN pg_am a ON a.oid = c.relam WHERE c.oid = 'public.idx_ctx_vector'::regclass),
                               'hnsw', 'S1 vector index is HNSW');
    PERFORM public.t_assert(to_regclass('public.idx_ctx_expiring') IS NOT NULL, 'S1 expiry candidate index present');
    PERFORM public.t_assert(to_regclass('public.idx_ctx_retrievable') IS NOT NULL, 'S1 retrieval index present');

    -- embedding storage type (D-7 / P0-7)
    PERFORM public.t_assert_eq((SELECT format_type(a.atttypid, a.atttypmod) FROM pg_attribute a
                                 WHERE a.attrelid = 'public.context_entities'::regclass AND a.attname = 'embedding' AND NOT a.attisdropped),
                               'vector(1536)', 'S1 embedding column is vector(1536)');
    PERFORM public.t_assert_eq(public.embedding_storage_type(), 'vector(1536)', 'S1 embedding_storage_type() agrees');

    -- asset tables + backstops
    PERFORM public.t_assert(to_regclass('public.ux_asset_sources_url') IS NOT NULL, 'S1 asset_sources url dedupe index present');
    PERFORM public.t_assert(to_regclass('public.ux_ai_memory_key') IS NOT NULL, 'S1 new ai_memory uniqueness present');

    -- RLS enabled on every protected table
    FOR v_txt IN SELECT unnest(ARRAY[
        'context_entities','context_kinds','context_conflict_log',
        'embedding_models','embedding_model_events','model_capability_probes',
        'asset_blobs','asset_sources','presentation_assets','ai_memory'])
    LOOP
        PERFORM public.t_assert((SELECT relrowsecurity FROM pg_class WHERE oid = ('public.' || v_txt)::regclass),
                                'S1 RLS enabled on ' || v_txt);
    END LOOP;
END $$;

\echo '=== S2: SECURITY DEFINER privilege model (D-17) ==='
DO $$
DECLARE r RECORD; v_priv RECORD;
BEGIN
    -- internal writer/helper functions: unreachable by any client role
    FOR r IN SELECT unnest(ARRAY[
        'public._ctx_apply_fact(text,uuid,text,uuid,text,text,numeric,timestamptz,uuid)',
        'public._ctx_reject(uuid,text,text,text,text,text,numeric,text,uuid,text,text)',
        'public.ctx_assert_ref_owner(uuid,text,uuid)',
        'public.r1_actor()',
        'public.embedding_storage_type()',
        'public.fn_ai_memory_revision()']) AS f
    LOOP
        PERFORM public.t_assert(NOT has_function_privilege('authenticated', r.f, 'EXECUTE'), 'S2 authenticated denied ' || r.f);
        PERFORM public.t_assert(NOT has_function_privilege('anon',          r.f, 'EXECUTE'), 'S2 anon denied ' || r.f);
        PERFORM public.t_assert(NOT has_function_privilege('service_role',  r.f, 'EXECUTE'), 'S2 service_role denied ' || r.f);
    END LOOP;

    -- server-only RPCs: no authenticated EXECUTE
    FOR r IN SELECT unnest(ARRAY[
        'public.ctx_set_embedding(uuid,text,text)',
        'public.record_capability_evidence(text,text,text,text,text,text)',
        'public.asset_reap_pending(text,text,interval)',
        'public.asset_gc_step(text,boolean)',
        'public.asset_gc_finalize(text)',
        'public.asset_register(uuid,text,text,bigint,text)',
        'public.asset_confirm(text,uuid,boolean,text)']) AS f
    LOOP
        PERFORM public.t_assert(NOT has_function_privilege('authenticated', r.f, 'EXECUTE'), 'S2 authenticated denied ' || r.f);
        PERFORM public.t_assert(NOT has_function_privilege('anon',          r.f, 'EXECUTE'), 'S2 anon denied ' || r.f);
        PERFORM public.t_assert(has_function_privilege('service_role',      r.f, 'EXECUTE'), 'S2 service_role allowed ' || r.f);
    END LOOP;

    -- user-facing RPCs: authenticated + service_role
    FOR r IN SELECT unnest(ARRAY[
        'public.ctx_upsert(uuid,text,text,text,numeric,timestamptz,uuid)',
        'public.ctx_retract(uuid,text,uuid,text,text)',
        'public.ctx_get_current(uuid,text,uuid,int)',
        'public.match_context_embeddings(uuid,text,text,text,uuid,int)',
        'public.ctx_expire_sweep(uuid,text,int)',
        'public.resolve_capability(text,text,text)',
        'public.admin_activate_embedding_model(text,text,text)',
        'public.get_active_embedding_model()',
        'public.embedding_registry_health()',
        'public.asset_attach(uuid,uuid,text,text)',
        'public.asset_source_add(uuid,text,text,text,text)']) AS f
    LOOP
        PERFORM public.t_assert(has_function_privilege('authenticated', r.f, 'EXECUTE'), 'S2 authenticated allowed ' || r.f);
        PERFORM public.t_assert(has_function_privilege('service_role',  r.f, 'EXECUTE'), 'S2 service_role allowed ' || r.f);
        PERFORM public.t_assert(NOT has_function_privilege('anon',      r.f, 'EXECUTE'), 'S2 anon denied ' || r.f);
    END LOOP;

    -- protected tables: no direct client DML
    FOR r IN SELECT unnest(ARRAY[
        'context_entities','context_kinds','context_conflict_log',
        'embedding_models','embedding_model_events','model_capability_probes',
        'asset_blobs','asset_sources','presentation_assets','ai_memory']) AS t
    LOOP
        FOR v_priv IN SELECT unnest(ARRAY['SELECT','INSERT','UPDATE','DELETE']) AS p LOOP
            PERFORM public.t_assert(NOT has_table_privilege('authenticated', 'public.' || r.t, v_priv.p),
                                    format('S2 authenticated %s denied on %s', v_priv.p, r.t));
            PERFORM public.t_assert(NOT has_table_privilege('anon', 'public.' || r.t, v_priv.p),
                                    format('S2 anon %s denied on %s', v_priv.p, r.t));
        END LOOP;
    END LOOP;
END $$;

\echo '=== S3: source eligibility + resolution matrix ==='
DO $$
DECLARE v JSONB;
BEGIN
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');

    v := public.ctx_upsert(NULL, 'prefer_output_language', 'English', 'user_statement');
    PERFORM public.t_assert(v->>'status' = 'applied' AND v->>'decision' = 'inserted', 'S3 user-owned keyed accepts user_statement');

    v := public.ctx_upsert(NULL, 'curriculum_note', 'note', 'user_statement');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 system(none) rejects user_statement');

    v := public.ctx_upsert(NULL, 'progress_diagnosis', 'diag', 'user_statement');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 system(correction_only) rejects user_statement');

    v := public.ctx_upsert(NULL, 'progress_diagnosis', 'diag', 'user_correction');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S3 system(correction_only) accepts user_correction');

    v := public.ctx_upsert(NULL, 'adaptive_plan', 'plan', 'user_statement');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S3 system(full) accepts user_statement');

    v := public.ctx_upsert(NULL, 'derived_learning_profile', 'profile', 'user_statement');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 extracted rejects user_statement');

    -- 'derived'/'extraction' are trusted tiers: authenticated can never claim them
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_upsert(NULL, 'derived_learning_profile', 'profile', 'derived')$q$,
        'S3 authenticated cannot claim a derived source', '42501');

    -- authenticated may not claim a trusted source tier
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_upsert(NULL, 'adaptive_plan', 'x', 'system')$q$,
        'S3 authenticated cannot claim system source', '42501');

    v := public.ctx_upsert(NULL, 'prefer_design_style', '   ', 'user_statement');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 empty content rejected');

    -- cross-user ref injection must be refused (deck belongs to user B)
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_upsert(NULL, 'deck_note', 'x', 'user_statement', NULL, NULL, 'bbbbbbbb-0000-0000-0000-000000000001'::uuid)$q$,
        'S3 cross-user presentation ref forbidden', '42501');

    v := public.ctx_upsert(NULL, 'deck_note', 'note A', 'user_statement', NULL, NULL, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid);
    PERFORM public.t_assert(v->>'status' = 'applied', 'S3 own presentation ref accepted');

    v := public.ctx_upsert(NULL, 'prefer_design_style', 'minimal', 'user_statement', NULL, NULL, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid);
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 keyed kind with ref_id rejected (shape)');

    v := public.ctx_upsert(NULL, 'presentation_requirements', 'reqs', 'user_statement');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 ref_bound kind without ref_id rejected (shape)');

    -- service_role: extracted tier is server-writable, but confidence required
    PERFORM public.t_act('service_role', NULL);
    v := public.ctx_upsert('11111111-1111-1111-1111-111111111111', 'derived_learning_profile', 'profile', 'derived');
    PERFORM public.t_assert(v->>'decision' = 'rejected_by_policy', 'S3 extracted rejects confidence-less derived (server path)');

    v := public.ctx_upsert('11111111-1111-1111-1111-111111111111', 'derived_learning_profile', 'profile', 'derived', 0.70);
    PERFORM public.t_assert(v->>'status' = 'applied', 'S3 extracted accepts confidence-bearing derived');

    v := public.ctx_upsert('11111111-1111-1111-1111-111111111111', 'course_topic_stats', 'stats',
                           'extraction', 0.80, NULL, 'aaaaaaaa-0000-0000-0000-000000000001'::uuid);
    PERFORM public.t_assert(v->>'status' IN ('applied','rejected'), 'S3 service_role extraction path executes (ref kind course is trusted)');

    -- service_role must target an existing user
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_upsert('99999999-9999-9999-9999-999999999999', 'prefer_output_language', 'x', 'user_statement')$q$,
        'S3 service_role rejects unknown target user');
END $$;

\echo '=== S4: atomic apply / supersession / windows / retraction ==='
DO $$
DECLARE
    v1 JSONB; v2 JSONB; v3 JSONB; v4 JSONB;
    id1 UUID; id2 UUID; inc RECORD; n INT;
BEGIN
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');

    v1 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'short', 'user_statement');
    id1 := (v1->>'entity_id')::UUID;
    PERFORM public.t_assert(v1->>'decision' = 'inserted', 'S4 first fact inserted');
    PERFORM public.t_assert((v1->>'revision')::INT = 1, 'S4 first revision is 1');

    v2 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'long', 'user_statement', NULL, now() + interval '1 hour');
    id2 := (v2->>'entity_id')::UUID;
    PERFORM public.t_assert(v2->>'decision' = 'superseded_incumbent', 'S4 later same-authority write supersedes');
    PERFORM public.t_assert((v2->>'superseded_id')::UUID = id1, 'S4 supersession reports incumbent id');
    PERFORM public.t_assert((v2->>'revision')::INT = 2, 'S4 revision increments');

    SELECT * INTO inc FROM public.context_entities WHERE id = id1;
    PERFORM public.t_assert(inc.status = 'superseded', 'S4 incumbent marked superseded');
    PERFORM public.t_assert(inc.superseded_by = id2, 'S4 incumbent points at successor');
    PERFORM public.t_assert(inc.valid_to IS NOT NULL AND inc.valid_to = (SELECT valid_from FROM public.context_entities WHERE id = id2),
                            'S4 incumbent window closed at successor valid_from (half-open)');

    SELECT count(*) INTO n FROM public.context_entities
     WHERE user_id = '11111111-1111-1111-1111-111111111111'
       AND kind = 'prefer_presentation_depth' AND status = 'active';
    PERFORM public.t_assert(n = 1, 'S4 exactly one active row per slot');

    -- idempotency: identical content in the same slot
    v3 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'long', 'user_statement', NULL, now() + interval '2 hours');
    PERFORM public.t_assert(v3->>'status' = 'duplicate' AND v3->>'decision' = 'duplicated', 'S4 identical content is a duplicate no-op');
    PERFORM public.t_assert((v3->>'entity_id')::UUID = id2, 'S4 duplicate reports the surviving entity');

    -- equal authority, older timestamp
    v4 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'older', 'user_statement', NULL, now() - interval '1 hour');
    PERFORM public.t_assert(v4->>'decision' = 'rejected_stale_timestamp', 'S4 equal authority older timestamp rejected');

    -- equal authority, identical timestamp
    v4 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'tie', 'user_statement', NULL,
                            (SELECT valid_from FROM public.context_entities WHERE id = id2));
    PERFORM public.t_assert(v4->>'decision' = 'rejected_equal_precedence', 'S4 equal authority identical timestamp rejected');

    -- authority beats chronology: a user_correction with an OLDER valid_from wins
    v4 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'corrected', 'user_correction', NULL, now() - interval '2 hours');
    PERFORM public.t_assert(v4->>'decision' = 'superseded_incumbent', 'S4 higher authority supersedes despite older timestamp');

    -- and a lower-authority statement can no longer displace the correction
    v4 := public.ctx_upsert(NULL, 'prefer_presentation_depth', 'weaker', 'user_statement', NULL, now() + interval '1 day');
    PERFORM public.t_assert(v4->>'decision' = 'rejected_lower_authority', 'S4 lower authority rejected regardless of time');

    -- retraction
    v4 := public.ctx_retract(NULL, 'prefer_presentation_depth', NULL, NULL, 'user changed mind');
    PERFORM public.t_assert((v4->>'retracted')::INT >= 1, 'S4 retract transitions the active fact');
    SELECT count(*) INTO n FROM public.context_entities
     WHERE user_id = '11111111-1111-1111-1111-111111111111'
       AND kind = 'prefer_presentation_depth' AND status = 'active';
    PERFORM public.t_assert(n = 0, 'S4 no active row remains after retraction');

    -- rejection/decision audit trail is durable
    SELECT count(*) INTO n FROM public.context_conflict_log
     WHERE user_id = '11111111-1111-1111-1111-111111111111'
       AND decision IN ('inserted','superseded_incumbent','duplicated','rejected_stale_timestamp','rejected_equal_precedence','rejected_lower_authority','retracted');
    PERFORM public.t_assert(n >= 7, 'S4 conflict log records every decision class');
END $$;

\echo '=== S5: retrieval — FTS-only degradation, hybrid, Arabic, isolation ==='
DO $$
DECLARE
    v JSONB; n INT; res JSONB; h TEXT; emb TEXT; eid UUID;
BEGIN
    emb := array_to_string(array_fill(0.02::float8, ARRAY[1536]), ',');

    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');

    -- FTS-only (no query embedding supplied)
    v := public.match_context_embeddings(NULL, 'English');
    PERFORM public.t_assert(v->>'retrieval_mode' = 'fts-only', 'S5 no embedding ⇒ fts-only mode');
    PERFORM public.t_assert(jsonb_array_length(v->'results') >= 1, 'S5 fts-only still returns lexical matches');

    -- malformed / wrong-dimension embedding must degrade, never fail
    v := public.match_context_embeddings(NULL, 'English', array_to_string(array_fill(0.02::float8, ARRAY[3]), ','));
    PERFORM public.t_assert(v->>'retrieval_mode' = 'fts-only', 'S5 wrong-dimension embedding degrades to fts-only');

    -- attach a real 1536-dim embedding (service_role path) and go hybrid
    SELECT id INTO eid FROM public.context_entities
     WHERE user_id = '11111111-1111-1111-1111-111111111111'
       AND kind = 'prefer_output_language' AND status = 'active' LIMIT 1;

    PERFORM public.t_act('service_role', NULL);
    v := public.ctx_set_embedding(eid, 'gemini-embedding-001@1536', emb);
    PERFORM public.t_assert(v->>'status' = 'applied', 'S5 service_role attaches embedding');

    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    v := public.match_context_embeddings(NULL, 'English', emb);
    PERFORM public.t_assert(v->>'retrieval_mode' = 'hybrid', 'S5 valid embedding ⇒ hybrid mode');
    PERFORM public.t_assert((v->'results'->0->>'vec_rank') IS NOT NULL, 'S5 hybrid results carry vec_rank (RRF fusion)');

    -- embedding pair-check invariant
    PERFORM public.t_expect_error(
        format($q$UPDATE public.context_entities SET embedding_model = NULL WHERE id = %L$q$, eid),
        'S5 embedding without model violates pair-check', '23514');

    -- Arabic normalization + FTS
    v := public.ctx_upsert(NULL, 'profile_note', 'أحمد يدرس الرياضيات', 'user_statement');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S5 Arabic fact stored');
    PERFORM public.t_assert_eq((SELECT search_lang FROM public.context_entities WHERE id = (v->>'entity_id')::uuid),
                               'simple', 'S5 Arabic routes to simple ts config');
    PERFORM public.t_assert_eq(public.r1_normalize_ar('أَحْمَد'), public.r1_normalize_ar('احمد'),
                               'S5 Arabic normalizer folds alef + strips tashkeel');

    v := public.match_context_embeddings(NULL, 'احمد');
    PERFORM public.t_assert(jsonb_array_length(v->'results') >= 1, 'S5 Arabic query matches despite diacritics/alef variants');

    -- isolation: user A never sees user B's facts
    PERFORM public.t_act('service_role', NULL);
    v := public.ctx_upsert('22222222-2222-2222-2222-222222222222', 'profile_note', 'B private note', 'user_statement');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S5 user B fact stored via service_role');

    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    v := public.ctx_get_current(NULL);
    PERFORM public.t_assert(NOT (v::text LIKE '%B private note%'), 'S5 ctx_get_current is user-isolated');
    PERFORM public.t_assert(v->0->>'user_id' IS NULL, 'S5 ctx_get_current does not leak user_id column');

    -- authenticated cannot read another user's scope by passing p_user
    v := public.ctx_get_current('22222222-2222-2222-2222-222222222222');
    PERFORM public.t_assert(NOT (v::text LIKE '%B private note%'), 'S5 authenticated p_user argument cannot widen scope');

    -- future-dated fact is invisible now
    v := public.ctx_upsert(NULL, 'deck_note', 'future note', 'user_statement', NULL, now() + interval '1 day',
                           'aaaaaaaa-0000-0000-0000-000000000001'::uuid);
    PERFORM public.t_assert(v->>'status' = 'applied', 'S5 future-dated fact accepted');
    v := public.ctx_get_current('aaaaaaaa-1111-1111-1111-111111111111', 'deck_note', 'aaaaaaaa-0000-0000-0000-000000000001'::uuid);
    PERFORM public.t_assert(NOT (v::text LIKE '%future note%'), 'S5 future-dated fact excluded from current reads');

    -- expiry sweep scope discipline
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_expire_sweep('22222222-2222-2222-2222-222222222222', NULL, 10)$q$,
        'S5 authenticated sweep cannot target another user', '42501');
    v := public.ctx_expire_sweep(NULL, NULL, 10);
    PERFORM public.t_assert(v->>'status' = 'applied', 'S5 authenticated sweep on own scope succeeds');
END $$;

\echo '=== S6: capability evidence layers (D-12) ==='
DO $$
DECLARE v JSONB;
BEGIN
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');

    v := public.resolve_capability('gemini', 'gemini-embedding-001', 'embeddings');
    PERFORM public.t_assert(v->>'state' = 'supported' AND v->>'layer' = 'curated', 'S6 curated baseline resolves supported');
    PERFORM public.t_assert((v->>'narrowing_only')::boolean = false, 'S6 curated path reports narrowing_only=false');

    -- admin disable is absolute and cannot be overridden by evidence
    INSERT INTO public.ai_provider_configs (provider, name, model_id, base_url, disabled_capabilities)
    VALUES ('gemini', 'gemini embedding', 'gemini-embedding-001', 'https://example.test', ARRAY['embeddings']);
    v := public.resolve_capability('gemini', 'gemini-embedding-001', 'embeddings');
    PERFORM public.t_assert(v->>'state' = 'unsupported' AND v->>'layer' = 'admin_disable', 'S6 admin disable wins over curated');
    PERFORM public.t_assert((v->>'narrowing_only')::boolean = true, 'S6 admin disable flagged narrowing_only');
    DELETE FROM public.ai_provider_configs WHERE model_id = 'gemini-embedding-001' AND provider = 'gemini';

    PERFORM public.t_expect_error(
        $q$INSERT INTO public.ai_provider_configs (provider, name, model_id, base_url, disabled_capabilities)
           VALUES ('gemini','x','y','https://example.test', ARRAY['bogus'])$q$,
        'S6 disabled_capabilities CHECK rejects unknown capability', '23514');

    -- runtime evidence outranks probe/remote/curated
    PERFORM public.t_act('service_role', NULL);
    v := public.record_capability_evidence('openai', 'gpt-image-1', 'vision', 'unsupported', 'runtime', 'HTTP 404 model_not_found');
    PERFORM public.t_assert(v->>'status' = 'recorded' AND (v->>'rank')::int = 4, 'S6 runtime evidence recorded at rank 4');
    v := public.record_capability_evidence('openai', 'gpt-image-1', 'vision', 'supported', 'probe', 'probe ok');
    PERFORM public.t_assert(v->>'status' = 'recorded', 'S6 probe evidence recorded');
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    v := public.resolve_capability('openai', 'gpt-image-1', 'vision');
    PERFORM public.t_assert(v->>'state' = 'unsupported' AND v->>'layer' = 'runtime', 'S6 higher-rank runtime negative is not overridden by probe positive');

    -- transient failures must never be recorded as unsupported
    PERFORM public.t_act('service_role', NULL);
    PERFORM public.t_expect_error(
        $q$SELECT public.record_capability_evidence('openai','gpt-4o','json','unsupported','runtime','connection timeout after 30s')$q$,
        'S6 transient failure cannot become an unsupported verdict');
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    v := public.resolve_capability('openai', 'gpt-4o', 'json');
    PERFORM public.t_assert(v->>'state' = 'unknown', 'S6 transient failure leaves capability unknown, not unsupported');

    -- TTL: a stale positive with no other evidence degrades to unknown
    INSERT INTO public.model_capability_probes (provider, model_id, capability, state, evidence, detail, checked_at)
    VALUES ('nvidia', 'stale-model', 'tools', 'supported', 'remote', 'stale metadata', now() - interval '48 hours');
    v := public.resolve_capability('nvidia', 'stale-model', 'tools');
    PERFORM public.t_assert(v->>'state' = 'unknown', 'S6 stale positive degrades to unknown (never silently supported)');
END $$;

\echo '=== S7: ai_memory scope migration (M4) — data preservation + deny-all ==='
DO $$
DECLARE n INT; r RECORD; v_before TIMESTAMPTZ;
BEGIN
    -- the old inline UNIQUE(user_id, memory_key) must be gone
    SELECT count(*) INTO n FROM pg_constraint
     WHERE conrelid = 'public.ai_memory'::regclass AND contype = 'u'
       AND pg_get_constraintdef(oid) LIKE '%(user_id, memory_key)%';
    PERFORM public.t_assert(n = 0, 'S7 old ai_memory uniqueness removed');

    -- legacy rows survive with sensible backfill
    SELECT * INTO r FROM public.ai_memory
     WHERE user_id = '11111111-1111-1111-1111-111111111111' AND memory_key = 'legacy_pref';
    PERFORM public.t_assert(r.memory_value = 'value-before-migration', 'S7 pre-existing ai_memory row preserved');
    PERFORM public.t_assert_eq(r.scope_key, 'account', 'S7 legacy row backfilled to account scope');
    PERFORM public.t_assert_eq(r.source, 'user_statement', 'S7 legacy row backfilled with a source');
    PERFORM public.t_assert(r.revision = 1, 'S7 legacy row starts at revision 1');
    PERFORM public.t_assert(r.updated_at IS NOT NULL, 'S7 legacy row has updated_at');

    -- new uniqueness is (user_id, scope_key, memory_key)
    INSERT INTO public.ai_memory (user_id, scope_key, memory_key, memory_value)
    VALUES ('11111111-1111-1111-1111-111111111111', 'presentation', 'legacy_pref', 'different scope')
    ON CONFLICT DO NOTHING;
    PERFORM public.t_assert((SELECT count(*) FROM public.ai_memory
                              WHERE user_id = '11111111-1111-1111-1111-111111111111' AND memory_key = 'legacy_pref') = 2,
                            'S7 same key allowed in a different scope');
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.ai_memory (user_id, scope_key, memory_key, memory_value)
           VALUES ('11111111-1111-1111-1111-111111111111','account','legacy_pref','dup')$q$,
        'S7 duplicate (user, scope, key) rejected', '23505');

    -- revision + updated_at maintenance
    SELECT updated_at INTO v_before FROM public.ai_memory
     WHERE user_id = '11111111-1111-1111-1111-111111111111' AND scope_key = 'account' AND memory_key = 'legacy_pref';
    UPDATE public.ai_memory SET memory_value = 'changed'
     WHERE user_id = '11111111-1111-1111-1111-111111111111' AND scope_key = 'account' AND memory_key = 'legacy_pref';
    SELECT * INTO r FROM public.ai_memory
     WHERE user_id = '11111111-1111-1111-1111-111111111111' AND scope_key = 'account' AND memory_key = 'legacy_pref';
    PERFORM public.t_assert(r.revision = 2, 'S7 update bumps revision');
    PERFORM public.t_assert(r.updated_at >= v_before, 'S7 update refreshes updated_at');

    -- scope/source guards
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.ai_memory (user_id, scope_key, memory_key, memory_value)
           VALUES ('11111111-1111-1111-1111-111111111111','bogus','k','v')$q$,
        'S7 scope_key CHECK rejects unknown scope', '23514');
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.ai_memory (user_id, scope_key, source, memory_key, memory_value)
           VALUES ('11111111-1111-1111-1111-111111111111','account','bogus','k','v')$q$,
        'S7 source CHECK rejects unknown source', '23514');
END $$;

\echo '=== S8: asset provenance (M2) — trusted registration, dedupe, attribution, GC ==='
DO $$
DECLARE
    v JSONB; tok UUID; h TEXT; h_pending TEXT; h_noref TEXT; h_gc TEXT;
    PRIMARY_1 UUID; PRIMARY_2 UUID; n INT;
    v_uid UUID := '11111111-1111-1111-1111-111111111111';
    v_pfx TEXT := 'u/11111111-1111-1111-1111-111111111111/';
    v_deck UUID := 'aaaaaaaa-0000-0000-0000-000000000001';
    v_deck_b UUID := 'bbbbbbbb-0000-0000-0000-000000000001';
BEGIN
    h := repeat('a', 32);
    h_pending := repeat('b', 32);
    h_noref := repeat('c', 32);
    h_gc := repeat('d', 32);

    -- Registration/confirmation are trusted-server operations (M2.1): the
    -- server computes the hash from the stored bytes and chooses an
    -- owner-scoped path before calling these RPCs.
    PERFORM public.t_act('service_role', NULL);

    v := public.asset_register(v_uid, h, 'image/png', 2048, v_pfx || 'a.png');
    PERFORM public.t_assert(v->>'status' = 'elected', 'S8 first registration elects an uploader');
    tok := (v->>'upload_token')::UUID;
    PERFORM public.t_assert(tok IS NOT NULL, 'S8 elected uploader receives a lease token');
    PERFORM public.t_assert_eq(v->>'storage_path', v_pfx || 'a.png', 'S8 elected path is owner-scoped and returned to the server');

    v := public.asset_register(v_uid, h, 'image/png', 2048, v_pfx || 'a.png');
    PERFORM public.t_assert(v->>'status' = 'pending' AND (v->>'retryable')::boolean, 'S8 second registration sees the active lease (pending)');
    PERFORM public.t_assert((v->'storage_path') IS NULL, 'S8 pending response never leaks a storage path');

    -- attach against a pending blob must not attach
    PERFORM public.t_act('authenticated', v_uid);
    v := public.asset_attach(NULL, v_deck, h, 'el-1');
    PERFORM public.t_assert(v->>'status' = 'pending', 'S8 attach refuses a pending (not-ready) blob');

    -- confirmation is server-only and token-scoped
    PERFORM public.t_act('service_role', NULL);
    v := public.asset_confirm(h, gen_random_uuid(), true, NULL);
    PERFORM public.t_assert(v->>'status' = 'not_elected', 'S8 confirm rejects a stale/foreign token');

    v := public.asset_confirm(h, tok, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready' AND (v->>'verified')::boolean, 'S8 confirm with the lease token promotes to ready');

    -- idempotent retry (P2-A)
    v := public.asset_confirm(h, tok, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready' AND (v->>'already')::boolean,
                            'S8 repeated confirm is an idempotent success, not a false failure');
    PERFORM public.t_assert((SELECT verified_at IS NOT NULL FROM public.asset_blobs WHERE content_hash = h),
                            'S8 ready state carries a server verification stamp');

    v := public.asset_register(v_uid, h, 'image/png', 2048, v_pfx || 'a.png');
    PERFORM public.t_assert(v->>'status' = 'existing', 'S8 registration after ready dedupes to existing');
    PERFORM public.t_assert((v->'storage_path') IS NULL, 'S8 dedupe never reveals the stored path');

    -- integrity: same hash, different bytes ⇒ refuse
    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_register(%L::uuid, %L, 'image/png', 4096, %L)$q$, v_uid, h, v_pfx || 'a.png'),
        'S8 hash/byte-size integrity mismatch refused');

    -- attach to an owned deck
    PERFORM public.t_act('authenticated', v_uid);
    v := public.asset_attach(NULL, v_deck, h, 'el-1');
    PERFORM public.t_assert(v->>'status' = 'attached', 'S8 attach to owned presentation succeeds');

    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_attach(NULL, %L::uuid, %L, 'el-2')$q$, v_deck_b, h),
        'S8 attach to a foreign presentation forbidden', '42501');

    -- unknown blob is a structured result, not a raised error
    v := public.asset_source_add(NULL, repeat('e', 32), 'https://x.test/1.png');
    PERFORM public.t_assert(v->>'status' = 'unknown_blob', 'S8 source_add on an unknown blob returns unknown_blob');

    v := public.asset_source_add(NULL, h, 'https://creator.test/a.png', 'Creator A', 'cc-by');
    PERFORM public.t_assert(v->>'status' = 'applied' AND (v->>'created')::boolean, 'S8 source_add records attribution');
    PRIMARY_1 := (v->>'source_id')::UUID;

    v := public.asset_source_add(NULL, h, 'https://other.test/a.png', 'Mirror', 'unknown');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S8 second source recorded');
    PERFORM public.t_assert((SELECT count(*) FROM public.asset_sources WHERE content_hash = h AND is_primary) = 1,
                            'S8 exactly one primary source (attribution of record)');
    PERFORM public.t_assert((SELECT is_primary FROM public.asset_sources WHERE id = PRIMARY_1),
                            'S8 first source keeps primacy over later mirrors');

    -- re-registering the same URL is idempotent
    v := public.asset_source_add(NULL, h, 'https://creator.test/a.png', 'Creator A', 'cc-by');
    PERFORM public.t_assert((v->>'created')::boolean = false, 'S8 duplicate source URL is not re-created');

    -- leases + reaper (trusted server)
    PERFORM public.t_act('service_role', NULL);
    v := public.asset_register(v_uid, h_pending, 'image/jpeg', 512, v_pfx || 'b.jpg');
    PERFORM public.t_assert(v->>'status' = 'elected', 'S8 pending blob elected');
    -- expire the lease directly (simulating an abandoned upload)
    UPDATE public.asset_blobs SET lease_expires_at = now() - interval '1 minute' WHERE content_hash = h_pending;

    v := public.asset_reap_pending('sweep', NULL, interval '30 minutes');
    PERFORM public.t_assert(v->'pending_list' @> jsonb_build_array(jsonb_build_object('content_hash', h_pending)),
                            'S8 reaper sweep lists the expired lease');
    v := public.asset_reap_pending('heal', h_pending, interval '30 minutes');
    PERFORM public.t_assert((v->>'healed')::int = 1, 'S8 reaper heals an upload whose object was server-verified');
    PERFORM public.t_assert((SELECT state FROM public.asset_blobs WHERE content_hash = h_pending) = 'ready',
                            'S8 healed blob is ready');
    PERFORM public.t_assert((SELECT verified_at IS NOT NULL FROM public.asset_blobs WHERE content_hash = h_pending),
                            'S8 healed blob carries a verification stamp');

    -- GC: an old but referenced blob is never garbage-marked
    UPDATE public.asset_blobs SET ready_at = now() - interval '8 days' WHERE content_hash = h;
    v := public.asset_gc_step(h, true);
    PERFORM public.t_assert(v->>'status' = 'skipped' AND v->>'reason' = 'referenced', 'S8 GC skips a referenced blob');

    -- GC: fresh unreferenced blob is inside the grace period
    v := public.asset_register(v_uid, h_noref, 'image/png', 100, v_pfx || 'c.png');
    tok := (v->>'upload_token')::UUID;
    PERFORM public.asset_confirm(h_noref, tok, true, NULL);
    PERFORM public.t_assert((SELECT state FROM public.asset_blobs WHERE content_hash = h_noref) = 'ready',
                            'S8 unreferenced blob promoted to ready');
    -- a ready blob with no owned link cannot receive attribution from a client
    PERFORM public.t_act('authenticated', v_uid);
    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_source_add(NULL, %L, 'https://x.test/noref.png')$q$, h_noref),
        'S8 source_add requires an owned presentation link for authenticated callers', '42501');

    PERFORM public.t_act('service_role', NULL);
    v := public.asset_gc_step(h_noref, true);
    PERFORM public.t_assert(v->>'status' = 'skipped' AND v->>'reason' = 'grace_period', 'S8 GC respects the 7-day grace period');

    -- GC: old unreferenced blob is garbage-marked, then attach reports retirement
    v := public.asset_register(v_uid, h_gc, 'image/png', 100, v_pfx || 'd.png');
    tok := (v->>'upload_token')::UUID;
    PERFORM public.asset_confirm(h_gc, tok, true, NULL);

    UPDATE public.asset_blobs SET ready_at = now() - interval '8 days' WHERE content_hash = h_gc;
    v := public.asset_gc_step(h_gc, true);
    PERFORM public.t_assert(v->>'status' = 'garbage_marked', 'S8 GC marks an old unreferenced blob as garbage');

    PERFORM public.t_act('authenticated', v_uid);
    v := public.asset_attach(NULL, v_deck, h_gc, 'el-9');
    PERFORM public.t_assert(v->>'status' = 'asset_retired', 'S8 attach reports asset_retired after GC mark');

    PERFORM public.t_act('service_role', NULL);
    v := public.asset_gc_finalize(h_gc);
    PERFORM public.t_assert(v->>'status' = 'deleted', 'S8 finalize deletes the garbage row');

    v := public.asset_register(v_uid, h_gc, 'image/png', 100, v_pfx || 'd.png');
    PERFORM public.t_assert(v->>'status' = 'elected', 'S8 a collected hash can be re-elected (no tombstone deadlock)');
END $$;

\echo '=== S9: embedding registry administration + health (M5) ==='
DO $$
DECLARE v JSONB;
BEGIN
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    PERFORM public.t_assert_eq(public.get_active_embedding_model(), 'gemini-embedding-001@1536', 'S9 active model accessor');

    v := public.embedding_registry_health();
    PERFORM public.t_assert((v->>'healthy')::boolean, 'S9 registry health is healthy');
    PERFORM public.t_assert((v->>'active_count')::int = 1, 'S9 exactly one active in health report');
    PERFORM public.t_assert_eq(v->>'column_type', 'vector(1536)', 'S9 health reports storage type');

    -- non-admin authenticated caller cannot activate
    PERFORM public.t_expect_error(
        $q$SELECT public.admin_activate_embedding_model('text-embedding-3-small@1536')$q$,
        'S9 non-admin activation forbidden', '42501');

    -- admin can activate
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111', true);
    v := public.admin_activate_embedding_model('text-embedding-3-small@1536', 'activate', 'switch to openai');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S9 admin activation applied');
    PERFORM public.t_assert_eq(public.get_active_embedding_model(), 'text-embedding-3-small@1536', 'S9 new model is active');
    PERFORM public.t_assert((SELECT count(*) FROM public.embedding_models WHERE status = 'active') = 1, 'S9 still exactly one active');
    PERFORM public.t_assert((SELECT count(*) FROM public.embedding_model_events WHERE model_key = 'text-embedding-3-small@1536' AND action = 'activate') = 1,
                            'S9 activation audited');

    -- idempotent activation
    v := public.admin_activate_embedding_model('text-embedding-3-small@1536');
    PERFORM public.t_assert(v->>'status' = 'noop', 'S9 re-activating the active model is a no-op');

    -- rollback
    v := public.admin_activate_embedding_model('gemini-embedding-001@1536', 'rollback', 'rollback test');
    PERFORM public.t_assert(v->>'status' = 'applied', 'S9 rollback re-activates the prior model');
    PERFORM public.t_assert((SELECT count(*) FROM public.embedding_model_events WHERE action = 'rollback') = 1, 'S9 rollback audited');

    -- storage-dimension compatibility guard
    INSERT INTO public.embedding_models (model_key, provider, model_name, dims, status)
    VALUES ('test-model@768', 'test', 'test-model', 768, 'registered')
    ON CONFLICT (model_key) DO NOTHING;
    PERFORM public.t_expect_error(
        $q$SELECT public.admin_activate_embedding_model('test-model@768')$q$,
        'S9 incompatible storage dimensions refused', '22023');

    -- structural: exactly-one-active is enforced even against direct SQL
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.embedding_models (model_key, provider, model_name, dims, status, activated_at)
           VALUES ('rogue@1536','rogue','rogue',1536,'active', now())$q$,
        'S9 a second active model is structurally rejected', '23505');

    -- health detects embeddings left behind by a non-active model
    PERFORM public.t_act('service_role', NULL);
    UPDATE public.context_entities SET embedding_model = 'text-embedding-3-small@1536'
     WHERE embedding_model = 'gemini-embedding-001@1536';
    v := public.embedding_registry_health();
    PERFORM public.t_assert((v->>'stale_orphans')::int >= 1, 'S9 health reports embeddings from a non-active model');
    UPDATE public.context_entities SET embedding_model = 'gemini-embedding-001@1536'
     WHERE embedding_model = 'text-embedding-3-small@1536';

    -- no active model ⇒ explicit failure, and retrieval degrades to fts-only
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');
    BEGIN
        UPDATE public.embedding_models SET status = 'registered', activated_at = NULL WHERE status = 'active';
        PERFORM public.t_expect_error($q$SELECT public.get_active_embedding_model()$q$,
            'S9 accessor raises when the registry has no active model', 'P0002');
        v := public.match_context_embeddings(NULL, 'English', array_to_string(array_fill(0.02::float8, ARRAY[1536]), ','));
        PERFORM public.t_assert(v->>'retrieval_mode' = 'fts-only', 'S9 no active model ⇒ retrieval degrades to fts-only');
        RAISE EXCEPTION 'intentional rollback' USING ERRCODE = '99002';
    EXCEPTION WHEN SQLSTATE '99002' THEN
        RAISE NOTICE 'PASS: S9 registry-empty scenario rolled back';
    END;

    PERFORM public.t_assert_eq(public.get_active_embedding_model(), 'gemini-embedding-001@1536', 'S9 registry restored after rollback');
END $$;

\echo '=== S10: defense-in-depth invariants on context_entities ==='
DO $$
DECLARE v JSONB; uid UUID := '11111111-1111-1111-1111-111111111111';
BEGIN
    PERFORM public.t_act('authenticated', '11111111-1111-1111-1111-111111111111');

    -- one active slot cannot be forked by direct SQL
    PERFORM public.t_expect_error(
        format($q$INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, status)
                   SELECT user_id, kind, canonical_key, 'fork', content_hash, source_type, 'active'
                     FROM public.context_entities
                    WHERE user_id = %L AND kind = 'prefer_output_language' AND status = 'active' LIMIT 1$q$, uid),
        'S10 direct SQL cannot fork the active slot', '23505');

    -- half-open window check
    PERFORM public.t_expect_error(
        format($q$INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, status, valid_from, valid_to)
                   VALUES (%L,'profile_note','x','c','h','user_statement','active', now(), now() - interval '1 hour')$q$, uid),
        'S10 valid_to < valid_from rejected', '23514');

    -- confidence only within the extraction/derived tier
    PERFORM public.t_expect_error(
        format($q$INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, confidence, status)
                   VALUES (%L,'profile_note','x','c','h','user_statement', 0.5, 'active')$q$, uid),
        'S10 confidence on a user tier rejected', '23514');

    PERFORM public.t_expect_error(
        format($q$INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, status)
                   VALUES (%L,'derived_learning_profile','x','c','h','derived','active')$q$, uid),
        'S10 confidence required for derived tier', '23514');

    -- embedding pair check
    PERFORM public.t_expect_error(
        format($q$INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, status, embedding)
                   VALUES (%L,'profile_note','x','c','h','user_statement','active', array_fill(0.1::float4, ARRAY[1536])::vector)$q$, uid),
        'S10 embedding without embedding_model rejected', '23514');

    -- draft rows are invisible to reads
    INSERT INTO public.context_entities (user_id, kind, canonical_key, content, content_hash, source_type, status)
    VALUES (uid, 'profile_note', 'v:draft-check', 'draft only', 'drafthash', 'user_statement', 'draft');
    v := public.ctx_get_current(NULL, 'profile_note');
    PERFORM public.t_assert(NOT (v::text LIKE '%draft only%'), 'S10 draft rows excluded from current reads');
END $$;

\echo '=== S11: regression guards (default-timestamp write, GC two-phase, DEFINER/RLS catalog) ==='

-- ---------------------------------------------------------------------------
-- P0 regression: an ordinary ctx_upsert that omits p_valid_from must supersede
-- the incumbent. The writes intentionally run in SEPARATE transactions (each
-- top-level statement autocommits) because now() is the transaction timestamp:
-- in production every RPC call is its own transaction, so the timestamps must
-- differ for the same-authority tie-break to be meaningful. The claims GUC is
-- set at SESSION scope here so it survives those transaction boundaries.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email)
VALUES ('33333333-3333-3333-3333-333333333333', 'regression@test.local')
ON CONFLICT (id) DO NOTHING;

SELECT set_config('request.jwt.claims', '{"role":"service_role"}', false);
SELECT public.ctx_upsert('33333333-3333-3333-3333-333333333333', 'prefer_output_language',
                         'English', 'user_statement', NULL, NULL, NULL);
SELECT pg_sleep(0.02);
SELECT public.ctx_upsert('33333333-3333-3333-3333-333333333333', 'prefer_output_language',
                         'French', 'user_statement', NULL, NULL, NULL);

DO $$
DECLARE
    v       JSONB;
    v_uid   UUID := '33333333-3333-3333-3333-333333333333';
    h_reg   TEXT := repeat('9', 32);
    v_txt   TEXT;
BEGIN
    PERFORM public.t_assert_eq(
        (SELECT content FROM public.context_entities
          WHERE user_id = v_uid AND kind = 'prefer_output_language' AND status = 'active'),
        'French', 'S11 default-timestamp update supersedes the incumbent (P0 regression)');
    PERFORM public.t_assert_eq(
        (SELECT revision::text FROM public.context_entities
          WHERE user_id = v_uid AND kind = 'prefer_output_language' AND status = 'active'),
        '2', 'S11 superseding write increments revision');
    PERFORM public.t_assert_eq(
        (SELECT content FROM public.context_entities
          WHERE user_id = v_uid AND kind = 'prefer_output_language' AND status = 'superseded'),
        'English', 'S11 incumbent is retained as superseded');
    PERFORM public.t_assert(
        (SELECT count(*) FROM public.context_entities
          WHERE user_id = v_uid AND kind = 'prefer_output_language' AND status = 'active') = 1,
        'S11 exactly one active fact remains');

    -- explicit stale timestamp must still lose (authority/time semantics intact)
    v := public.ctx_upsert(v_uid, 'prefer_output_language', 'German', 'user_statement',
                           NULL, now() - interval '1 day', NULL);
    PERFORM public.t_assert(v->>'status' = 'rejected'
                            AND v->>'decision' = 'rejected_stale_timestamp',
                            'S11 explicit stale timestamp is still rejected');
    PERFORM public.t_assert_eq(
        (SELECT content FROM public.context_entities
          WHERE user_id = v_uid AND kind = 'prefer_output_language' AND status = 'active'),
        'French', 'S11 rejected stale write leaves the incumbent untouched');

    -- -----------------------------------------------------------------------
    -- M2 regression: asset_gc_finalize must respect the two-phase GC contract
    -- and refuse to delete a blob that asset_gc_step has not marked 'garbage'.
    -- -----------------------------------------------------------------------
    PERFORM public.t_act('service_role', NULL);
    v := public.asset_register('11111111-1111-1111-1111-111111111111',
                               h_reg, 'image/png', 128,
                               'u/11111111-1111-1111-1111-111111111111/reg.png');
    PERFORM public.t_assert(v->>'status' = 'elected', 'S11 regression blob elected');
    v := public.asset_confirm(h_reg, (v->>'upload_token')::UUID, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready', 'S11 regression blob ready');

    v := public.asset_gc_finalize(h_reg);
    PERFORM public.t_assert(v->>'status' = 'skipped' AND v->>'reason' = 'not_garbage',
                            'S11 finalize refuses a ready blob (two-phase GC guard)');
    PERFORM public.t_assert(
        (SELECT count(*) FROM public.asset_blobs WHERE content_hash = h_reg) = 1,
        'S11 refused finalize leaves the blob row intact');

    -- -----------------------------------------------------------------------
    -- Catalog hardening: every exposed RPC must be SECURITY DEFINER with a
    -- pinned search_path that includes pg_temp. A regression to SECURITY
    -- INVOKER or a search_path without pg_temp would be invisible to a
    -- superuser test session but is caught here from the catalog.
    -- -----------------------------------------------------------------------
    FOR v_txt IN SELECT unnest(ARRAY[
        'public.ctx_upsert(uuid,text,text,text,numeric,timestamptz,uuid)',
        'public.ctx_retract(uuid,text,uuid,text,text)',
        'public.ctx_get_current(uuid,text,uuid,integer)',
        'public.match_context_embeddings(uuid,text,text,text,uuid,integer)',
        'public.ctx_set_embedding(uuid,text,text)',
        'public.ctx_expire_sweep(uuid,text,integer)',
        'public.asset_register(uuid,text,text,bigint,text)',
        'public.asset_confirm(text,uuid,boolean,text)',
        'public.asset_attach(uuid,uuid,text,text)',
        'public.asset_source_add(uuid,text,text,text,text)',
        'public.asset_reap_pending(text,text,interval)',
        'public.asset_gc_step(text,boolean)',
        'public.asset_gc_finalize(text)',
        'public.record_capability_evidence(text,text,text,text,text,text)',
        'public.resolve_capability(text,text,text)',
        'public.admin_activate_embedding_model(text,text,text)',
        'public.get_active_embedding_model()',
        'public.embedding_registry_health()'])
    LOOP
        PERFORM public.t_assert(to_regprocedure(v_txt) IS NOT NULL,
                                'S11 RPC resolves: ' || v_txt);
        PERFORM public.t_assert(
            (SELECT p.prosecdef FROM pg_proc p WHERE p.oid = to_regprocedure(v_txt)),
            'S11 SECURITY DEFINER: ' || v_txt);
        PERFORM public.t_assert(
            (SELECT coalesce(array_to_string(p.proconfig, ','), '') LIKE '%pg_temp%'
               FROM pg_proc p WHERE p.oid = to_regprocedure(v_txt)),
            'S11 pinned search_path incl. pg_temp: ' || v_txt);
    END LOOP;

    -- Deny-all posture is "RLS enabled AND zero policies". relrowsecurity alone
    -- is insufficient; an accidental permissive policy must fail this test.
    FOR v_txt IN SELECT unnest(ARRAY[
        'context_entities','context_kinds','context_conflict_log',
        'embedding_models','embedding_model_events','model_capability_probes',
        'asset_blobs','asset_sources','presentation_assets','ai_memory'])
    LOOP
        PERFORM public.t_assert(
            NOT EXISTS (SELECT 1 FROM pg_policies
                         WHERE schemaname = 'public' AND tablename = v_txt),
            'S11 zero client policies on ' || v_txt);
    END LOOP;
END $$;

\echo '=== S12: asset verification boundary + P2 hardening (M2.1) ==='
DO $$
DECLARE
    v JSONB; tok UUID;
    h_path TEXT := repeat('f', 32);
    h_fail TEXT := repeat('8', 32);
    v_uid UUID := '22222222-2222-2222-2222-222222222222';
    v_pfx TEXT := 'u/22222222-2222-2222-2222-222222222222/';
BEGIN
    PERFORM public.t_act('service_role', NULL);

    -- (1) storage paths are constrained to the owner namespace -----------------
    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_register(%L::uuid, %L, 'image/png', 64, 'u/11111111-1111-1111-1111-111111111111/x.png')$q$, v_uid, h_path),
        'S12 registration rejects a path outside the owner namespace', '42501');
    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_register(%L::uuid, %L, 'image/png', 64, 'assets/x.png')$q$, v_uid, h_path),
        'S12 registration rejects an unscoped legacy-style path', '42501');
    PERFORM public.t_expect_error(
        format($q$SELECT public.asset_register(%L::uuid, %L, 'image/png', 64, %L)$q$, '99999999-9999-9999-9999-999999999999', h_path, 'u/99999999-9999-9999-9999-999999999999/x.png'),
        'S12 registration rejects an unknown owner', '23503');

    -- (2) server registers + attests verification -----------------------------
    v := public.asset_register(v_uid, h_path, 'image/png', 64, v_pfx || 'x.png');
    PERFORM public.t_assert(v->>'status' = 'elected', 'S12 server registration elected');
    tok := (v->>'upload_token')::UUID;
    v := public.asset_confirm(h_path, tok, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready' AND (v->>'verified')::boolean,
                            'S12 server confirmation attests verification');
    PERFORM public.t_assert((SELECT verified_by FROM public.asset_blobs WHERE content_hash = h_path) = 'service_role',
                            'S12 verification stamp records the trusted actor');
    PERFORM public.t_assert((SELECT verified_at IS NOT NULL FROM public.asset_blobs WHERE content_hash = h_path),
                            'S12 ready row carries verified_at (structural invariant)');

    -- (3) idempotent confirmation (P2-A) ---------------------------------------
    v := public.asset_confirm(h_path, tok, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready' AND (v->>'already')::boolean,
                            'S12 retry after success is an idempotent success');
    PERFORM public.t_assert((SELECT count(*) FROM public.asset_blobs WHERE content_hash = h_path AND state = 'ready') = 1,
                            'S12 idempotent retry did not duplicate or alter rows');

    -- (4) failed-asset recovery (P2-B) -----------------------------------------
    v := public.asset_register(v_uid, h_fail, 'image/png', 64, v_pfx || 'f.png');
    tok := (v->>'upload_token')::UUID;
    v := public.asset_confirm(h_fail, tok, false, 'upload truncated');
    PERFORM public.t_assert(v->>'status' = 'failed', 'S12 failed confirmation marks the blob failed');
    PERFORM public.t_assert((SELECT state FROM public.asset_blobs WHERE content_hash = h_fail) = 'failed',
                            'S12 failed state persisted');

    -- a failed blob cannot be attached
    PERFORM public.t_act('authenticated', v_uid);
    v := public.asset_attach(NULL, 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, h_fail, 'el-f');
    PERFORM public.t_assert(v->>'status' = 'failed' AND (v->>'retryable')::boolean = false,
                            'S12 failed blob is not attachable');

    -- trusted server can re-elect a failed hash
    PERFORM public.t_act('service_role', NULL);
    v := public.asset_register(v_uid, h_fail, 'image/png', 64, v_pfx || 'f.png');
    PERFORM public.t_assert(v->>'status' = 'elected' AND (v->>'recovered')::boolean,
                            'S12 trusted server can recover a failed asset');
    tok := (v->>'upload_token')::UUID;
    v := public.asset_confirm(h_fail, tok, true, NULL);
    PERFORM public.t_assert(v->>'status' = 'ready', 'S12 recovered asset reaches ready after verification');

    -- (5) reaper cannot apply one observation globally (P2-5) ------------------
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_reap_pending('heal', NULL)$q$,
        'S12 reaper heal requires an explicit hash', '22023');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_reap_pending('drop', NULL)$q$,
        'S12 reaper drop requires an explicit hash', '22023');

    -- (6) bounded expiry sweep (P2-C) ------------------------------------------
    INSERT INTO public.context_entities
        (user_id, kind, canonical_key, content, content_hash, source_type, status, valid_from, valid_to)
    VALUES
        (v_uid, 'profile_note', '', 'sweep-one',   'sweepone',   'user_statement', 'active', now() - interval '3 hours', now() - interval '2 hours'),
        (v_uid, 'profile_note', '', 'sweep-two',   'sweeptwo',   'user_statement', 'active', now() - interval '3 hours', now() - interval '1 hour'),
        (v_uid, 'profile_note', '', 'sweep-three', 'sweepthree', 'user_statement', 'active', now() - interval '3 hours', now() - interval '30 minutes');
    v := public.ctx_expire_sweep(v_uid, NULL, 2);
    PERFORM public.t_assert((v->>'expired')::int = 2, 'S12 sweep respects p_limit (expires exactly 2)');
    PERFORM public.t_assert((v->>'limit')::int = 2, 'S12 sweep reports the applied limit');
    PERFORM public.t_assert((SELECT count(*) FROM public.context_entities
                              WHERE user_id = v_uid AND content LIKE 'sweep-%' AND status = 'active') = 1,
                            'S12 bounded sweep leaves the remainder for the next run');
    v := public.ctx_expire_sweep(v_uid, NULL, 2);
    PERFORM public.t_assert((v->>'expired')::int = 1, 'S12 second sweep drains the remainder');
    v := public.ctx_expire_sweep(v_uid, NULL, 2);
    PERFORM public.t_assert((v->>'expired')::int = 0, 'S12 third sweep is a no-op');
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_expire_sweep(NULL, NULL, 0)$q$,
        'S12 sweep rejects a non-positive p_limit', '22023');
END $$;

\echo '=== S13: role-based enforcement under anon / authenticated / service_role ==='

-- The rest of the suite runs as the superuser for setup convenience, which
-- bypasses RLS and holds every privilege. These blocks switch to the real
-- PostgREST roles with SET ROLE, so denial is observed functionally, not
-- inferred from the catalog.
RESET ROLE;

-- RLS mechanism probe: a granted table with a per-user policy must filter rows.
-- (The application tables are deny-all by revoked privilege; this probe proves
-- the RLS engine + auth.uid() are live under a role switch.)
DROP TABLE IF EXISTS public.t_rls_probe;
CREATE TABLE public.t_rls_probe (id INT PRIMARY KEY, owner UUID NOT NULL);
ALTER TABLE public.t_rls_probe ENABLE ROW LEVEL SECURITY;
CREATE POLICY t_rls_probe_owner ON public.t_rls_probe
    USING (owner = auth.uid()) WITH CHECK (owner = auth.uid());
GRANT SELECT, INSERT ON public.t_rls_probe TO authenticated;
INSERT INTO public.t_rls_probe (id, owner) VALUES
    (1, '11111111-1111-1111-1111-111111111111'),
    (2, '22222222-2222-2222-2222-222222222222');

SET request.jwt.claims = '{"role":"authenticated","sub":"11111111-1111-1111-1111-111111111111"}';
SET ROLE authenticated;
DO $$
DECLARE n INT;
BEGIN
    PERFORM public.t_assert(current_user = 'authenticated', 'S13 authenticated role switch is effective');

    SELECT count(*) INTO n FROM public.t_rls_probe;
    PERFORM public.t_assert(n = 1, 'S13 RLS filters rows to the current auth.uid()');
    SELECT count(*) INTO n FROM public.t_rls_probe WHERE owner = '22222222-2222-2222-2222-222222222222';
    PERFORM public.t_assert(n = 0, 'S13 RLS hides another user''s row');
    PERFORM public.t_expect_error(
        $q$INSERT INTO public.t_rls_probe (id, owner) VALUES (3, '22222222-2222-2222-2222-222222222222')$q$,
        'S13 RLS WITH CHECK rejects writing another user''s row', '42501');

    -- direct client DML on every protected table is denied
    PERFORM public.t_expect_error('SELECT * FROM public.context_entities',  'S13 authenticated SELECT denied on context_entities', '42501');
    PERFORM public.t_expect_error('INSERT INTO public.context_entities DEFAULT VALUES', 'S13 authenticated INSERT denied on context_entities', '42501');
    PERFORM public.t_expect_error($q$UPDATE public.context_entities SET content = 'x'$q$, 'S13 authenticated UPDATE denied on context_entities', '42501');
    PERFORM public.t_expect_error('DELETE FROM public.context_entities', 'S13 authenticated DELETE denied on context_entities', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.asset_blobs',            'S13 authenticated SELECT denied on asset_blobs', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.asset_sources',          'S13 authenticated SELECT denied on asset_sources', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.presentation_assets',    'S13 authenticated SELECT denied on presentation_assets', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.ai_memory',              'S13 authenticated SELECT denied on ai_memory', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.embedding_models',       'S13 authenticated SELECT denied on embedding_models', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.embedding_model_events', 'S13 authenticated SELECT denied on embedding_model_events', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.model_capability_probes','S13 authenticated SELECT denied on model_capability_probes', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.context_conflict_log',   'S13 authenticated SELECT denied on context_conflict_log', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.context_kinds',          'S13 authenticated SELECT denied on context_kinds', '42501');

    -- internal helpers are not directly callable
    PERFORM public.t_expect_error($q$SELECT public.r1_actor()$q$, 'S13 authenticated denied r1_actor()', '42501');
    PERFORM public.t_expect_error($q$SELECT public.embedding_storage_type()$q$, 'S13 authenticated denied embedding_storage_type()', '42501');
    PERFORM public.t_expect_error($q$SELECT public.fn_ai_memory_revision()$q$, 'S13 authenticated denied fn_ai_memory_revision()', '42501');
    PERFORM public.t_expect_error($q$SELECT public.ctx_assert_ref_owner(auth.uid(), NULL, NULL)$q$, 'S13 authenticated denied ctx_assert_ref_owner()', '42501');
    PERFORM public.t_expect_error($q$SELECT public._ctx_reject(NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL,NULL)$q$, 'S13 authenticated denied _ctx_reject()', '42501');

    -- the trust boundary: clients cannot register or self-certify integrity
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_register(NULL, repeat('a',32), 'image/png', 1, 'u/11111111-1111-1111-1111-111111111111/x.png')$q$,
        'S13 authenticated denied asset_register (hash squatting blocked)', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_confirm(repeat('a',32), gen_random_uuid(), true, NULL)$q$,
        'S13 authenticated denied asset_confirm (self-certification blocked)', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_set_embedding(gen_random_uuid(), 'gemini-embedding-001@1536', '')$q$,
        'S13 authenticated denied ctx_set_embedding', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.record_capability_evidence('openai','m','c','supported','probe','x')$q$,
        'S13 authenticated denied record_capability_evidence', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_reap_pending('sweep', NULL)$q$,
        'S13 authenticated denied asset_reap_pending', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_gc_step(repeat('a',32), true)$q$,
        'S13 authenticated denied asset_gc_step', '42501');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_gc_finalize(repeat('a',32))$q$,
        'S13 authenticated denied asset_gc_finalize', '42501');

    -- authorized RPC success for the authenticated client surface
    PERFORM public.t_assert(
        (public.ctx_upsert(NULL, 'profile_note', 'S13 role-test note', 'user_statement'))->>'status' = 'applied',
        'S13 authenticated can use the exposed context RPC');
    PERFORM public.t_assert(public.ctx_get_current(NULL) IS NOT NULL,
        'S13 authenticated can read its own current context');
    PERFORM public.t_assert(public.get_active_embedding_model() IS NOT NULL,
        'S13 authenticated can read the active embedding model');
    PERFORM public.t_assert((public.ctx_expire_sweep(NULL, NULL, 50))->>'status' = 'applied',
        'S13 authenticated can run a bounded sweep on its own scope');
    PERFORM public.t_expect_error(
        $q$SELECT public.ctx_expire_sweep('22222222-2222-2222-2222-222222222222', NULL, 50)$q$,
        'S13 authenticated cannot sweep another user''s context', '42501');

    -- cross-user isolation: a DEFINER RPC must not widen scope
    PERFORM public.t_assert(
        NOT (public.ctx_get_current('22222222-2222-2222-2222-222222222222')::text LIKE '%B private note%'),
        'S13 authenticated cannot widen context scope to another user');
    PERFORM public.t_expect_error(
        $q$SELECT public.asset_attach(NULL, 'bbbbbbbb-0000-0000-0000-000000000001'::uuid, repeat('f',32), NULL)$q$,
        'S13 authenticated cannot attach to another user''s presentation', '42501');

    -- admin-only operation denied for a non-admin authenticated user
    PERFORM public.t_expect_error(
        $q$SELECT public.admin_activate_embedding_model('text-embedding-3-small@1536')$q$,
        'S13 non-admin authenticated denied admin_activate_embedding_model', '42501');
END $$;
RESET ROLE;

SET request.jwt.claims = '{"role":"anon"}';
SET ROLE anon;
DO $$
BEGIN
    PERFORM public.t_assert(current_user = 'anon', 'S13 anon role switch is effective');
    PERFORM public.t_expect_error('SELECT * FROM public.context_entities', 'S13 anon SELECT denied on context_entities', '42501');
    PERFORM public.t_expect_error('SELECT * FROM public.asset_blobs', 'S13 anon SELECT denied on asset_blobs', '42501');
    PERFORM public.t_expect_error($q$INSERT INTO public.asset_blobs (content_hash) VALUES ('x')$q$, 'S13 anon INSERT denied on asset_blobs', '42501');
    PERFORM public.t_expect_error($q$SELECT public.ctx_upsert(NULL,'profile_note','x','user_statement')$q$, 'S13 anon denied ctx_upsert', '42501');
    PERFORM public.t_expect_error($q$SELECT public.ctx_get_current(NULL)$q$, 'S13 anon denied ctx_get_current', '42501');
    PERFORM public.t_expect_error($q$SELECT public.match_context_embeddings(NULL,'x')$q$, 'S13 anon denied match_context_embeddings', '42501');
    PERFORM public.t_expect_error($q$SELECT public.asset_register(NULL, repeat('a',32), 'image/png', 1, 'u/x/x.png')$q$, 'S13 anon denied asset_register', '42501');
    PERFORM public.t_expect_error($q$SELECT public.asset_confirm(repeat('a',32), gen_random_uuid(), true, NULL)$q$, 'S13 anon denied asset_confirm', '42501');
    PERFORM public.t_expect_error($q$SELECT public.asset_attach(NULL, gen_random_uuid(), repeat('a',32), NULL)$q$, 'S13 anon denied asset_attach', '42501');
    PERFORM public.t_expect_error($q$SELECT public.asset_source_add(NULL, repeat('a',32), 'https://x.test/a')$q$, 'S13 anon denied asset_source_add', '42501');
    PERFORM public.t_expect_error($q$SELECT public.resolve_capability('x','y','z')$q$, 'S13 anon denied resolve_capability', '42501');
    PERFORM public.t_expect_error($q$SELECT public.get_active_embedding_model()$q$, 'S13 anon denied get_active_embedding_model', '42501');
    PERFORM public.t_expect_error($q$SELECT public.embedding_registry_health()$q$, 'S13 anon denied embedding_registry_health', '42501');
    PERFORM public.t_expect_error($q$SELECT public.ctx_expire_sweep()$q$, 'S13 anon denied ctx_expire_sweep', '42501');
END $$;
RESET ROLE;

SET request.jwt.claims = '{"role":"service_role"}';
SET ROLE service_role;
DO $$
BEGIN
    PERFORM public.t_assert(current_user = 'service_role', 'S13 service_role role switch is effective');

    -- the trusted server keeps its intended direct-DML capability (BYPASSRLS)
    PERFORM public.t_assert((SELECT count(*) FROM public.context_entities) >= 0,
        'S13 service_role can read protected tables directly');
    PERFORM public.t_assert((SELECT count(*) FROM public.asset_blobs) >= 0,
        'S13 service_role can read asset tables directly');

    -- server-only RPCs execute for the trusted server
    PERFORM public.t_assert((public.asset_gc_step(repeat('0',32), true))->>'status' = 'gone',
        'S13 service_role can execute server-only asset GC RPC');
    PERFORM public.t_assert((public.ctx_expire_sweep(NULL, NULL, 1))->>'status' = 'applied',
        'S13 service_role can execute the bounded expiry sweep');

    -- server_role still cannot call revoked internal helpers
    PERFORM public.t_expect_error($q$SELECT public.r1_actor()$q$, 'S13 service_role denied r1_actor()', '42501');
    PERFORM public.t_expect_error($q$SELECT public.embedding_storage_type()$q$, 'S13 service_role denied embedding_storage_type()', '42501');
END $$;
RESET ROLE;
DROP TABLE IF EXISTS public.t_rls_probe;

RESET request.jwt.claims;

-- ---------------------------------------------------------------------------
-- teardown helpers so the schema matches the migrations alone
-- ---------------------------------------------------------------------------
DROP FUNCTION public.t_act(TEXT, UUID, BOOLEAN);
DROP FUNCTION public.t_expect_error(TEXT, TEXT, TEXT);
DROP FUNCTION public.t_assert_eq(TEXT, TEXT, TEXT);
DROP FUNCTION public.t_assert(BOOLEAN, TEXT);

\echo '============================================================'
\echo 'ALL P0 TESTS PASSED'
\echo '============================================================'
