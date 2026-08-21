-- ═══════════════════════════════════════════════════════════════════════════
-- INFINITE TOWER — staff insight views (additive, non-destructive)
-- ═══════════════════════════════════════════════════════════════════════════
-- WHY: teachers and admins need to see floor difficulty (solve rates) and
-- browse generated exercises to manage the tower. The base tables are fully
-- revoked (RLS + no grants), so this follows the established tower pattern:
-- owner-privileged views exposing ONLY safe columns, SELECT granted to
-- authenticated, nothing for anon/PUBLIC.
--
-- SECURITY: neither view exposes answer_key or hints — the grading keys of
-- live exercises must never become client-readable.

-- ── 1. Floor statistics: how hard is each floor really? ────────────────────
-- One row per tower × floor that has at least one exercise or attempt.
-- solve_pct is the honest difficulty signal for staff ("difficult floors",
-- "weak areas"); avg_time_ms / avg_hints show where learners struggle.
CREATE OR REPLACE VIEW public.view_tower_floor_stats AS
SELECT
  t.id                                        AS tower_id,
  t.slug                                      AS tower_slug,
  t.name                                      AS tower_name,
  COALESCE(a.floor, ex.floor)                 AS floor,
  COALESCE(MIN(a.difficulty), MIN(ex.difficulty)) AS difficulty,
  COUNT(a.id)                                 AS attempts,
  COUNT(*) FILTER (WHERE a.is_correct)        AS correct,
  CASE
    WHEN COUNT(a.id) > 0 THEN ROUND(100.0 * COUNT(*) FILTER (WHERE a.is_correct) / COUNT(a.id))
    ELSE 0
  END                                         AS solve_pct,
  ROUND(AVG(a.time_ms))                       AS avg_time_ms,
  ROUND(AVG(a.hints_used), 1)                 AS avg_hints,
  COUNT(DISTINCT a.student_id)                AS climbers
FROM public.towers t
LEFT JOIN public.tower_exercises ex ON ex.tower_id = t.id
LEFT JOIN public.tower_attempts  a  ON a.exercise_id = ex.id
GROUP BY t.id, t.slug, t.name, COALESCE(a.floor, ex.floor)
HAVING COALESCE(COUNT(a.id), 0) > 0 OR COALESCE(COUNT(ex.id), 0) > 0;

GRANT SELECT ON public.view_tower_floor_stats TO authenticated;
REVOKE ALL ON public.view_tower_floor_stats FROM anon, PUBLIC;

-- ── 2. Exercise browser: recent generated exercises WITHOUT answer keys ────
-- Lets staff audit what the generator produced per tower/floor. The prompt is
-- truncated to a preview; answer_key and hints are deliberately omitted.
CREATE OR REPLACE VIEW public.view_tower_recent_exercises AS
SELECT
  ex.id,
  ex.tower_id,
  t.slug        AS tower_slug,
  t.name        AS tower_name,
  ex.floor,
  ex.difficulty,
  ex.status,
  LEFT(COALESCE(ex.prompt->>'title', ex.prompt->>'question', ''), 160) AS title_preview,
  ex.created_at,
  (SELECT COUNT(*) FROM public.tower_attempts a WHERE a.exercise_id = ex.id) AS attempt_count,
  EXISTS (
    SELECT 1 FROM public.impossible_archive ia WHERE ia.title = COALESCE(ex.prompt->>'title', '')
      AND ia.floor = ex.floor AND ia.tower_id = ex.tower_id
  ) AS in_impossible_archive
FROM public.tower_exercises ex
JOIN public.towers t ON t.id = ex.tower_id;

GRANT SELECT ON public.view_tower_recent_exercises TO authenticated;
REVOKE ALL ON public.view_tower_recent_exercises FROM anon, PUBLIC;
