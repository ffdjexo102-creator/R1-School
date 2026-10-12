-- ============================================================================
-- R1 SCHOOL — D2 FIX: work_projects RLS must represent the project-editor model
-- ============================================================================
-- Defect: policy work_projects_owner_all (20260909000000_work_mode.sql) used
--   USING (owner OR can_read) WITH CHECK (owner_id = auth.uid())
-- so an authorized editor passes the app gate (resolveProject 'write') but
-- PostgREST rejects the UPDATE with 42501 — owner-only WITH CHECK.
-- The same FOR ALL also let any READER satisfy USING for DELETE.
--
-- Fix: split by command, mirroring work_can_write_project (owner OR editor):
--   SELECT: owner, member (any role), or public project  — unchanged
--   INSERT: owner_id = auth.uid()                        — unchanged
--   UPDATE: owner OR editor                              — the fix
--   DELETE: owner only                                   — tightened (was: any reader)
--
-- Ownership transfer guard: editors must not change owner_id. RLS WITH CHECK
-- cannot reference OLD, so a BEFORE UPDATE trigger rejects owner_id changes
-- unless the caller IS the current owner (auth.uid() = OLD.owner_id).
-- work_members WITH CHECK stays owner-only, so editors cannot escalate via
-- membership either; agent sessions stay owner-only on insert.
--
-- Live verification (run as authenticated non-owner editor E on project P):
--   1. owner updates P            → succeeds
--   2. E updates name/desc/vis    → succeeds
--   3. stranger updates P         → 0 rows / 42501
--   4. anon updates P             → denied (no policy for anon)
--   5. E sets owner_id            → trigger raises work_owner_transfer_denied
--   6. E inserts into work_members→ denied (owner-only WITH CHECK, unchanged)
-- ============================================================================

DROP POLICY IF EXISTS work_projects_owner_all ON public.work_projects;

DROP POLICY IF EXISTS work_projects_select ON public.work_projects;
CREATE POLICY work_projects_select ON public.work_projects
  FOR SELECT TO authenticated
  USING (owner_id = auth.uid() OR work_can_read_project(id));

DROP POLICY IF EXISTS work_projects_insert ON public.work_projects;
CREATE POLICY work_projects_insert ON public.work_projects
  FOR INSERT TO authenticated
  WITH CHECK (owner_id = auth.uid());

DROP POLICY IF EXISTS work_projects_update ON public.work_projects;
CREATE POLICY work_projects_update ON public.work_projects
  FOR UPDATE TO authenticated
  USING (owner_id = auth.uid() OR work_can_write_project(id))
  WITH CHECK (owner_id = auth.uid() OR work_can_write_project(id));

DROP POLICY IF EXISTS work_projects_delete ON public.work_projects;
CREATE POLICY work_projects_delete ON public.work_projects
  FOR DELETE TO authenticated
  USING (owner_id = auth.uid());

-- Ownership-change guard: only the current owner may transfer a project.
CREATE OR REPLACE FUNCTION public.work_guard_owner_transfer()
RETURNS TRIGGER LANGUAGE plpgsql SET search_path = public, pg_temp AS $$
BEGIN
  IF NEW.owner_id IS DISTINCT FROM OLD.owner_id
     AND OLD.owner_id IS DISTINCT FROM auth.uid() THEN
    RAISE EXCEPTION 'work_owner_transfer_denied'
      USING ERRCODE = '42501';
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS work_projects_guard_owner ON public.work_projects;
CREATE TRIGGER work_projects_guard_owner
  BEFORE UPDATE OF owner_id ON public.work_projects
  FOR EACH ROW EXECUTE FUNCTION public.work_guard_owner_transfer();
