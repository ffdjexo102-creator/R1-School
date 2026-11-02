-- ============================================================================
-- LOCAL VALIDATION PRELUDE — NOT a migration, NOT deployed.
--
-- A vanilla PostgreSQL + pgvector container has no Supabase surface, so this
-- file recreates the *upstream* objects that migrations 20261031000001..05
-- legitimately depend on:
--   * Supabase roles (anon / authenticated / service_role)
--   * extensions vector, uuid-ossp, pgcrypto, pg_trgm
--   * the auth schema + auth.users / auth.uid() / auth.role() / auth.jwt()
--   * the pre-existing public tables the new migrations reference
--     (profiles, presentations, ai_provider_configs, ai_memory)
-- Everything here mirrors the real migrations whose names are cited inline so
-- the later tests exercise realistic preconditions, not a convenient fiction.
-- ============================================================================

CREATE EXTENSION IF NOT EXISTS vector;
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS pgcrypto;
CREATE EXTENSION IF NOT EXISTS pg_trgm;

DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'anon')           THEN CREATE ROLE anon           NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'authenticated')  THEN CREATE ROLE authenticated  NOLOGIN; END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'service_role')   THEN CREATE ROLE service_role   NOLOGIN; END IF;
END $$;

-- Supabase's service_role bypasses RLS (it is the trusted server role). A
-- vanilla container does not grant this, so without it the shim would model a
-- service_role that cannot read its own protected tables.
ALTER ROLE service_role BYPASSRLS;

-- Reproduce Supabase's platform default privileges: without these, a vanilla
-- container silently lacks the grants that the migrations must explicitly
-- REVOKE, and every privilege test would pass for the wrong reason.
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON TABLES    TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON SEQUENCES TO anon, authenticated, service_role;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT ALL ON FUNCTIONS TO anon, authenticated, service_role;

CREATE SCHEMA IF NOT EXISTS auth;

-- Supabase: auth.uid()/role()/jwt() read the PostgREST-injected, signature-
-- verified JWT claims GUC.
CREATE TABLE IF NOT EXISTS auth.users (
    id    UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    email TEXT UNIQUE
);

CREATE OR REPLACE FUNCTION auth.jwt()
RETURNS JSONB LANGUAGE sql STABLE AS $$
    SELECT coalesce(nullif(current_setting('request.jwt.claims', true), ''), '{}')::jsonb;
$$;

CREATE OR REPLACE FUNCTION auth.uid()
RETURNS UUID LANGUAGE sql STABLE AS $$
    SELECT nullif(auth.jwt() ->> 'sub', '')::uuid;
$$;

CREATE OR REPLACE FUNCTION auth.role()
RETURNS TEXT LANGUAGE sql STABLE AS $$
    SELECT auth.jwt() ->> 'role';
$$;

-- Supabase grants client roles USAGE on the auth schema and EXECUTE on the
-- claim accessors (RLS policies call auth.uid()). Without these, a role-switched
-- session cannot even evaluate a policy — an artefact of the shim, not of the
-- migrations.
GRANT USAGE ON SCHEMA auth TO anon, authenticated, service_role;
GRANT EXECUTE ON FUNCTION auth.uid(), auth.jwt(), auth.role() TO anon, authenticated, service_role;

-- ---------------------------------------------------------------------------
-- public.profiles / public.presentations (subset of the real tables; the new
-- migrations only need id + creator_id, asserted by M1/M2 preconditions)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.profiles (
    id    UUID PRIMARY KEY,
    email TEXT
);

CREATE TABLE IF NOT EXISTS public.presentations (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id UUID REFERENCES public.profiles(id) ON DELETE CASCADE
);

-- ---------------------------------------------------------------------------
-- RBAC tables (subset of 20260805000001) — required because the REAL
-- is_admin()/is_teacher() resolve admin-ness from user_roles→roles, not from a
-- JWT claim. Modelling that faithfully is the point of the role-based tests.
-- ---------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (SELECT 1 FROM pg_type WHERE typname = 'user_role_enum') THEN
        CREATE TYPE user_role_enum AS ENUM ('student', 'teacher', 'admin', 'parent', 'super_admin');
    END IF;
END $$;

CREATE TABLE IF NOT EXISTS public.roles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name        user_role_enum UNIQUE NOT NULL,
    description TEXT,
    created_at  TIMESTAMPTZ NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.user_roles (
    id          UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id     UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role_id     UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, role_id)
);

ALTER TABLE public.roles      ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.roles      FROM PUBLIC, anon, authenticated;
REVOKE ALL ON public.user_roles FROM PUBLIC, anon, authenticated;

-- Mirror the production definition in 20260815000003_r1_security_hardening.sql:
-- admin/super_admin membership, SECURITY DEFINER, pinned search_path. The
-- service_role is NOT special-cased here; callers such as M5's activation RPC
-- test the actor class separately.
CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid()
          AND r.name IN ('admin', 'super_admin')
    );
$$;

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS BOOLEAN
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public, pg_temp
AS $$
    SELECT EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid()
          AND r.name IN ('teacher', 'admin', 'super_admin')
    );
$$;

-- ---------------------------------------------------------------------------
-- public.ai_provider_configs (subset of 20260823000000; M3 adds
-- disabled_capabilities to the real table)
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_provider_configs (
    id         UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider   TEXT NOT NULL CHECK (provider IN ('openai', 'openrouter', 'nvidia', 'gemini')),
    name       TEXT NOT NULL,
    model_id   TEXT NOT NULL,
    base_url   TEXT NOT NULL,
    api_key    TEXT,
    enabled    BOOLEAN NOT NULL DEFAULT true,
    created_at TIMESTAMPTZ NOT NULL DEFAULT now(),
    updated_at TIMESTAMPTZ NOT NULL DEFAULT now()
);

-- ---------------------------------------------------------------------------
-- public.ai_memory in its PRE-M4 shape, exactly as 20260805000001 created it
-- (inline UNIQUE(user_id, memory_key)) + the RLS/REVOKE posture from
-- 20260805000004. M4 must find and replace precisely this rule.
-- ---------------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS public.ai_memory (
    id           UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id      UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    memory_key   VARCHAR(100) NOT NULL,
    memory_value TEXT NOT NULL,
    created_at   TIMESTAMPTZ NOT NULL DEFAULT now(),
    UNIQUE (user_id, memory_key)
);
ALTER TABLE public.ai_memory ENABLE ROW LEVEL SECURITY;
REVOKE ALL ON public.ai_memory FROM PUBLIC, anon, authenticated;

-- deterministic fixtures: two users, one deck each (A owns its deck; B does not)
INSERT INTO auth.users (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'user-a@test.local'),
    ('22222222-2222-2222-2222-222222222222', 'user-b@test.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.profiles (id, email) VALUES
    ('11111111-1111-1111-1111-111111111111', 'user-a@test.local'),
    ('22222222-2222-2222-2222-222222222222', 'user-b@test.local')
ON CONFLICT (id) DO NOTHING;

-- role catalogue + default student membership (production RBAC seeds these in
-- 20260810000001_fix_rbac_phase1_redeploy.sql)
INSERT INTO public.roles (name, description) VALUES
    ('student',     'Default learner role'),
    ('teacher',     'Instructor role'),
    ('admin',       'Administrator role'),
    ('parent',      'Guardian role'),
    ('super_admin', 'Reserved super administrator role')
ON CONFLICT (name) DO NOTHING;

INSERT INTO public.user_roles (user_id, role_id)
SELECT p.id, r.id
  FROM public.profiles p
  CROSS JOIN public.roles r
 WHERE r.name = 'student'
   AND p.id IN ('11111111-1111-1111-1111-111111111111',
                '22222222-2222-2222-2222-222222222222')
ON CONFLICT DO NOTHING;

INSERT INTO public.presentations (id, creator_id) VALUES
    ('aaaaaaaa-0000-0000-0000-000000000001', '11111111-1111-1111-1111-111111111111'),
    ('bbbbbbbb-0000-0000-0000-000000000001', '22222222-2222-2222-2222-222222222222')
ON CONFLICT (id) DO NOTHING;

-- pre-M4 ai_memory row: must survive M4 with a backfilled default scope
INSERT INTO public.ai_memory (user_id, memory_key, memory_value) VALUES
    ('11111111-1111-1111-1111-111111111111', 'legacy_pref', 'value-before-migration')
ON CONFLICT DO NOTHING;
