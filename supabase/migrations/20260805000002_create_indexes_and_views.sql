-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000002: Indexes, Full-Text Search, Vector Search & Performance Views
-- Tech Stack: PostgreSQL Indexes (B-Tree, GIN, HNSW Vector), Materialized/Analytical Views
-- ============================================================================

-- ============================================================================
-- 1. FOREIGN KEY & HIGH-TRAFFIC B-TREE INDEXES
-- ============================================================================

-- User & Profiles
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles(username);
CREATE INDEX IF NOT EXISTS idx_profiles_xp_total ON public.profiles(xp_total DESC);
CREATE INDEX IF NOT EXISTS idx_profiles_current_level ON public.profiles(current_level);
CREATE INDEX IF NOT EXISTS idx_user_roles_user ON public.user_roles(user_id);
CREATE INDEX IF NOT EXISTS idx_user_roles_role ON public.user_roles(role_id);
CREATE INDEX IF NOT EXISTS idx_followers_follower ON public.followers(follower_id);
CREATE INDEX IF NOT EXISTS idx_followers_following ON public.followers(following_id);

-- Academic Structure
CREATE INDEX IF NOT EXISTS idx_stages_school ON public.stages(school_id);
CREATE INDEX IF NOT EXISTS idx_levels_stage ON public.levels(stage_id);
CREATE INDEX IF NOT EXISTS idx_courses_subject ON public.courses(subject_id);
CREATE INDEX IF NOT EXISTS idx_courses_level ON public.courses(level_id);
CREATE INDEX IF NOT EXISTS idx_courses_teacher ON public.courses(teacher_id);
CREATE INDEX IF NOT EXISTS idx_modules_course ON public.modules(course_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_lessons_module ON public.lessons(module_id, sort_order);
CREATE INDEX IF NOT EXISTS idx_videos_lesson ON public.videos(lesson_id);
CREATE INDEX IF NOT EXISTS idx_pdf_library_lesson ON public.pdf_library(lesson_id);

-- Exercises & Student Progress
CREATE INDEX IF NOT EXISTS idx_exercises_lesson ON public.exercises(lesson_id);
CREATE INDEX IF NOT EXISTS idx_questions_exercise ON public.questions(exercise_id);
CREATE INDEX IF NOT EXISTS idx_answers_question ON public.answers(question_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_student ON public.quiz_attempts(student_id);
CREATE INDEX IF NOT EXISTS idx_quiz_attempts_exercise ON public.quiz_attempts(exercise_id);
CREATE INDEX IF NOT EXISTS idx_student_progress_student ON public.student_progress(student_id);
CREATE INDEX IF NOT EXISTS idx_student_progress_lesson ON public.student_progress(lesson_id);
CREATE INDEX IF NOT EXISTS idx_attendance_student_course ON public.attendance(student_id, course_id, session_date);

-- Assignments & Submissions
CREATE INDEX IF NOT EXISTS idx_assignments_course ON public.assignments(course_id);
CREATE INDEX IF NOT EXISTS idx_submissions_assignment ON public.submissions(assignment_id);
CREATE INDEX IF NOT EXISTS idx_submissions_student ON public.submissions(student_id);

-- Community & Social
CREATE INDEX IF NOT EXISTS idx_community_posts_author ON public.community_posts(author_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_comments_post ON public.comments(post_id, created_at ASC);
CREATE INDEX IF NOT EXISTS idx_comments_author ON public.comments(author_id);
CREATE INDEX IF NOT EXISTS idx_likes_post ON public.likes(post_id) WHERE post_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_likes_comment ON public.likes(comment_id) WHERE comment_id IS NOT NULL;
CREATE INDEX IF NOT EXISTS idx_friends_user ON public.friends(user_id, friend_id);

-- Messaging & Chat
CREATE INDEX IF NOT EXISTS idx_chat_participants_room ON public.chat_participants(room_id, user_id);
CREATE INDEX IF NOT EXISTS idx_messages_room_created ON public.messages(room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_notifications_user_unread ON public.notifications(user_id, is_read) WHERE is_read = FALSE;

-- AI & Embeddings
CREATE INDEX IF NOT EXISTS idx_ai_conversations_user ON public.ai_conversations(user_id);
CREATE INDEX IF NOT EXISTS idx_ai_messages_conversation ON public.ai_messages(conversation_id, created_at ASC);

-- ============================================================================
-- 2. FULL-TEXT & VECTOR SEARCH INDEXES (GIN & HNSW)
-- ============================================================================

-- Full-Text Search GIN Index on Search Index entity
CREATE INDEX IF NOT EXISTS idx_search_index_fts ON public.search_index USING GIN(search_vector);

-- JSONB GIN Index on Settings & Notifications Data
CREATE INDEX IF NOT EXISTS idx_settings_preferences_gin ON public.settings USING GIN(preferences);
CREATE INDEX IF NOT EXISTS idx_notifications_data_gin ON public.notifications USING GIN(data);

-- HNSW Vector Embedding Index for Fast Cosine Similarity (RAG AI Retrieval)
CREATE INDEX IF NOT EXISTS idx_course_embeddings_vector ON public.course_embeddings USING hnsw (embedding vector_cosine_ops);

-- ============================================================================
-- 3. ANALYTICAL PERFORMANCE VIEWS FOR DASHBOARDS ("Tableau" & "Graphs")
-- ============================================================================

-- View: Student Evolution Summary (Aggregated per subject performance for Home Tableau)
CREATE OR REPLACE VIEW public.view_student_subject_performance AS
SELECT 
    p.id AS student_id,
    p.display_name,
    s.id AS subject_id,
    s.name AS subject_name,
    COUNT(DISTINCT c.id) AS total_courses,
    COUNT(DISTINCT l.id) AS total_lessons,
    COUNT(DISTINCT sp.lesson_id) FILTER (WHERE sp.is_completed = TRUE) AS completed_lessons,
    ROUND(
        (COUNT(DISTINCT sp.lesson_id) FILTER (WHERE sp.is_completed = TRUE)::NUMERIC / 
        NULLIF(COUNT(DISTINCT l.id), 0)) * 100, 2
    ) AS completion_percentage,
    COALESCE(AVG(qa.score), 0) AS average_quiz_score
FROM public.profiles p
CROSS JOIN public.subjects s
LEFT JOIN public.courses c ON c.subject_id = s.id
LEFT JOIN public.modules m ON m.course_id = c.id
LEFT JOIN public.lessons l ON l.module_id = m.id
LEFT JOIN public.student_progress sp ON sp.student_id = p.id AND sp.lesson_id = l.id
LEFT JOIN public.exercises e ON e.lesson_id = l.id
LEFT JOIN public.quiz_attempts qa ON qa.exercise_id = e.id AND qa.student_id = p.id
GROUP BY p.id, p.display_name, s.id, s.name;

-- View: Global Leaderboard Rank View
CREATE OR REPLACE VIEW public.view_global_leaderboard AS
SELECT 
    p.id AS user_id,
    p.display_name,
    p.username,
    p.avatar_url,
    p.xp_total,
    p.current_level,
    p.flowers_count,
    DENSE_RANK() OVER (ORDER BY p.xp_total DESC) AS global_rank
FROM public.profiles p
WHERE p.is_active = TRUE;
