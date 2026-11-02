-- ============================================================================
-- 20261031000004: AI MEMORY SCOPE (R1 University — Plan v2.3, M4)
--
-- Implements P0-6 / D-18:
--   * verify the REAL old uniqueness rule through catalog metadata (a
--     CREATE TABLE IF NOT EXISTS run against a pre-existing table silently
--     preserves a different shape, so the catalog — not the migration text —
--     is authoritative) and fail loudly when the expected rule is absent
--     (never "DROP ... IF EXISTS" that silently succeeds);
--   * add scope_key / source / revision / updated_at, backfilling existing
--     rows to the default account scope;
--   * establish (user_id, scope_key, memory_key) uniqueness;
--   * preserve deny-all client RLS (no client policies are added here);
--   * maintain revision/updated_at by trigger.
-- ============================================================================

DO $$
DECLARE
    v_conname NAME;
    v_cols    NAME[];
    v_idx     TEXT;
BEGIN
    -- 1. find a UNIQUE CONSTRAINT on exactly (user_id, memory_key)
    SELECT c.conname,
           (SELECT array_agg(a.attname ORDER BY a.attname)
              FROM unnest(c.conkey) AS k
              JOIN pg_attribute a ON a.attrelid = c.conrelid AND a.attnum = k AND a.attnum > 0)
      INTO v_conname, v_cols
      FROM pg_constraint c
     WHERE c.conrelid = 'public.ai_memory'::regclass
       AND c.contype = 'u';

    IF v_conname IS NOT NULL AND v_cols = ARRAY['memory_key', 'user_id']::name[] THEN
        EXECUTE format('ALTER TABLE public.ai_memory DROP CONSTRAINT %I', v_conname);
    ELSE
        -- 2. otherwise look for a PLAIN unique index with the same column set
        SELECT i.indexrelid::regclass::text INTO v_idx
          FROM pg_index i
         WHERE i.indrelid = 'public.ai_memory'::regclass
           AND i.indisunique
           AND NOT EXISTS (SELECT 1 FROM pg_constraint cc WHERE cc.conindid = i.indexrelid)
           AND (SELECT array_agg(a.attname ORDER BY a.attname)
                  FROM pg_attribute a
                 WHERE a.attrelid = i.indrelid AND a.attnum > 0
                   AND a.attnum = ANY (string_to_array(i.indkey::text, ' ')::smallint[]))
               = ARRAY['memory_key', 'user_id']::name[];
        IF v_idx IS NULL THEN
            RAISE EXCEPTION 'ai_memory uniqueness on (user_id, memory_key) not found — schema drift; aborting migration (verify the live catalog before retrying)';
        END IF;
        EXECUTE format('DROP INDEX %s', v_idx);
    END IF;
END $$;

-- 3. scope / provenance / revision columns (existing rows → default scope)
ALTER TABLE public.ai_memory
    ADD COLUMN IF NOT EXISTS scope_key  TEXT NOT NULL DEFAULT 'account',
    ADD COLUMN IF NOT EXISTS source     TEXT NOT NULL DEFAULT 'user_statement',
    ADD COLUMN IF NOT EXISTS revision   INT  NOT NULL DEFAULT 1,
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ NOT NULL DEFAULT now();

DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_ai_memory_scope_key'
          AND conrelid = 'public.ai_memory'::regclass
    ) THEN
        ALTER TABLE public.ai_memory
            ADD CONSTRAINT chk_ai_memory_scope_key
            CHECK (scope_key IN ('account', 'presentation', 'course'));
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conname = 'chk_ai_memory_source'
          AND conrelid = 'public.ai_memory'::regclass
    ) THEN
        ALTER TABLE public.ai_memory
            ADD CONSTRAINT chk_ai_memory_source
            CHECK (source IN ('user_statement', 'user_correction', 'system', 'derived'));
    END IF;
END $$;

-- 4. new uniqueness
CREATE UNIQUE INDEX IF NOT EXISTS ux_ai_memory_key
    ON public.ai_memory (user_id, scope_key, memory_key);

-- 5. revision / updated_at maintenance
CREATE OR REPLACE FUNCTION public.fn_ai_memory_revision()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public, pg_temp
AS $$
BEGIN
    NEW.revision := OLD.revision + 1;
    NEW.updated_at := now();
    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_ai_memory_revision ON public.ai_memory;
CREATE TRIGGER trg_ai_memory_revision
    BEFORE UPDATE ON public.ai_memory
    FOR EACH ROW
    EXECUTE FUNCTION public.fn_ai_memory_revision();

-- 6. post-assertions: never silently succeed with the old rule still present
DO $$
BEGIN
    IF EXISTS (
        SELECT 1 FROM pg_constraint
        WHERE conrelid = 'public.ai_memory'::regclass
          AND contype = 'u'
          AND pg_get_constraintdef(oid) LIKE '%(user_id, memory_key)%'
    ) THEN
        RAISE EXCEPTION 'old ai_memory uniqueness (user_id, memory_key) still present after migration';
    END IF;
    IF NOT EXISTS (
        SELECT 1 FROM pg_index i
        WHERE i.indexrelid = 'public.ux_ai_memory_key'::regclass AND i.indisunique
    ) THEN
        RAISE EXCEPTION 'new ai_memory uniqueness ux_ai_memory_key missing';
    END IF;
END $$;

-- 7. deny-all client RLS preserved (RLS was already enabled in
--    20260805000004_create_rls_policies.sql:86 with zero policies).
ALTER TABLE public.ai_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_memory FROM PUBLIC, anon, authenticated;
REVOKE ALL ON FUNCTION public.fn_ai_memory_revision() FROM PUBLIC, anon, authenticated, service_role;

NOTIFY pgrst, 'reload schema';
