-- ============================================================================
-- R1 UNIVERSITY — PUSH DEVICE REGISTRATION RLS, RPCs & CHAT NOTIFICATION TRIGGER
-- Reuses existing public.devices, public.notifications, and public.messages.
-- ============================================================================

-- 1. Owner-scoped RLS policies on public.devices
DROP POLICY IF EXISTS "Users can view own devices" ON public.devices;
CREATE POLICY "Users can view own devices" ON public.devices
    FOR SELECT TO authenticated
    USING (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can register own devices" ON public.devices;
CREATE POLICY "Users can register own devices" ON public.devices
    FOR INSERT TO authenticated
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can update own devices" ON public.devices;
CREATE POLICY "Users can update own devices" ON public.devices
    FOR UPDATE TO authenticated
    USING (auth.uid() = user_id)
    WITH CHECK (auth.uid() = user_id);

DROP POLICY IF EXISTS "Users can delete own devices" ON public.devices;
CREATE POLICY "Users can delete own devices" ON public.devices
    FOR DELETE TO authenticated
    USING (auth.uid() = user_id);

-- 2. Atomic device token registration / unregistration (supports account switching)
CREATE OR REPLACE FUNCTION public.register_device_token(
    p_token TEXT,
    p_device_type TEXT DEFAULT 'android',
    p_device_name TEXT DEFAULT NULL
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_token TEXT := trim(COALESCE(p_token, ''));
    v_type TEXT;
    v_name TEXT;
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    IF length(v_token) < 1 OR length(v_token) > 512 THEN
        RAISE EXCEPTION 'Invalid device token';
    END IF;

    v_type := CASE
        WHEN lower(trim(COALESCE(p_device_type, ''))) IN ('android', 'ios', 'web')
            THEN lower(trim(p_device_type))
        ELSE 'android'
    END;

    v_name := NULLIF(left(trim(COALESCE(p_device_name, '')), 100), '');

    -- Remove any prior association for this physical device token (e.g. account switch).
    DELETE FROM public.devices
    WHERE fcm_token = v_token
      AND user_id <> v_uid;

    INSERT INTO public.devices (user_id, fcm_token, device_type, device_name, last_active_at)
    VALUES (v_uid, v_token, v_type, v_name, NOW())
    ON CONFLICT (user_id, fcm_token) DO UPDATE
    SET device_type = EXCLUDED.device_type,
        device_name = COALESCE(EXCLUDED.device_name, public.devices.device_name),
        last_active_at = NOW();
END;
$$;

CREATE OR REPLACE FUNCTION public.unregister_device_token(
    p_token TEXT
)
RETURNS VOID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_uid UUID := auth.uid();
    v_token TEXT := trim(COALESCE(p_token, ''));
BEGIN
    IF v_uid IS NULL THEN
        RAISE EXCEPTION 'Authentication required' USING ERRCODE = '42501';
    END IF;

    IF length(v_token) = 0 THEN
        RETURN;
    END IF;

    DELETE FROM public.devices
    WHERE user_id = v_uid
      AND fcm_token = v_token;
END;
$$;

REVOKE ALL ON FUNCTION public.register_device_token(TEXT, TEXT, TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.register_device_token(TEXT, TEXT, TEXT) TO authenticated;

REVOKE ALL ON FUNCTION public.unregister_device_token(TEXT) FROM PUBLIC, anon;
GRANT EXECUTE ON FUNCTION public.unregister_device_token(TEXT) TO authenticated;

-- 3. Server-side notification trigger for incoming chat messages
CREATE OR REPLACE FUNCTION public.fn_notify_on_message()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sender_name TEXT;
    v_preview TEXT;
BEGIN
    SELECT display_name INTO v_sender_name
    FROM public.profiles
    WHERE id = NEW.sender_id;

    v_preview := left(trim(COALESCE(NEW.message_text, '')), 140);
    IF v_preview = '' AND NEW.media_url IS NOT NULL THEN
        v_preview := 'Sent an attachment';
    END IF;

    IF v_preview = '' THEN
        RETURN NEW;
    END IF;

    INSERT INTO public.notifications (user_id, title, body, type, data)
    SELECT
        cp.user_id,
        COALESCE(NULLIF(trim(v_sender_name), ''), 'New message'),
        v_preview,
        'chat',
        jsonb_build_object('room_id', NEW.room_id, 'message_id', NEW.id)
    FROM public.chat_participants cp
    WHERE cp.room_id = NEW.room_id
      AND cp.user_id <> NEW.sender_id;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_message ON public.messages;
CREATE TRIGGER trg_notify_on_message
    AFTER INSERT ON public.messages
    FOR EACH ROW EXECUTE FUNCTION public.fn_notify_on_message();
