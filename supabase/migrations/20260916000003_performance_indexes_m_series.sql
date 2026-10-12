-- ============================================================================
-- R1 SCHOOL — M-SERIES PERFORMANCE INDEX AUDIT (independent verification)
-- ============================================================================
-- Auditor mandate: index/performance audit ONLY. No application logic changed.
-- Every decision below is backed by an inspected query in the codebase.
--
-- Method: for each finding — (1) inspect the real query, (2) confirm the
-- problem is real, (3) check existing indexes, (4) detect redundancy,
-- (5) create only useful indexes, (6) weigh write/storage cost,
-- (7) verify plan impact where practical.
--
-- Environment note: live EXPLAIN was not available in this environment
-- (no psql client, no DB password, PostgREST cannot run EXPLAIN), so plan
-- verification is by schema/index inspection + query-shape analysis, and
-- is marked VERIFIED-STATIC below. Index choices are standard btree
-- prefix/shape rules: an index is usable only while the query's predicates
-- and ordering match a left-prefix of its column order.
-- ============================================================================

-- ---------------------------------------------------------------------------
-- M1 (PRIMARY) — getMyLessons: creator-scoped, newest-first lesson listing
-- ---------------------------------------------------------------------------
-- Evidence — exact query, src/lib/supabase/lessons.ts:19
--     select(LESSON_SELECT)              -- 11 cols, incl. created_at
--     .from('ai_lessons')
--     .eq('creator_id', uid)             -- equality on creator_id
--     .order('created_at', {ascending: false})
--   (no LIMIT)
-- Plus the plan-limit count in src/app/api/lessons/route.ts:79
--     .eq('creator_id', user.id).gte('created_at', monthStart)  (head/count)
--
-- Query shape: WHERE creator_id = ? ORDER BY created_at DESC
-- Joins: none (RLS adds creator_id = auth.uid() as a predicate, same column).
--
-- Existing indexes on ai_lessons BEFORE this migration:
--   ai_lessons_pkey            (id)                      — unusable here
--   idx_ai_lessons_specialization (specialization) WHERE … — different column
-- => NOTHING supports creator_id. The listing seq-scans the whole table and
--    sorts every row, on both /lessons and /dashboard.
--
-- Smallest correct index: (creator_id, created_at DESC) — equality on the
-- leading column + the exact ordering of the trailing column, so a single
-- index descent returns the rows already sorted (no Sort node, no seq scan).
-- DESC is declared to match the query so the index is usable forward-scan
-- (Postgres can also scan btree backwards, but matching avoids an
-- unnecessary reverse scan and makes intent explicit).
--
-- Write cost: 1 btree insert/update per ai_lessons write (INSERT +
-- blueprint/part UPDATEs). ai_lessons is a low-volume table (one row per
-- lesson; monthly plan caps limit growth), so the cost is negligible against
-- a read that runs on every dashboard and lessons-page open.
--
-- VERIFIED-STATIC: this is the only index in the codebase whose left-prefix
-- matches (creator_id, created_at).
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_ai_lessons_creator_created
    ON public.ai_lessons (creator_id, created_at DESC);

-- ---------------------------------------------------------------------------
-- M2 — redundant: ai_lesson_parts(lesson_id, part_number)
-- ---------------------------------------------------------------------------
-- Evidence — queries on ai_lesson_parts:
--   src/lib/supabase/lessons.ts:86       .eq('lesson_id', lessonId).order('part_number')
--   src/lib/supabase/social.ts:254       .in('lesson_id', ids)
--   src/app/api/lessons/part/route.ts   .eq('lesson_id').eq('part_number')
--                                     + .eq('lesson_id').lt('part_number').order('part_number')
-- Existing: UNIQUE (lesson_id, part_number) — declared on the table
-- (migration 20260809000001), which Postgres materializes as a UNIQUE INDEX
-- on exactly (lesson_id, part_number). idx_ai_lesson_parts_lesson_number
-- (same migration, line 40) is a byte-for-byte duplicate of that constraint
-- index — two physical btrees with identical contents and identical key.
--
-- Redundancy is total, not partial: every query above is served by the
-- constraint index. Dropping the duplicate removes a full second btree that
-- was written on every part INSERT/UPDATE (the hottest write path in lesson
-- generation — one part generated per request) with zero read benefit.
--
-- SAFETY: DROP INDEX IF EXISTS + the UNIQUE constraint stays in place, so
-- no capability is lost. Constraint name is generated as
-- ai_lesson_parts_lesson_id_part_number_key and is untouched here.
-- VERIFIED-STATIC.
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_ai_lesson_parts_lesson_number;

-- ---------------------------------------------------------------------------
-- M3 — redundant: work_files(project_id) and unused work_files(storage_key)
-- ---------------------------------------------------------------------------
-- Evidence — the only work_files access shapes:
--   src/lib/work/tools.ts:43 listRows   .eq('project_id').order('path')
--   src/lib/work/storage.ts:159         .eq('project_id') (size_bytes sum)
--   src/app/api/work/projects/[id]/route.ts:104  .eq('project_id') (D3 cleanup)
--   src/app/api/work/projects/[id]/files/route.ts:34  .eq('project_id').order('path')
-- Existing: UNIQUE (project_id, path) — a constraint index on
-- (project_id, path). work_files_project_idx (project_id) is a left-prefix
-- of that constraint index: any query it serves is served by the unique
-- index. It is pure dead weight — work_files is the highest-write table in
-- Work Mode (every file create/update/rename writes it).
--
-- work_files_storage_key_idx (storage_key) is worse than redundant: no query
-- in the codebase ever predicates on storage_key (rg confirms only SELECT
-- projection and in-memory prefix checks). It was created by
-- 20260909000003 alongside the column "in case needed" but is never used as
-- an access path. It is a write-only index — pure overhead on the hottest
-- Work write path. D3's cleanup filters by project_id, not storage_key.
--
-- Note the ORDER BY path in listRows: the (project_id, path) constraint
-- index serves that ordering too, so no replacement index is needed.
-- VERIFIED-STATIC.
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.work_files_project_idx;
DROP INDEX IF EXISTS public.work_files_storage_key_idx;

-- ---------------------------------------------------------------------------
-- M4 — real gap: work_members(user_id) for the "shared with me" listing
-- ---------------------------------------------------------------------------
-- Evidence — src/app/api/work/projects/route.ts:29
--     .from('work_members')
--     .select('role, work_projects!inner(...)')
--     .eq('user_id', auth.user.id)
--   (no project_id predicate) + src/lib/work/authz.ts:84
--     .eq('project_id').eq('user_id')   (PK prefix — already covered)
-- Existing: PRIMARY KEY (project_id, user_id). user_id is the TRAILING
-- column, so a user_id-only lookup cannot seek the PK — it degenerates to a
-- full scan of work_members. resolveProject's (project_id, user_id) lookup
-- IS covered by the PK prefix and needs nothing.
--
-- work_members is small, but the shared-projects query runs on every Work
-- Mode open and the PK gives it no help. A single-column (user_id) index is
-- the smallest fix. Write cost is trivial: membership rows change rarely.
-- VERIFIED-STATIC.
-- ---------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_work_members_user
    ON public.work_members (user_id);

-- ---------------------------------------------------------------------------
-- M5 — overlapping: tower_records(tower_id, is_current) vs the D4 singleton
-- ---------------------------------------------------------------------------
-- Evidence — every tower_records access:
--   tower_submit_answer RPC (20260906000001 + 20260816000002 + 0006):
--       SELECT ... WHERE tower_id = ? AND is_current
--       UPDATE ... SET is_current = FALSE WHERE tower_id = ? AND is_current
--   view_tower_records: WHERE r.is_current = TRUE  (joined on tower_id)
--   view_faculty_scores: WHERE r.is_current AND r.student_faculty_id = t.id
-- Existing: idx_tower_records_tower_current (tower_id, is_current) and
--   idx_tower_records_tower_achieved (tower_id, achieved_at DESC).
--
-- Migration 20260916000002_tower_single_current.sql (D4) adds
--   UNIQUE (tower_id) WHERE is_current = TRUE
-- which is strictly better for the dominant access shape: it is smaller
-- (only current rows) and it enforces the singleton. With D4 in place,
-- (tower_id, is_current) is a superset index whose only extra coverage is
-- is_current = FALSE rows — and no query in the codebase, in any migration,
-- ever selects history rows by tower_id (history is reached only via
-- previous_record_id, i.e. by id / PK).
--
-- Drop the overlap, keep the partial unique + the achieved_at history index.
-- Guarded: only drop when the D4 partial unique index actually exists, so
-- this migration stays correct even if applied in a different order.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
  IF EXISTS (
    SELECT 1 FROM pg_indexes
    WHERE schemaname = 'public'
      AND tablename = 'tower_records'
      AND indexname = 'uniq_tower_records_single_current'
  ) THEN
    DROP INDEX IF EXISTS public.idx_tower_records_tower_current;
  END IF;
END;
$$;

-- ---------------------------------------------------------------------------
-- M6 — unused indexes: no query predicates on these columns
-- ---------------------------------------------------------------------------
-- Evidence (rg over the whole codebase for the predicate shapes):
--   specialization: 0 queries filter on it. idx_ai_lessons_specialization
--     was created "for future analytics" by 20260903000000 and never used.
--   plan: user_subscriptions is read ONLY by
--     src/lib/plans/entitlements.ts:28 .eq('user_id').maybeSingle()  (PK).
--     idx_user_subscriptions_plan is never an access path.
--   education_level: 0 queries filter on it
--     (only written in /welcome, and read as a plain column projection).
--
-- Each is a partial/single-column btree maintained on every write of its
-- table for zero reads. Removing them cuts write amplification with no
-- functional loss. All drops are IF EXISTS and idempotent.
--
-- NOT dropped (verified used, despite looking similar):
--   idx_profiles_username  — USED by handle_new_user() / backfill trigger
--                            (EXISTS ... WHERE username = ?), 20260808000001.
--   idx_profiles_xp_total  — USED by view_global_leaderboard
--                            (DENSE_RANK OVER (ORDER BY xp_total DESC)).
--   idx_ai_lesson_parts_*  — see M2 (constraint index retained).
-- ---------------------------------------------------------------------------
DROP INDEX IF EXISTS public.idx_ai_lessons_specialization;
DROP INDEX IF EXISTS public.idx_user_subscriptions_plan;
DROP INDEX IF EXISTS public.idx_profiles_education_level;
