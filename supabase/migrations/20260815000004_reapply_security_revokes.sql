-- ============================================================
-- R1 SCHOOL — FIX TABLE-LEVEL GRANTS
-- ============================================================

-- ============================================================
-- PROFILES
-- ============================================================

-- Remove broad table privileges that override the intended
-- column-level security model.
REVOKE SELECT, UPDATE ON public.profiles FROM anon, authenticated;

-- Safe profile fields that clients may read.
GRANT SELECT (
    id,
    display_name,
    username,
    bio,
    avatar_url,
    gender,
    flowers_count,
    xp_total,
    current_level,
    is_active,
    is_verified,
    declared_stage,
    declared_stage_at,
    r1_onboarded,
    r1_onboarded_at,
    updated_at
) ON public.profiles TO anon, authenticated;

-- Users may update only ordinary profile fields.
-- Sensitive/integrity fields remain non-writable.
GRANT UPDATE (
    display_name,
    username,
    bio,
    avatar_url,
    gender,
    declared_stage,
    declared_stage_at,
    updated_at
) ON public.profiles TO authenticated;

-- Keep INSERT available for profile creation, but explicitly
-- remove sensitive/integrity columns from INSERT.
REVOKE INSERT (
    email,
    phone_number,
    date_of_birth,
    is_verified,
    flowers_count,
    is_active,
    last_seen_at,
    created_at,
    xp_total,
    current_level,
    r1_onboarded,
    r1_onboarded_at
) ON public.profiles FROM anon, authenticated;


-- ============================================================
-- MESSAGES
-- ============================================================

-- Remove broad UPDATE privilege.
REVOKE UPDATE ON public.messages FROM anon, authenticated;

-- Messages can only be marked as read directly.
GRANT UPDATE (is_read)
ON public.messages
TO authenticated;

-- Keep normal message reading.
GRANT SELECT ON public.messages TO authenticated;

-- Keep message creation available to authenticated users.
GRANT INSERT ON public.messages TO authenticated;

-- Explicitly ensure message content cannot be updated.
REVOKE UPDATE (
    message_text,
    media_url,
    room_id,
    sender_id,
    created_at
) ON public.messages FROM anon, authenticated;