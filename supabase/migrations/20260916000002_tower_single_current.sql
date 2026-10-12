-- ============================================================================
-- R1 SCHOOL — D4 FIX: tower_records must hold ONE current record per tower
-- ============================================================================
-- Semantics (from tower_submit_answer RPC + view_tower_records):
--   * RPC clears ALL rows WHERE tower_id AND is_current, then inserts ONE new
--     current row → invariant is per-TOWER globally, not per-student.
--   * view_tower_records WHERE is_current = TRUE assumes singleton per tower;
--     view_faculty_scores counts current rows per faculty — duplicates would
--     double-count and show two holders.
--   * History rows (is_current = FALSE) are never deleted — reconciliation
--     below only DEMOTES older duplicates to history, never deletes data.
--
-- Live data check (2026-09-16, non-PII UUID-only REST):
--   total_current = 1, distinct (tower_id) among current = 1, duplicates = 0
--   → no reconciliation needed today; the DO block below is a no-op guard
--   that makes this migration deterministic on any environment.
-- ============================================================================

-- 1. Safe reconciliation: per tower with >1 current row, keep the latest
--    (achieved_at DESC, id DESC tie-break), demote the rest to history.
DO $$
BEGIN
  UPDATE public.tower_records r
     SET is_current = FALSE
    FROM (
      SELECT id,
             ROW_NUMBER() OVER (
               PARTITION BY tower_id
               ORDER BY achieved_at DESC, id DESC
             ) AS rn
        FROM public.tower_records
       WHERE is_current = TRUE
    ) ranked
   WHERE r.id = ranked.id
     AND ranked.rn > 1;
END;
$$;

-- 2. Enforce the invariant: at most one current record per tower.
--    Partial index (not table-wide UNIQUE) so unlimited history rows allowed.
CREATE UNIQUE INDEX IF NOT EXISTS uniq_tower_records_single_current
    ON public.tower_records (tower_id)
    WHERE is_current = TRUE;
