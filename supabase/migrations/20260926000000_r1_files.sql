-- ============================================================================
-- R1 FILE SYSTEM (Phase 1 foundation)
-- One cross-application file layer owned by R1 University.
-- Additive + idempotent: safe to re-run. Production application requires
-- explicit approval (never applied automatically by the agent).
-- Owner-only RLS mirrors presentations (creator_id = auth.uid()).
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.r1_files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    original_name TEXT NOT NULL CHECK (char_length(original_name) BETWEEN 1 AND 300),
    sanitized_name TEXT NOT NULL CHECK (char_length(sanitized_name) BETWEEN 1 AND 300),
    mime_type TEXT NOT NULL,
    extension TEXT NOT NULL,
    kind TEXT NOT NULL DEFAULT 'unknown' CHECK (kind IN ('document','presentation','spreadsheet','image','video','audio','unknown')),
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    bucket TEXT NOT NULL DEFAULT 'r1-files',
    object_key TEXT NOT NULL,
    current_version INT NOT NULL DEFAULT 1 CHECK (current_version > 0),
    processing_status TEXT NOT NULL DEFAULT 'pending' CHECK (processing_status IN ('pending','processing','ready','failed')),
    processing_error TEXT,
    sha256 TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    deleted_at TIMESTAMPTZ
);

CREATE INDEX IF NOT EXISTS idx_r1_files_owner ON public.r1_files (owner_id, updated_at DESC) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_r1_files_owner_kind ON public.r1_files (owner_id, kind) WHERE deleted_at IS NULL;
CREATE INDEX IF NOT EXISTS idx_r1_files_sha256 ON public.r1_files (owner_id, sha256) WHERE sha256 IS NOT NULL AND deleted_at IS NULL;

CREATE TABLE IF NOT EXISTS public.r1_file_versions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.r1_files(id) ON DELETE CASCADE,
    version INT NOT NULL CHECK (version > 0),
    object_key TEXT NOT NULL,
    size_bytes BIGINT NOT NULL DEFAULT 0 CHECK (size_bytes >= 0),
    sha256 TEXT,
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (file_id, version)
);

CREATE TABLE IF NOT EXISTS public.r1_file_references (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.r1_files(id) ON DELETE CASCADE,
    application TEXT NOT NULL CHECK (char_length(application) BETWEEN 1 AND 60),
    application_ref_id TEXT NOT NULL CHECK (char_length(application_ref_id) BETWEEN 1 AND 120),
    purpose TEXT NOT NULL DEFAULT '' CHECK (char_length(purpose) <= 300),
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (file_id, application, application_ref_id)
);

CREATE INDEX IF NOT EXISTS idx_r1_file_references_app
    ON public.r1_file_references (application, application_ref_id);
CREATE INDEX IF NOT EXISTS idx_r1_file_references_file
    ON public.r1_file_references (file_id);

CREATE TABLE IF NOT EXISTS public.r1_assets (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.r1_files(id) ON DELETE CASCADE,
    kind TEXT NOT NULL DEFAULT 'image' CHECK (kind IN ('image','video','audio','document','presentation','spreadsheet')),
    metadata JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_by UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (file_id, kind)
);

CREATE TABLE IF NOT EXISTS public.r1_brand_profiles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    owner_id UUID NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
    name TEXT NOT NULL DEFAULT 'Untitled brand' CHECK (char_length(name) BETWEEN 1 AND 120),
    payload JSONB NOT NULL DEFAULT '{}'::jsonb,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_r1_brand_profiles_owner
    ON public.r1_brand_profiles (owner_id, updated_at DESC);

-- Extracted text chunks: bounded, cited, partial-retrieval ready.
CREATE TABLE IF NOT EXISTS public.r1_file_chunks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.r1_files(id) ON DELETE CASCADE,
    version INT NOT NULL DEFAULT 1 CHECK (version > 0),
    chunk_index INT NOT NULL CHECK (chunk_index >= 0),
    page INT,
    section TEXT CHECK (section IS NULL OR char_length(section) <= 300),
    text TEXT NOT NULL CHECK (char_length(text) BETWEEN 1 AND 8000),
    token_estimate INT NOT NULL DEFAULT 1 CHECK (token_estimate > 0),
    citation TEXT NOT NULL DEFAULT '' CHECK (char_length(citation) <= 300),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE (file_id, version, chunk_index)
);

CREATE INDEX IF NOT EXISTS idx_r1_file_chunks_file
    ON public.r1_file_chunks (file_id, version, chunk_index);

-- Processing jobs (async extraction tracking for Phases 2–7).
CREATE TABLE IF NOT EXISTS public.r1_processing_jobs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.r1_files(id) ON DELETE CASCADE,
    processor TEXT NOT NULL CHECK (char_length(processor) BETWEEN 1 AND 60),
    status TEXT NOT NULL DEFAULT 'pending' CHECK (status IN ('pending','processing','ready','failed')),
    error TEXT,
    started_at TIMESTAMPTZ,
    finished_at TIMESTAMPTZ,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE INDEX IF NOT EXISTS idx_r1_processing_jobs_file
    ON public.r1_processing_jobs (file_id, created_at DESC);

-- ----------------------------------------------------------------------------
-- updated_at triggers (mirror presentations)
-- ----------------------------------------------------------------------------
DROP TRIGGER IF EXISTS trg_r1_files_updated_at ON public.r1_files;
CREATE TRIGGER trg_r1_files_updated_at
    BEFORE UPDATE ON public.r1_files
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

DROP TRIGGER IF EXISTS trg_r1_brand_profiles_updated_at ON public.r1_brand_profiles;
CREATE TRIGGER trg_r1_brand_profiles_updated_at
    BEFORE UPDATE ON public.r1_brand_profiles
    FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- ----------------------------------------------------------------------------
-- RLS: owner-only for top-level rows; children are scoped through their file.
-- The app uses the authenticated client for these tables, so policies must
-- cover the actual write paths without widening access beyond the owner.
-- ----------------------------------------------------------------------------
ALTER TABLE public.r1_files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_file_versions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_file_references ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_assets ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_brand_profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_file_chunks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.r1_processing_jobs ENABLE ROW LEVEL SECURITY;

DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY['r1_files','r1_brand_profiles'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_select_own" ON public.%I FOR SELECT TO authenticated USING (owner_id = auth.uid())',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_insert_own" ON public.%I FOR INSERT TO authenticated WITH CHECK (owner_id = auth.uid())',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_update_own" ON public.%I FOR UPDATE TO authenticated USING (owner_id = auth.uid()) WITH CHECK (owner_id = auth.uid())',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_delete_own" ON public.%I FOR DELETE TO authenticated USING (owner_id = auth.uid())',
      t, t
    );
  END LOOP;
END $$;

-- Child rows are owned through their parent file. Tables that carry
-- created_by additionally pin it to the caller so ownership cannot be forged.
DO $$
DECLARE
  t TEXT;
BEGIN
  FOREACH t IN ARRAY ARRAY[
    'r1_file_versions','r1_file_references','r1_assets'
  ] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_select_own" ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_insert_own" ON public.%I FOR INSERT TO authenticated WITH CHECK (created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_update_own" ON public.%I FOR UPDATE TO authenticated USING (created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid())) WITH CHECK (created_by = auth.uid() AND EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_delete_own" ON public.%I FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
  END LOOP;

  -- These child tables have no created_by column; parent ownership is the
  -- only security boundary.
  FOREACH t IN ARRAY ARRAY['r1_file_chunks','r1_processing_jobs'] LOOP
    EXECUTE format('DROP POLICY IF EXISTS "%s_select_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_select_own" ON public.%I FOR SELECT TO authenticated USING (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_insert_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_insert_own" ON public.%I FOR INSERT TO authenticated WITH CHECK (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_update_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_update_own" ON public.%I FOR UPDATE TO authenticated USING (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid())) WITH CHECK (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
    EXECUTE format('DROP POLICY IF EXISTS "%s_delete_own" ON public.%I', t, t);
    EXECUTE format(
      'CREATE POLICY "%s_delete_own" ON public.%I FOR DELETE TO authenticated USING (EXISTS (SELECT 1 FROM public.r1_files f WHERE f.id = file_id AND f.owner_id = auth.uid()))',
      t, t
    );
  END LOOP;
END $$;

-- ----------------------------------------------------------------------------
-- Private storage bucket. Writes via service-role API route; reads via signed URLs.
-- ----------------------------------------------------------------------------
INSERT INTO storage.buckets (id, name, public)
VALUES ('r1-files', 'r1-files', false)
ON CONFLICT (id) DO NOTHING;
