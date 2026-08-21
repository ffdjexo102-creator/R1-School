-- ============================================================================
-- R1 SCHOOL — v0.8.0 COMMUNITY ACADEMIC UPGRADE (Agent 4)
-- Migration: structured academic post types, scientific papers, reactions,
-- bookmarks, reports/moderation workflow and server-side notifications.
--
-- ADDITIVE ONLY:
--   * New columns on community_posts / comments / likes / reports
--   * New RLS policies for bookmarks + reports (enabled since 000001 but
--     never given policies — fully inaccessible to clients until now)
--   * SECURITY DEFINER RPCs for staff actions (pin / hide / resolve report)
--   * Trigger-driven notifications (comments, replies, teacher responses,
--     report outcomes) — notifications RLS is owner-only, so cross-user
--     creation must happen server-side
--
-- Nothing here touches Tower / Lab / Studio tables.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. ACADEMIC POST TYPES + SCIENTIFIC PAPER METADATA (community_posts)
-- ----------------------------------------------------------------------------
ALTER TABLE public.community_posts
    ADD COLUMN IF NOT EXISTS post_type      TEXT NOT NULL DEFAULT 'discussion'
        CHECK (post_type IN ('discussion','question','project','paper','tutorial','study_note','announcement')),
    ADD COLUMN IF NOT EXISTS title          TEXT,
    ADD COLUMN IF NOT EXISTS abstract       TEXT,
    ADD COLUMN IF NOT EXISTS subject        TEXT,
    ADD COLUMN IF NOT EXISTS faculty        TEXT,
    ADD COLUMN IF NOT EXISTS topic          TEXT,
    ADD COLUMN IF NOT EXISTS level          TEXT,
    ADD COLUMN IF NOT EXISTS keywords       TEXT[] DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS authors_list   TEXT[] DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS references_list JSONB DEFAULT NULL,
    ADD COLUMN IF NOT EXISTS attachment_url TEXT,
    ADD COLUMN IF NOT EXISTS is_hidden      BOOLEAN NOT NULL DEFAULT FALSE,
    ADD COLUMN IF NOT EXISTS helpful_count  INT NOT NULL DEFAULT 0 CHECK (helpful_count >= 0);

ALTER TABLE public.community_posts
    ADD CONSTRAINT community_posts_title_len CHECK (title IS NULL OR char_length(title) BETWEEN 1 AND 300),
    ADD CONSTRAINT community_posts_abstract_len CHECK (abstract IS NULL OR char_length(abstract) <= 4000),
    ADD CONSTRAINT community_posts_keywords_len CHECK (cardinality(keywords) IS NULL OR cardinality(keywords) <= 12),
    ADD CONSTRAINT community_posts_references_len
        CHECK (references_list IS NULL OR jsonb_typeof(references_list) = 'array');

CREATE INDEX IF NOT EXISTS idx_community_posts_type_created
    ON public.community_posts(post_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_community_posts_subject
    ON public.community_posts(subject) WHERE subject IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_community_posts_visible_created
    ON public.community_posts(created_at DESC) WHERE NOT is_hidden;

-- Papers must always carry their academic metadata (enforced server-side).
ALTER TABLE public.community_posts
    ADD CONSTRAINT community_posts_paper_meta
    CHECK (post_type <> 'paper' OR (
        title IS NOT NULL
        AND abstract IS NOT NULL
        AND subject IS NOT NULL
        AND keywords IS NOT NULL AND cardinality(keywords) >= 1
    ));

-- ----------------------------------------------------------------------------
-- 2. REACTIONS: LIKE + HELPFUL (academically appropriate pair)
-- ----------------------------------------------------------------------------
ALTER TABLE public.likes
    ADD COLUMN IF NOT EXISTS kind TEXT NOT NULL DEFAULT 'like'
        CHECK (kind IN ('like','helpful'));

ALTER TABLE public.likes DROP CONSTRAINT IF EXISTS likes_user_post_unique;
ALTER TABLE public.likes DROP CONSTRAINT IF EXISTS likes_user_comment_unique;
ALTER TABLE public.likes
    ADD CONSTRAINT likes_user_post_kind_unique    UNIQUE (user_id, post_id, kind),
    ADD CONSTRAINT likes_user_comment_kind_unique UNIQUE (user_id, comment_id, kind);

CREATE INDEX IF NOT EXISTS idx_likes_post_kind ON public.likes(post_id, kind) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_likes_comment_kind ON public.likes(comment_id, kind) WHERE comment_id IS NOT NULL;

-- Counters: route by kind (replaces the 000013 trigger body).
CREATE OR REPLACE FUNCTION public.fn_sync_like_count()
RETURNS TRIGGER
LANGUAGE plpgsql
SET search_path = public
AS $$
DECLARE
    v_kind TEXT;
BEGIN
    -- Branch on TG_OP BEFORE touching NEW/OLD: the record for the opposite
    -- operation is unassigned, so it must never be referenced.
    v_kind := CASE WHEN TG_OP = 'DELETE' THEN OLD.kind ELSE NEW.kind END;

    IF TG_OP = 'INSERT' THEN
        IF NEW.post_id IS NOT NULL THEN
            IF v_kind = 'helpful' THEN
                UPDATE public.community_posts SET helpful_count = helpful_count + 1 WHERE id = NEW.post_id;
            ELSE
                UPDATE public.community_posts SET likes_count = likes_count + 1 WHERE id = NEW.post_id;
            END IF;
        ELSE
            UPDATE public.comments SET likes_count = likes_count + 1 WHERE id = NEW.comment_id;
        END IF;
        RETURN NEW;
    ELSIF TG_OP = 'DELETE' THEN
        IF OLD.post_id IS NOT NULL THEN
            IF v_kind = 'helpful' THEN
                UPDATE public.community_posts SET helpful_count = GREATEST(helpful_count - 1, 0) WHERE id = OLD.post_id;
            ELSE
                UPDATE public.community_posts SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.post_id;
            END IF;
        ELSE
            UPDATE public.comments SET likes_count = GREATEST(likes_count - 1, 0) WHERE id = OLD.comment_id;
        END IF;
        RETURN OLD;
    END IF;
    RETURN NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- 3. COMMENT EDITS + MODERATION STATE
-- ----------------------------------------------------------------------------
ALTER TABLE public.comments
    ADD COLUMN IF NOT EXISTS updated_at TIMESTAMPTZ,
    ADD COLUMN IF NOT EXISTS is_hidden  BOOLEAN NOT NULL DEFAULT FALSE;

-- Authors/staff may edit text but NEVER flip moderation/pin/counter columns
-- directly — those move only through the SECURITY DEFINER RPCs below
-- (same column-gate pattern the hardening migration applied to profiles).
REVOKE UPDATE (is_pinned, is_hidden, helpful_count, likes_count, comments_count)
    ON public.community_posts FROM anon, authenticated;
REVOKE UPDATE (is_hidden, likes_count)
    ON public.comments FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 4. REPORTS: WORKFLOW COLUMNS + FIRST-TIME RLS POLICIES
-- ----------------------------------------------------------------------------
ALTER TABLE public.reports
    ADD COLUMN IF NOT EXISTS admin_note  TEXT,
    ADD COLUMN IF NOT EXISTS resolved_by UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS resolved_at TIMESTAMPTZ;

DROP POLICY IF EXISTS "Users can file reports" ON public.reports;
CREATE POLICY "Users can file reports" ON public.reports
    FOR INSERT TO authenticated WITH CHECK (reporter_id = auth.uid());

DROP POLICY IF EXISTS "Reporters see their own reports" ON public.reports;
CREATE POLICY "Reporters see their own reports" ON public.reports
    FOR SELECT TO authenticated USING (reporter_id = auth.uid() OR public.is_admin());

-- Status transitions happen exclusively through resolve_report() below.
REVOKE UPDATE ON public.reports FROM anon, authenticated;

-- ----------------------------------------------------------------------------
-- 5. BOOKMARKS (SAVED CONTENT): OWNER-SCOPED RLS
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Users manage their own bookmarks" ON public.bookmarks;
CREATE POLICY "Users manage their own bookmarks" ON public.bookmarks
    FOR ALL TO authenticated USING (user_id = auth.uid()) WITH CHECK (user_id = auth.uid());

CREATE INDEX IF NOT EXISTS idx_bookmarks_user_target ON public.bookmarks(user_id, target_type, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_reports_status_created ON public.reports(status, created_at DESC);

-- ----------------------------------------------------------------------------
-- 6. VISIBILITY POLICIES (hidden content invisible except author + staff)
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Posts viewable by all authenticated" ON public.community_posts;
CREATE POLICY "Posts viewable by all authenticated" ON public.community_posts
    FOR SELECT TO authenticated
    USING (NOT is_hidden OR public.is_admin() OR public.is_teacher() OR author_id = auth.uid());

DROP POLICY IF EXISTS "Comments viewable by all authenticated" ON public.comments;
CREATE POLICY "Comments viewable by all authenticated" ON public.comments
    FOR SELECT TO authenticated
    USING (NOT is_hidden OR public.is_admin() OR public.is_teacher() OR author_id = auth.uid());

-- Only teachers/staff may broadcast announcements (students keep every other type).
DROP POLICY IF EXISTS "Users can create posts" ON public.community_posts;
CREATE POLICY "Users can create posts" ON public.community_posts
    FOR INSERT TO authenticated WITH CHECK (
        author_id = auth.uid()
        AND (post_type <> 'announcement' OR public.is_teacher())
    );

-- Split the legacy FOR ALL owner policy into UPDATE + DELETE. A FOR ALL
-- policy with USING only applies its expression to INSERT as well, and
-- permissive policies OR together — which would have let any author bypass
-- the announcement gate above.
DROP POLICY IF EXISTS "Users can update/delete their own posts" ON public.community_posts;
CREATE POLICY "Users can update their own posts" ON public.community_posts
    FOR UPDATE TO authenticated
    USING (author_id = auth.uid() OR public.is_admin())
    WITH CHECK (author_id = auth.uid() OR public.is_admin());
CREATE POLICY "Users can delete their own posts" ON public.community_posts
    FOR DELETE TO authenticated
    USING (author_id = auth.uid() OR public.is_admin());

-- ----------------------------------------------------------------------------
-- 7. REACTION RPCs (atomic toggles, kind-aware; legacy 1-arg kept working)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.toggle_like_post(p_post_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN public.toggle_like_post(p_post_id, 'like');
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_like_post(p_post_id UUID, p_kind TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_kind NOT IN ('like','helpful') THEN
        RAISE EXCEPTION 'Unknown reaction kind' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.likes
        WHERE user_id = auth.uid() AND post_id = p_post_id AND kind = p_kind
    ) THEN
        DELETE FROM public.likes
        WHERE user_id = auth.uid() AND post_id = p_post_id AND kind = p_kind;
        RETURN false;
    END IF;
    INSERT INTO public.likes (user_id, post_id, kind)
    VALUES (auth.uid(), p_post_id, p_kind);
    RETURN true;
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_like_comment(p_comment_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    RETURN public.toggle_like_comment(p_comment_id, 'like');
END;
$$;

CREATE OR REPLACE FUNCTION public.toggle_like_comment(p_comment_id UUID, p_kind TEXT)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF p_kind NOT IN ('like','helpful') THEN
        RAISE EXCEPTION 'Unknown reaction kind' USING ERRCODE = '22023';
    END IF;
    IF EXISTS (
        SELECT 1 FROM public.likes
        WHERE user_id = auth.uid() AND comment_id = p_comment_id AND kind = p_kind
    ) THEN
        DELETE FROM public.likes
        WHERE user_id = auth.uid() AND comment_id = p_comment_id AND kind = p_kind;
        RETURN false;
    END IF;
    INSERT INTO public.likes (user_id, comment_id, kind)
    VALUES (auth.uid(), p_comment_id, p_kind);
    RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 8. STAFF ACTION RPCs (pin / hide / restore — audited via audit_logs trigger)
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.set_post_pinned(p_post_id UUID, p_pinned BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT (public.is_teacher() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Only teachers and admins can pin posts' USING ERRCODE = '42501';
    END IF;
    UPDATE public.community_posts SET is_pinned = p_pinned WHERE id = p_post_id;
    RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_post_hidden(p_post_id UUID, p_hidden BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT (public.is_teacher() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Only teachers and admins can moderate posts' USING ERRCODE = '42501';
    END IF;
    UPDATE public.community_posts SET is_hidden = p_hidden WHERE id = p_post_id;
    RETURN FOUND;
END;
$$;

CREATE OR REPLACE FUNCTION public.set_comment_hidden(p_comment_id UUID, p_hidden BOOLEAN)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT (public.is_teacher() OR public.is_admin()) THEN
        RAISE EXCEPTION 'Only teachers and admins can moderate comments' USING ERRCODE = '42501';
    END IF;
    UPDATE public.comments SET is_hidden = p_hidden WHERE id = p_comment_id;
    RETURN FOUND;
END;
$$;

-- Admin-only report resolution. Writes the outcome notification to the
-- reporter (server-side, bypassing the owner-only notifications RLS).
CREATE OR REPLACE FUNCTION public.resolve_report(
    p_report_id UUID,
    p_status    TEXT,
    p_note      TEXT DEFAULT ''
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_reporter UUID;
    v_target   TEXT;
BEGIN
    IF NOT public.is_admin() THEN
        RAISE EXCEPTION 'Only admins can resolve reports' USING ERRCODE = '42501';
    END IF;
    IF p_status NOT IN ('under_review','resolved','dismissed') THEN
        RAISE EXCEPTION 'Invalid report status' USING ERRCODE = '22023';
    END IF;

    SELECT reporter_id, target_type INTO v_reporter, v_target
    FROM public.reports WHERE id = p_report_id;
    IF v_reporter IS NULL THEN
        RETURN FALSE;
    END IF;

    UPDATE public.reports
       SET status = p_status,
           admin_note = NULLIF(p_note, ''),
           resolved_by = auth.uid(),
           resolved_at = CASE WHEN p_status IN ('resolved','dismissed') THEN CURRENT_TIMESTAMP ELSE NULL END
     WHERE id = p_report_id;

    IF p_status IN ('resolved','dismissed') THEN
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            v_reporter,
            CASE WHEN p_status = 'resolved' THEN 'Your report was resolved' ELSE 'Your report was reviewed' END,
            CASE WHEN p_status = 'resolved'
                 THEN 'Thank you — the reported ' || COALESCE(v_target,'content') || ' was handled by a moderator.'
                 ELSE 'A moderator reviewed your report and decided no action was needed.' END,
            'report_status',
            jsonb_build_object('report_id', p_report_id, 'status', p_status)
        );
    END IF;
    RETURN TRUE;
END;
$$;

GRANT EXECUTE ON FUNCTION public.toggle_like_post(UUID, TEXT)     TO authenticated;
GRANT EXECUTE ON FUNCTION public.toggle_like_comment(UUID, TEXT) TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_post_pinned(UUID, BOOLEAN)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_post_hidden(UUID, BOOLEAN)  TO authenticated;
GRANT EXECUTE ON FUNCTION public.set_comment_hidden(UUID, BOOLEAN) TO authenticated;
GRANT EXECUTE ON FUNCTION public.resolve_report(UUID, TEXT, TEXT)  TO authenticated;
REVOKE ALL ON FUNCTION public.toggle_like_post(UUID, TEXT)     FROM PUBLIC;
REVOKE ALL ON FUNCTION public.toggle_like_comment(UUID, TEXT)  FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_post_pinned(UUID, BOOLEAN)   FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_post_hidden(UUID, BOOLEAN)   FROM PUBLIC;
REVOKE ALL ON FUNCTION public.set_comment_hidden(UUID, BOOLEAN) FROM PUBLIC;
REVOKE ALL ON FUNCTION public.resolve_report(UUID, TEXT, TEXT)  FROM PUBLIC;

-- Supabase default privileges explicitly grant EXECUTE to anon at creation,
-- bypassing the PUBLIC revoke — strip it so only authenticated/service_role
-- can call community RPCs (server-side role checks remain the hard gate).
REVOKE EXECUTE ON FUNCTION public.toggle_like_post(UUID)          FROM anon;
REVOKE EXECUTE ON FUNCTION public.toggle_like_post(UUID, TEXT)    FROM anon;
REVOKE EXECUTE ON FUNCTION public.toggle_like_comment(UUID)       FROM anon;
REVOKE EXECUTE ON FUNCTION public.toggle_like_comment(UUID, TEXT) FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_post_pinned(UUID, BOOLEAN)  FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_post_hidden(UUID, BOOLEAN)  FROM anon;
REVOKE EXECUTE ON FUNCTION public.set_comment_hidden(UUID, BOOLEAN) FROM anon;
REVOKE EXECUTE ON FUNCTION public.resolve_report(UUID, TEXT, TEXT)  FROM anon;

-- ----------------------------------------------------------------------------
-- 9. SERVER-SIDE NOTIFICATIONS (comments / replies / teacher responses)
--    notifications RLS is strictly owner-scoped, so cross-user creation must
--    run inside the trigger (SECURITY DEFINER).
-- ----------------------------------------------------------------------------
CREATE OR REPLACE FUNCTION public.fn_notify_on_comment()
RETURNS TRIGGER
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_post_author UUID;
    v_parent_author UUID;
    v_commenter_name TEXT;
    v_is_teacher BOOLEAN;
    v_snippet TEXT;
BEGIN
    SELECT display_name INTO v_commenter_name
    FROM public.profiles WHERE id = NEW.author_id;
    v_is_teacher := public.is_teacher();

    SELECT author_id INTO v_post_author
    FROM public.community_posts WHERE id = NEW.post_id;

    -- Comment on someone's post (skip self + skip when it's a reply, which
    -- notifies the parent author below instead).
    IF NEW.parent_id IS NULL AND v_post_author IS NOT NULL AND v_post_author <> NEW.author_id THEN
        v_snippet := left(NEW.content, 140);
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            v_post_author,
            CASE WHEN v_is_teacher THEN 'A teacher responded to your post'
                 ELSE (COALESCE(v_commenter_name, 'Someone') || ' commented on your post') END,
            v_snippet,
            CASE WHEN v_is_teacher THEN 'teacher_response' ELSE 'comment' END,
            jsonb_build_object('post_id', NEW.post_id, 'comment_id', NEW.id)
        );
    END IF;

    -- Reply to a comment.
    IF NEW.parent_id IS NOT NULL THEN
        SELECT author_id INTO v_parent_author
        FROM public.comments WHERE id = NEW.parent_id;
        IF v_parent_author IS NOT NULL AND v_parent_author <> NEW.author_id THEN
            INSERT INTO public.notifications (user_id, title, body, type, data)
            VALUES (
                v_parent_author,
                CASE WHEN v_is_teacher THEN 'A teacher replied to your comment'
                     ELSE (COALESCE(v_commenter_name, 'Someone') || ' replied to your comment') END,
                left(NEW.content, 140),
                CASE WHEN v_is_teacher THEN 'teacher_response' ELSE 'reply' END,
                jsonb_build_object('post_id', NEW.post_id, 'comment_id', NEW.parent_id)
            );
        END IF;
    END IF;

    RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_notify_on_comment ON public.comments;
CREATE TRIGGER trg_notify_on_comment
    AFTER INSERT ON public.comments
    FOR EACH ROW EXECUTE FUNCTION public.fn_notify_on_comment();

-- ----------------------------------------------------------------------------
-- 10. REALTIME: live notification delivery
-- ----------------------------------------------------------------------------
DO $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM pg_publication_tables
        WHERE pubname = 'supabase_realtime'
          AND schemaname = 'public'
          AND tablename = 'notifications'
    ) THEN
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.notifications;');
    END IF;
EXCEPTION WHEN undefined_object THEN
    NULL;
END;
$$;
