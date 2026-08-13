-- ============================================================================
-- R1 SCHOOL - PRODUCTION PROFILE SYNC / REPAIR
-- Migration 000006: make sure EVERY auth user has a public.profiles row
--   * Backfill profiles for every EXISTING auth.users account
--   * RLS: allow users to INSERT their own profile row (self-repair on sign-in)
--   * Harden handle_new_user trigger (unique usernames, email capture)
--  Safe to re-run (idempotent).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. RLS: users may create their own profile row
--    (previously only SELECT / UPDATE existed -> frontend self-repair was blocked)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users can create their own profile" ON public.profiles;
CREATE POLICY "Users can create their own profile" ON public.profiles
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = id);

-- ----------------------------------------------------------------------------
-- 2. BACKFILL: create a profiles row for EVERY existing auth.users entry
--    (users who signed up BEFORE the tables existed have no profile yet).
--    Usernames are made unique by appending _1, _2, ... when needed.
-- ----------------------------------------------------------------------------
DO $$
DECLARE
    u RECORD;
    v_base VARCHAR(50);
    v_candidate VARCHAR(50);
    v_display VARCHAR(100);
    v_i INT;
BEGIN
    FOR u IN
        SELECT au.id,
               au.email,
               au.phone,
               COALESCE(au.raw_user_meta_data->>'username',
                        au.raw_user_meta_data->>'preferred_username',
                        'user_' || SUBSTRING(au.id::TEXT FROM 1 FOR 8))     AS base_name,
               COALESCE(au.raw_user_meta_data->>'full_name',
                        au.raw_user_meta_data->>'display_name',
                        NULLIF(split_part(au.email, '@', 1), ''),
                        'Student')                                          AS display_name,
               COALESCE(au.raw_user_meta_data->>'avatar_url', '')           AS avatar_url
        FROM auth.users au
        LEFT JOIN public.profiles p ON p.id = au.id
        WHERE p.id IS NULL
        ORDER BY au.created_at
    LOOP
        v_base      := LEFT(COALESCE(u.base_name, 'student'), 50);
        v_candidate := v_base;
        v_i         := 1;
        WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_candidate)
        LOOP
            v_candidate := LEFT(v_base, 45) || '_' || v_i;
            v_i := v_i + 1;
        END LOOP;

        INSERT INTO public.profiles (id, display_name, username, email, phone_number, avatar_url)
        VALUES (u.id, u.display_name, v_candidate, u.email, u.phone, u.avatar_url)
        ON CONFLICT (id) DO NOTHING;
    END LOOP;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. HARDENED AUTO-CREATE TRIGGER for FUTURE accounts
--    * unique username handling (never blocks the profile insert)
--    * persists the real email
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_default_role_id UUID;
    v_username VARCHAR(50);
    v_display_name VARCHAR(100);
    v_i INT;
BEGIN
    v_username := COALESCE(
        NULLIF(NEW.raw_user_meta_data->>'username', ''),
        NULLIF(NEW.raw_user_meta_data->>'preferred_username', ''),
        'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8)
    );

    v_display_name := COALESCE(
        NULLIF(NEW.raw_user_meta_data->>'full_name', ''),
        NULLIF(NEW.raw_user_meta_data->>'display_name', ''),
        NULLIF(split_part(NEW.email, '@', 1), ''),
        'Student'
    );

    -- ensure globally unique username
    v_i := 1;
    WHILE EXISTS (SELECT 1 FROM public.profiles WHERE username = v_username)
    LOOP
        v_username := LEFT(v_username, 45) || '_' || v_i;
        v_i := v_i + 1;
    END LOOP;

    INSERT INTO public.profiles (id, display_name, username, email, phone_number, avatar_url)
    VALUES (
        NEW.id,
        v_display_name,
        v_username,
        NEW.email,
        NEW.phone,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
    )
    ON CONFLICT (id) DO UPDATE
        SET email       = EXCLUDED.email,
            display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
            avatar_url   = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);

    -- Default student role (if the roles table exists)
    SELECT id INTO v_default_role_id FROM public.roles WHERE name = 'student' LIMIT 1;
    IF v_default_role_id IS NOT NULL THEN
        INSERT INTO public.user_roles (user_id, role_id)
        VALUES (NEW.id, v_default_role_id)
        ON CONFLICT DO NOTHING;
    END IF;

    INSERT INTO public.settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 4. Mailbox indexes to keep profile search fast at scale
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_display_name ON public.profiles (display_name);