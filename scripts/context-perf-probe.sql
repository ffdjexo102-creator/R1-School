-- Performance probe for the Plan v2.3 context migrations.
-- Run against the container left behind by scripts/context-validate.ps1 -Keep:
--   Get-Content -Raw scripts/context-perf-probe.sql | docker exec -i r1-ctx-test psql -U postgres -f -
--
-- Measures the retrieval hot paths on a synthetic corpus. Embeddings are left
-- NULL (no model is reachable from the test host), so what is timed is the
-- FTS/RRF degradation path. content_hash is supplied explicitly because the
-- shape trigger derives canonical_key from it (the RPC path does the same).

\pset pager off
\timing on

-- trusted principal for the read RPCs (they require p_user from service_role)
SET request.jwt.claims = '{"role":"service_role"}';

-- ---------------------------------------------------------------------------
-- Fixtures: 1 primary user with 20k active + 5k superseded facts, plus 5 other
-- users with 10k rows each so user isolation has real work to do.
-- ---------------------------------------------------------------------------
INSERT INTO auth.users (id, email)
SELECT ('00000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'perf' || g || '@test.local'
FROM generate_series(1, 6) g
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, email)
SELECT ('00000000-0000-0000-0000-' || lpad(g::text, 12, '0'))::uuid, 'perf' || g || '@test.local'
FROM generate_series(1, 6) g
ON CONFLICT (id) DO NOTHING;

-- active keyed facts for the primary user
WITH src AS (
    SELECT g,
           'Learner note ' || g || ' about algebra, calculus and linear equations for the term exam' AS content
    FROM generate_series(1, 20000) g
)
INSERT INTO public.context_entities (user_id, kind, content, content_hash, source_type, search_lang)
SELECT '00000000-0000-0000-0000-000000000001'::uuid, 'profile_note',
       s.content, md5(public.r1_normalize_latin(s.content)), 'user_statement', 'english'
FROM src s;

-- expired history (two prior revisions per 2500 keys). 'superseded' rows would
-- require a successor pointer (check1); 'expired' rows model aged-out history.
WITH src AS (
    SELECT g, r,
           'Older learner note ' || g || '-' || r || ' about geometry and trigonometry' AS content
    FROM generate_series(1, 2500) g, generate_series(1, 2) r
)
INSERT INTO public.context_entities (user_id, kind, content, content_hash, source_type, search_lang, status)
SELECT '00000000-0000-0000-0000-000000000001'::uuid, 'profile_note',
       s.content, md5(public.r1_normalize_latin(s.content)), 'user_statement', 'english', 'expired'
FROM src s;

-- other users (isolation load)
WITH src AS (
    SELECT u, g,
           'Learner note ' || g || ' about algebra and calculus' AS content
    FROM generate_series(2, 6) u, generate_series(1, 10000) g
)
INSERT INTO public.context_entities (user_id, kind, content, content_hash, source_type, search_lang)
SELECT ('00000000-0000-0000-0000-' || lpad(s.u::text, 12, '0'))::uuid, 'profile_note',
       s.content, md5(public.r1_normalize_latin(s.content)), 'user_statement', 'english'
FROM src s;

ANALYZE public.context_entities;

SELECT count(*) AS total_rows,
       count(*) FILTER (WHERE status = 'active') AS active_rows
FROM public.context_entities;

-- ---------------------------------------------------------------------------
-- 1. Current-fact read (keyed kind, single user) - the per-turn read.
-- ---------------------------------------------------------------------------
\echo '-- P1: ctx_get_current(primary user, profile_note)'
SELECT jsonb_array_length(
    public.ctx_get_current('00000000-0000-0000-0000-000000000001', 'profile_note', NULL, 50)
) AS returned;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT id
FROM public.context_entities
WHERE user_id = '00000000-0000-0000-0000-000000000001'
  AND kind = 'profile_note'
  AND status NOT IN ('draft', 'retracted');

-- ---------------------------------------------------------------------------
-- 2. Hybrid retrieval, FTS-only degradation.
-- ---------------------------------------------------------------------------
\echo '-- P2: match_context_embeddings(fts-only, english)'
SELECT jsonb_array_length(
    public.match_context_embeddings('00000000-0000-0000-0000-000000000001', 'algebra calculus', NULL, NULL, NULL, 20)
       -> 'results'
) AS returned,
(SELECT public.match_context_embeddings('00000000-0000-0000-0000-000000000001', 'algebra calculus', NULL, NULL, NULL, 20)
       ->> 'retrieval_mode') AS mode;
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT id
FROM public.context_entities
WHERE search_vector @@ websearch_to_tsquery('english'::regconfig, 'algebra calculus')
  AND user_id = '00000000-0000-0000-0000-000000000001'
  AND status NOT IN ('draft', 'retracted');

-- ---------------------------------------------------------------------------
-- 3. Lineage lookup for a single canonical slot.
-- ---------------------------------------------------------------------------
\echo '-- P3: lineage lookup by canonical_key'
EXPLAIN (ANALYZE, BUFFERS, TIMING OFF)
SELECT id FROM public.context_entities
WHERE user_id = '00000000-0000-0000-0000-000000000001'
  AND kind = 'profile_note' AND canonical_key = 'v:' || md5(public.r1_normalize_latin('Learner note 7 about algebra, calculus and linear equations for the term exam'));

-- ---------------------------------------------------------------------------
-- 4. TTL sweep.
-- ---------------------------------------------------------------------------
\echo '-- P4: ctx_expire_sweep'
SELECT public.ctx_expire_sweep('00000000-0000-0000-0000-000000000001', NULL, 500);
