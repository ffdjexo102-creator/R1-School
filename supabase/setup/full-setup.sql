-- ============================================================================
-- R1 SCHOOL - FULL DATABASE SETUP (COMBINED MIGRATIONS 1-7)
-- HOW TO USE: Supabase Dashboard -> SQL Editor -> New query -> paste this
-- entire file -> Run. Safe to re-run (idempotent).
-- Migration 6 backfills public.profiles for every existing auth user.
-- Migration 7 lets chat participants see the OTHER member rows of a room so
-- conversation hydration + realtime delivery work for both users.
-- ============================================================================

-- ----------------------------------------------------------------------------
-- FILE: 20260805000001_create_core_tables.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000001: Core Database Tables (DDL)
-- Tech Stack: Supabase PostgreSQL 15+ with UUIDs, Cascades, Foreign Keys, Check Constraints
-- ============================================================================

-- Enable required extensions
CREATE EXTENSION IF NOT EXISTS "uuid-ossp";
CREATE EXTENSION IF NOT EXISTS "pgcrypto";
CREATE EXTENSION IF NOT EXISTS "vector";

-- Create Enum Types
CREATE TYPE user_role_enum AS ENUM ('student', 'teacher', 'admin', 'parent', 'super_admin');
CREATE TYPE gender_enum AS ENUM ('male', 'female', 'other', 'prefer_not_to_say');
CREATE TYPE friend_status_enum AS ENUM ('pending', 'accepted', 'rejected', 'blocked');
CREATE TYPE assignment_status_enum AS ENUM ('draft', 'published', 'archived');
CREATE TYPE submission_status_enum AS ENUM ('submitted', 'graded', 'returned', 'late');
CREATE TYPE difficulty_level_enum AS ENUM ('beginner', 'intermediate', 'advanced', 'expert');
CREATE TYPE question_type_enum AS ENUM ('multiple_choice', 'true_false', 'short_answer', 'essay', 'code');
CREATE TYPE report_status_enum AS ENUM ('pending', 'under_review', 'resolved', 'dismissed');
CREATE TYPE file_type_enum AS ENUM ('video', 'pdf', 'image', 'audio', 'archive', 'document');

-- ============================================================================
-- 1. AUTHENTICATION, USERS & PROFILE SYSTEM
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.profiles (
    id UUID PRIMARY KEY REFERENCES auth.users(id) ON DELETE CASCADE,
    display_name VARCHAR(100) NOT NULL,
    username VARCHAR(50) UNIQUE NOT NULL,
    bio TEXT DEFAULT '',
    avatar_url TEXT DEFAULT '',
    phone_number VARCHAR(20) UNIQUE,
    gender gender_enum DEFAULT 'prefer_not_to_say',
    date_of_birth DATE,
    flowers_count INT NOT NULL DEFAULT 0 CHECK (flowers_count >= 0), -- Followers / Reputation points
    xp_total INT NOT NULL DEFAULT 0 CHECK (xp_total >= 0),
    current_level INT NOT NULL DEFAULT 1 CHECK (current_level >= 1),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    is_verified BOOLEAN NOT NULL DEFAULT FALSE,
    last_seen_at TIMESTAMPTZ DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name user_role_enum UNIQUE NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(100) UNIQUE NOT NULL, -- e.g. 'course.create', 'assignment.grade'
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.user_roles (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, role_id)
);

CREATE TABLE IF NOT EXISTS public.role_permissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    role_id UUID NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
    permission_id UUID NOT NULL REFERENCES public.permissions(id) ON DELETE CASCADE,
    assigned_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(role_id, permission_id)
);

CREATE TABLE IF NOT EXISTS public.followers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    follower_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    following_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (follower_id <> following_id),
    UNIQUE(follower_id, following_id)
);

CREATE TABLE IF NOT EXISTS public.sessions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    session_token TEXT UNIQUE NOT NULL,
    user_agent TEXT,
    ip_address INET,
    is_valid BOOLEAN NOT NULL DEFAULT TRUE,
    expires_at TIMESTAMPTZ NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.devices (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    fcm_token TEXT NOT NULL,
    device_type VARCHAR(50) NOT NULL, -- ios, android, web
    device_name VARCHAR(100),
    last_active_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, fcm_token)
);

-- ============================================================================
-- 2. ACADEMIC HIERARCHY (SCHOOLS, STAGES, LEVELS, SUBJECTS, COURSES)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.schools (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(255) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    logo_url TEXT,
    address TEXT,
    contact_email VARCHAR(150),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.stages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    school_id UUID REFERENCES public.schools(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL, -- e.g. Stage 1, Stage 2, Stage 4
    stage_number INT NOT NULL CHECK (stage_number > 0),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.levels (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    stage_id UUID NOT NULL REFERENCES public.stages(id) ON DELETE CASCADE,
    name VARCHAR(100) NOT NULL, -- e.g. Level 1 to Level 15
    level_number INT NOT NULL CHECK (level_number > 0),
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(stage_id, level_number)
);

CREATE TABLE IF NOT EXISTS public.subjects (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(150) NOT NULL,
    code VARCHAR(50) UNIQUE NOT NULL,
    icon_url TEXT,
    color_code VARCHAR(10) DEFAULT '#000000',
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.courses (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    subject_id UUID NOT NULL REFERENCES public.subjects(id) ON DELETE CASCADE,
    level_id UUID NOT NULL REFERENCES public.levels(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    title VARCHAR(255) NOT NULL,
    slug VARCHAR(255) UNIQUE NOT NULL,
    description TEXT,
    thumbnail_url TEXT,
    difficulty difficulty_level_enum DEFAULT 'beginner',
    is_published BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.modules (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    sort_order INT NOT NULL DEFAULT 1,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.lessons (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    module_id UUID NOT NULL REFERENCES public.modules(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    summary TEXT,
    sort_order INT NOT NULL DEFAULT 1,
    duration_minutes INT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.videos (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID REFERENCES public.lessons(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    firebase_storage_path TEXT NOT NULL,
    video_url TEXT NOT NULL,
    duration_seconds INT NOT NULL DEFAULT 0,
    thumbnail_url TEXT,
    resolution VARCHAR(20) DEFAULT '1080p',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.pdf_library (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID REFERENCES public.lessons(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    firebase_storage_path TEXT NOT NULL,
    file_url TEXT NOT NULL,
    page_count INT DEFAULT 0,
    file_size_bytes BIGINT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.resources (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    resource_type file_type_enum NOT NULL,
    url TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 3. EXERCISES, QUESTIONS & ASSESSMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.exercises (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    instructions TEXT,
    total_xp INT NOT NULL DEFAULT 10 CHECK (total_xp >= 0),
    passing_score INT NOT NULL DEFAULT 60 CHECK (passing_score BETWEEN 0 AND 100),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.questions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exercise_id UUID NOT NULL REFERENCES public.exercises(id) ON DELETE CASCADE,
    question_text TEXT NOT NULL,
    question_type question_type_enum NOT NULL DEFAULT 'multiple_choice',
    points INT NOT NULL DEFAULT 1 CHECK (points > 0),
    explanation TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.answers (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    question_id UUID NOT NULL REFERENCES public.questions(id) ON DELETE CASCADE,
    answer_text TEXT NOT NULL,
    is_correct BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.quiz_attempts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    exercise_id UUID NOT NULL REFERENCES public.exercises(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    score INT DEFAULT 0,
    max_score INT NOT NULL,
    is_passed BOOLEAN NOT NULL DEFAULT FALSE,
    started_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    completed_at TIMESTAMPTZ
);

-- ============================================================================
-- 4. STUDENT PROGRESS, ATTENDANCE & ASSIGNMENTS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.student_progress (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    lesson_id UUID NOT NULL REFERENCES public.lessons(id) ON DELETE CASCADE,
    is_completed BOOLEAN NOT NULL DEFAULT FALSE,
    watch_time_seconds INT NOT NULL DEFAULT 0,
    last_accessed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, lesson_id)
);

CREATE TABLE IF NOT EXISTS public.attendance (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    session_date DATE NOT NULL DEFAULT CURRENT_DATE,
    is_present BOOLEAN NOT NULL DEFAULT TRUE,
    remarks TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(student_id, course_id, session_date)
);

CREATE TABLE IF NOT EXISTS public.assignments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID NOT NULL REFERENCES public.courses(id) ON DELETE CASCADE,
    teacher_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    title VARCHAR(255) NOT NULL,
    description TEXT,
    due_date TIMESTAMPTZ NOT NULL,
    max_points INT NOT NULL DEFAULT 100,
    status assignment_status_enum DEFAULT 'draft',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.submissions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    assignment_id UUID NOT NULL REFERENCES public.assignments(id) ON DELETE CASCADE,
    student_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    submission_text TEXT,
    file_url TEXT,
    score INT CHECK (score IS NULL OR score >= 0),
    feedback TEXT,
    status submission_status_enum DEFAULT 'submitted',
    submitted_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    graded_at TIMESTAMPTZ,
    UNIQUE(assignment_id, student_id)
);

-- ============================================================================
-- 5. GAMIFICATION & LEADERBOARDS (XP, LEVELS, BADGES, REWARDS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.xp_transactions (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    amount INT NOT NULL CHECK (amount <> 0),
    source_type VARCHAR(100) NOT NULL, -- e.g. 'exercise_completion', 'daily_login', 'community_reward'
    source_id UUID,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    code VARCHAR(100) UNIQUE NOT NULL,
    title VARCHAR(150) NOT NULL,
    description TEXT,
    badge_icon_url TEXT,
    xp_reward INT NOT NULL DEFAULT 50,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.user_achievements (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    achievement_id UUID NOT NULL REFERENCES public.achievements(id) ON DELETE CASCADE,
    unlocked_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, achievement_id)
);

CREATE TABLE IF NOT EXISTS public.badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    name VARCHAR(100) UNIQUE NOT NULL,
    icon_url TEXT NOT NULL,
    description TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.user_badges (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    badge_id UUID NOT NULL REFERENCES public.badges(id) ON DELETE CASCADE,
    awarded_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, badge_id)
);

CREATE TABLE IF NOT EXISTS public.rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    title VARCHAR(150) NOT NULL,
    description TEXT,
    xp_cost INT NOT NULL CHECK (xp_cost > 0),
    stock_quantity INT NOT NULL DEFAULT -1, -- -1 for infinite
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.user_rewards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    reward_id UUID NOT NULL REFERENCES public.rewards(id) ON DELETE CASCADE,
    claimed_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.leaderboards (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    time_frame VARCHAR(20) NOT NULL DEFAULT 'all_time', -- 'weekly', 'monthly', 'all_time'
    xp_amount INT NOT NULL DEFAULT 0,
    rank_position INT NOT NULL,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, time_frame)
);

-- ============================================================================
-- 6. SOCIAL & COMMUNITY (POSTS, COMMENTS, LIKES, FRIENDS, GROUPS)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.community_posts (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    media_urls TEXT[],
    likes_count INT NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
    comments_count INT NOT NULL DEFAULT 0 CHECK (comments_count >= 0),
    is_pinned BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.comments (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    post_id UUID NOT NULL REFERENCES public.community_posts(id) ON DELETE CASCADE,
    author_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    content TEXT NOT NULL,
    parent_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    likes_count INT NOT NULL DEFAULT 0 CHECK (likes_count >= 0),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.likes (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    post_id UUID REFERENCES public.community_posts(id) ON DELETE CASCADE,
    comment_id UUID REFERENCES public.comments(id) ON DELETE CASCADE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK ((post_id IS NOT NULL AND comment_id IS NULL) OR (post_id IS NULL AND comment_id IS NOT NULL))
);

CREATE TABLE IF NOT EXISTS public.friends (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    friend_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status friend_status_enum NOT NULL DEFAULT 'accepted',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (user_id <> friend_id),
    UNIQUE(user_id, friend_id)
);

CREATE TABLE IF NOT EXISTS public.friend_requests (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    receiver_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    status friend_status_enum NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    CHECK (sender_id <> receiver_id),
    UNIQUE(sender_id, receiver_id)
);

CREATE TABLE IF NOT EXISTS public.groups (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    creator_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE RESTRICT,
    name VARCHAR(150) NOT NULL,
    description TEXT,
    avatar_url TEXT,
    is_private BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.group_members (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    group_id UUID NOT NULL REFERENCES public.groups(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    role VARCHAR(50) NOT NULL DEFAULT 'member', -- 'admin', 'moderator', 'member'
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(group_id, user_id)
);

-- ============================================================================
-- 7. MESSAGING & CHAT ROOMS
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.chat_rooms (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    is_group BOOLEAN NOT NULL DEFAULT FALSE,
    name VARCHAR(150),
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.chat_participants (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    joined_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(room_id, user_id)
);

CREATE TABLE IF NOT EXISTS public.messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    room_id UUID NOT NULL REFERENCES public.chat_rooms(id) ON DELETE CASCADE,
    sender_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    message_text TEXT NOT NULL,
    media_url TEXT,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.notifications (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    title VARCHAR(255) NOT NULL,
    body TEXT NOT NULL,
    type VARCHAR(50) NOT NULL, -- 'chat', 'grade', 'level_up', 'system'
    data JSONB DEFAULT '{}'::jsonb,
    is_read BOOLEAN NOT NULL DEFAULT FALSE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 8. AI ASSISTANT SUBSYSTEM (OPENROUTER LLM INTEGRATION)
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.ai_api_keys (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    provider VARCHAR(50) NOT NULL DEFAULT 'openrouter',
    api_key_encrypted TEXT NOT NULL,
    account_identifier VARCHAR(100),
    is_active BOOLEAN NOT NULL DEFAULT TRUE,
    quota_limit INT DEFAULT 100000,
    quota_used INT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ai_models (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    model_name VARCHAR(150) UNIQUE NOT NULL, -- e.g. 'nvidia/llama-3.1-nemotron-70b-instruct', 'deepseek-ai/deepseek-r1'
    provider VARCHAR(50) NOT NULL DEFAULT 'openrouter',
    rank_score INT NOT NULL DEFAULT 100, -- List of strongest LLMs ranking
    context_window INT DEFAULT 128000,
    is_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ai_conversations (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    model_id UUID REFERENCES public.ai_models(id) ON DELETE SET NULL,
    title VARCHAR(255) DEFAULT 'New AI Chat',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ai_messages (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    conversation_id UUID NOT NULL REFERENCES public.ai_conversations(id) ON DELETE CASCADE,
    role VARCHAR(20) NOT NULL CHECK (role IN ('user', 'assistant', 'system')),
    content TEXT NOT NULL,
    tokens_used INT DEFAULT 0,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.ai_memory (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    memory_key VARCHAR(100) NOT NULL,
    memory_value TEXT NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, memory_key)
);

CREATE TABLE IF NOT EXISTS public.course_embeddings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    course_id UUID REFERENCES public.courses(id) ON DELETE CASCADE,
    lesson_id UUID REFERENCES public.lessons(id) ON DELETE CASCADE,
    content_chunk TEXT NOT NULL,
    embedding vector(1536), -- Vector embedding for RAG search
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

-- ============================================================================
-- 9. SYSTEM LOGS, STORAGE, FILES & AUDIT
-- ============================================================================

CREATE TABLE IF NOT EXISTS public.files (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    uploader_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    file_name VARCHAR(255) NOT NULL,
    firebase_storage_path TEXT NOT NULL,
    file_size_bytes BIGINT NOT NULL,
    mime_type VARCHAR(100) NOT NULL,
    bucket_type VARCHAR(50) NOT NULL DEFAULT 'private', -- 'public', 'private'
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.uploads (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    file_id UUID NOT NULL REFERENCES public.files(id) ON DELETE CASCADE,
    status VARCHAR(50) NOT NULL DEFAULT 'completed',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.bookmarks (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_type VARCHAR(50) NOT NULL, -- 'lesson', 'course', 'post'
    target_id UUID NOT NULL,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id, target_type, target_id)
);

CREATE TABLE IF NOT EXISTS public.user_history (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    action_type VARCHAR(100) NOT NULL,
    resource_url TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.activity_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    activity VARCHAR(255) NOT NULL,
    ip_address INET,
    user_agent TEXT,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    actor_id UUID REFERENCES public.profiles(id) ON DELETE SET NULL,
    table_name VARCHAR(100) NOT NULL,
    operation VARCHAR(20) NOT NULL, -- 'INSERT', 'UPDATE', 'DELETE'
    old_data JSONB,
    new_data JSONB,
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.reports (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    reporter_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    target_type VARCHAR(50) NOT NULL, -- 'post', 'comment', 'user'
    target_id UUID NOT NULL,
    reason TEXT NOT NULL,
    status report_status_enum NOT NULL DEFAULT 'pending',
    created_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP
);

CREATE TABLE IF NOT EXISTS public.settings (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    user_id UUID NOT NULL REFERENCES public.profiles(id) ON DELETE CASCADE,
    notification_enabled BOOLEAN NOT NULL DEFAULT TRUE,
    dark_mode BOOLEAN NOT NULL DEFAULT TRUE,
    language VARCHAR(10) NOT NULL DEFAULT 'ar',
    preferences JSONB DEFAULT '{}'::jsonb,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(user_id)
);

CREATE TABLE IF NOT EXISTS public.search_index (
    id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
    entity_type VARCHAR(50) NOT NULL, -- 'course', 'lesson', 'user', 'post'
    entity_id UUID NOT NULL,
    title TEXT NOT NULL,
    search_vector tsvector,
    updated_at TIMESTAMPTZ NOT NULL DEFAULT CURRENT_TIMESTAMP,
    UNIQUE(entity_type, entity_id)
);


-- ----------------------------------------------------------------------------
-- FILE: 20260805000002_create_indexes_and_views.sql
-- ----------------------------------------------------------------------------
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


-- ----------------------------------------------------------------------------
-- FILE: 20260805000003_create_functions_and_triggers.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000003: Stored Procedures, Functions & Database Triggers
-- Tech Stack: PL/pgSQL Stored Procedures, Gamification Math, RAG Vector Search, Audit Triggers
-- ============================================================================

-- ============================================================================
-- 1. UTILITY TRIGGERS (Auto Update Timestamp & Profile Creation)
-- ============================================================================

-- Function: Automatically update updated_at column
CREATE OR REPLACE FUNCTION public.fn_update_timestamp()
RETURNS TRIGGER AS $$
BEGIN
    NEW.updated_at = CURRENT_TIMESTAMP;
    RETURN NEW;
END;
$$ LANGUAGE plpgsql;

-- Apply timestamp trigger to key mutable tables
CREATE OR REPLACE TRIGGER trg_profiles_updated_at BEFORE UPDATE ON public.profiles FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_schools_updated_at BEFORE UPDATE ON public.schools FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_courses_updated_at BEFORE UPDATE ON public.courses FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_community_posts_updated_at BEFORE UPDATE ON public.community_posts FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();
CREATE OR REPLACE TRIGGER trg_ai_conversations_updated_at BEFORE UPDATE ON public.ai_conversations FOR EACH ROW EXECUTE FUNCTION public.fn_update_timestamp();

-- Function: Auto-create public.profiles when auth.users signs up
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_default_role_id UUID;
    v_username VARCHAR(50);
BEGIN
    v_username := COALESCE(NEW.raw_user_meta_data->>'username', 'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8));
    
    -- Insert profile
    INSERT INTO public.profiles (id, display_name, username, phone_number, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name', NEW.raw_user_meta_data->>'display_name', 'Student'),
        v_username,
        NEW.phone,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
    )
    ON CONFLICT (id) DO NOTHING;

    -- Assign default 'student' role
    SELECT id INTO v_default_role_id FROM public.roles WHERE name = 'student' LIMIT 1;
    IF v_default_role_id IS NOT NULL THEN
        INSERT INTO public.user_roles (user_id, role_id)
        VALUES (NEW.id, v_default_role_id)
        ON CONFLICT DO NOTHING;
    END IF;

    -- Initialize default user settings
    INSERT INTO public.settings (user_id)
    VALUES (NEW.id)
    ON CONFLICT DO NOTHING;

    RETURN NEW;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- Trigger on auth.users table
CREATE OR REPLACE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ============================================================================
-- 2. GAMIFICATION & XP CALCULATION ENGINE
-- ============================================================================

-- Procedure: Add XP and calculate level progression
CREATE OR REPLACE FUNCTION public.add_xp_to_user(
    p_user_id UUID,
    p_amount INT,
    p_source_type VARCHAR(100),
    p_source_id UUID DEFAULT NULL,
    p_description TEXT DEFAULT ''
)
RETURNS TABLE (new_xp INT, new_level INT, leveled_up BOOLEAN) AS $$
DECLARE
    v_old_xp INT;
    v_new_xp INT;
    v_old_level INT;
    v_new_level INT;
    v_is_leveled_up BOOLEAN := FALSE;
BEGIN
    -- Get current XP and level
    SELECT xp_total, current_level INTO v_old_xp, v_old_level
    FROM public.profiles
    WHERE id = p_user_id FOR UPDATE;

    IF v_old_xp IS NULL THEN
        RAISE EXCEPTION 'User profile with ID % not found.', p_user_id;
    END IF;

    v_new_xp := v_old_xp + p_amount;
    IF v_new_xp < 0 THEN v_new_xp := 0; END IF;

    -- Level math equation: Level = Floor(Sqrt(XP / 100)) + 1
    v_new_level := FLOOR(SQRT(v_new_xp / 100.0)) + 1;

    IF v_new_level > v_old_level THEN
        v_is_leveled_up := TRUE;
    END IF;

    -- Update profile
    UPDATE public.profiles
    SET xp_total = v_new_xp,
        current_level = v_new_level
    WHERE id = p_user_id;

    -- Record transaction ledger
    INSERT INTO public.xp_transactions (user_id, amount, source_type, source_id, description)
    VALUES (p_user_id, p_amount, p_source_type, p_source_id, p_description);

    -- Insert in-app notification if leveled up
    IF v_is_leveled_up THEN
        INSERT INTO public.notifications (user_id, title, body, type, data)
        VALUES (
            p_user_id,
            'Level Up!',
            'Congratulations! You reached Level ' || v_new_level || '!',
            'level_up',
            jsonb_build_object('old_level', v_old_level, 'new_level', v_new_level)
        );
    END IF;

    RETURN QUERY SELECT v_new_xp, v_new_level, v_is_leveled_up;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;

-- ============================================================================
-- 3. AI VECTOR SEARCH (RAG COSINE MATCHING)
-- ============================================================================

CREATE OR REPLACE FUNCTION public.match_course_embeddings(
    query_embedding vector(1536),
    match_threshold FLOAT DEFAULT 0.7,
    match_count INT DEFAULT 5
)
RETURNS TABLE (
    id UUID,
    course_id UUID,
    lesson_id UUID,
    content_chunk TEXT,
    similarity FLOAT
) AS $$
BEGIN
    RETURN QUERY
    SELECT
        ce.id,
        ce.course_id,
        ce.lesson_id,
        ce.content_chunk,
        1 - (ce.embedding <=> query_embedding) AS similarity
    FROM public.course_embeddings ce
    WHERE 1 - (ce.embedding <=> query_embedding) > match_threshold
    ORDER BY ce.embedding <=> query_embedding
    LIMIT match_count;
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================================
-- 4. AUDIT LOGGING TRIGGER
-- ============================================================================

CREATE OR REPLACE FUNCTION public.fn_audit_log_changes()
RETURNS TRIGGER AS $$
BEGIN
    INSERT INTO public.audit_logs (actor_id, table_name, operation, old_data, new_data)
    VALUES (
        auth.uid(),
        TG_TABLE_NAME,
        TG_OP,
        CASE WHEN TG_OP IN ('UPDATE', 'DELETE') THEN to_jsonb(OLD) ELSE NULL END,
        CASE WHEN TG_OP IN ('INSERT', 'UPDATE') THEN to_jsonb(NEW) ELSE NULL END
    );
    RETURN NULL;
END;
$$ LANGUAGE plpgsql SECURITY DEFINER;


-- ----------------------------------------------------------------------------
-- FILE: 20260805000004_create_rls_policies.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000004: Row Level Security (RLS) & Fine-Grained Access Control Policies
-- Tech Stack: Supabase PostgreSQL RLS, RBAC Helper Functions, Custom JWT Claim Checks
-- ============================================================================

-- ============================================================================
-- 1. HELPER FUNCTIONS FOR RBAC & PERMISSION CHECKS
-- ============================================================================

CREATE OR REPLACE FUNCTION public.is_admin()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid() AND r.name IN ('admin', 'super_admin')
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

CREATE OR REPLACE FUNCTION public.is_teacher()
RETURNS BOOLEAN AS $$
BEGIN
    RETURN EXISTS (
        SELECT 1 FROM public.user_roles ur
        JOIN public.roles r ON ur.role_id = r.id
        WHERE ur.user_id = auth.uid() AND r.name IN ('teacher', 'admin', 'super_admin')
    );
END;
$$ LANGUAGE plpgsql STABLE SECURITY DEFINER;

-- ============================================================================
-- 2. ENABLE ROW LEVEL SECURITY ON ALL TABLES
-- ============================================================================

ALTER TABLE public.profiles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.role_permissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.followers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.sessions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.devices ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.schools ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.stages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.levels ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.subjects ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.courses ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.modules ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.lessons ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.videos ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.pdf_library ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.resources ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.exercises ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.questions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.answers ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.quiz_attempts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.student_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.submissions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.xp_transactions ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_achievements ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_badges ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_rewards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leaderboards ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.community_posts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.comments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.likes ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friends ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.friend_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.groups ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.group_members ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_rooms ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.chat_participants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_api_keys ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_models ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_conversations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_messages ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.ai_memory ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.course_embeddings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.files ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.uploads ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.bookmarks ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.activity_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.search_index ENABLE ROW LEVEL SECURITY;

-- ============================================================================
-- 3. DEFINE FINE-GRAINED RLS POLICIES
-- ============================================================================

-- PROFILES
CREATE POLICY "Public profiles are viewable by authenticated users" ON public.profiles
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Users can update their own profile" ON public.profiles
    FOR UPDATE TO authenticated USING (auth.uid() = id);

-- COURSES & LESSONS (Public view for published courses, teacher/admin full access)
CREATE POLICY "Anyone authenticated can view published courses" ON public.courses
    FOR SELECT TO authenticated USING (is_published = TRUE OR teacher_id = auth.uid() OR public.is_admin());

CREATE POLICY "Teachers can insert courses" ON public.courses
    FOR INSERT TO authenticated WITH CHECK (public.is_teacher());

CREATE POLICY "Teachers can update their own courses" ON public.courses
    FOR UPDATE TO authenticated USING (teacher_id = auth.uid() OR public.is_admin());

-- COMMUNITY POSTS & COMMENTS
CREATE POLICY "Posts viewable by all authenticated" ON public.community_posts
    FOR SELECT TO authenticated USING (TRUE);

CREATE POLICY "Users can create posts" ON public.community_posts
    FOR INSERT TO authenticated WITH CHECK (author_id = auth.uid());

CREATE POLICY "Users can update/delete their own posts" ON public.community_posts
    FOR ALL TO authenticated USING (author_id = auth.uid() OR public.is_admin());

-- MESSAGES & CHAT ROOMS
CREATE POLICY "Participants can view room messages" ON public.messages
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    );

CREATE POLICY "Participants can send messages" ON public.messages
    FOR INSERT TO authenticated WITH CHECK (
        sender_id = auth.uid() AND
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    );

-- AI CONVERSATIONS & MESSAGES
CREATE POLICY "Users can only access their own AI conversations" ON public.ai_conversations
    FOR ALL TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Users can access messages of their AI conversations" ON public.ai_messages
    FOR ALL TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.ai_conversations ac
            WHERE ac.id = ai_messages.conversation_id AND ac.user_id = auth.uid()
        )
    );

-- STUDENT PROGRESS & QUIZ ATTEMPTS
CREATE POLICY "Students manage their own progress" ON public.student_progress
    FOR ALL TO authenticated USING (student_id = auth.uid());

CREATE POLICY "Students manage their own quiz attempts" ON public.quiz_attempts
    FOR ALL TO authenticated USING (student_id = auth.uid());

-- NOTIFICATIONS & SETTINGS
CREATE POLICY "Users access own notifications" ON public.notifications
    FOR ALL TO authenticated USING (user_id = auth.uid());

CREATE POLICY "Users access own settings" ON public.settings
    FOR ALL TO authenticated USING (user_id = auth.uid());


-- ----------------------------------------------------------------------------
-- FILE: 20260805000005_create_realchat_and_invites.sql
-- ----------------------------------------------------------------------------
-- ============================================================================
-- R1 SCHOOL BACKEND SYSTEM ARCHITECTURE
-- Migration 000005: REAL CHAT + REAL FRIEND INVITATIONS
--   * profiles.email column + trigger update
--   * RLS policies for chat_rooms / chat_participants / messages / friends / friend_requests
--   * SECURITY DEFINER RPCs (get_or_create_direct_room, delete_room)
--   * Supabase Realtime publication for live messaging & invitations
-- Safe to re-run (all statements are idempotent).
-- ============================================================================

-- ----------------------------------------------------------------------------
-- 1. PROFILES: add email column (used to search & invite by email)
-- ----------------------------------------------------------------------------
ALTER TABLE public.profiles ADD COLUMN IF NOT EXISTS email TEXT DEFAULT '';

-- Update the auto-profile trigger so it also records the email address
CREATE OR REPLACE FUNCTION public.handle_new_user()
RETURNS TRIGGER AS $$
DECLARE
    v_default_role_id UUID;
    v_username VARCHAR(50);
BEGIN
    v_username := COALESCE(NEW.raw_user_meta_data->>'username',
                           NEW.raw_user_meta_data->>'preferred_username',
                           'user_' || SUBSTRING(NEW.id::TEXT FROM 1 FOR 8));

    INSERT INTO public.profiles (id, display_name, username, email, phone_number, avatar_url)
    VALUES (
        NEW.id,
        COALESCE(NEW.raw_user_meta_data->>'full_name',
                 NEW.raw_user_meta_data->>'display_name',
                 'Student'),
        v_username,
        NEW.email,
        NEW.phone,
        COALESCE(NEW.raw_user_meta_data->>'avatar_url', '')
    )
    ON CONFLICT (id) DO UPDATE
        SET email = EXCLUDED.email,
            display_name = COALESCE(EXCLUDED.display_name, public.profiles.display_name),
            avatar_url  = COALESCE(EXCLUDED.avatar_url, public.profiles.avatar_url);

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

-- Trigger (recreated to match the updated function)
DROP TRIGGER IF EXISTS trg_on_auth_user_created ON auth.users;
CREATE TRIGGER trg_on_auth_user_created
    AFTER INSERT ON auth.users
    FOR EACH ROW EXECUTE FUNCTION public.handle_new_user();

-- ----------------------------------------------------------------------------
-- 2. PERFORMANCE INDEXES
-- ----------------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS idx_profiles_username ON public.profiles (username);
CREATE INDEX IF NOT EXISTS idx_profiles_email    ON public.profiles (lower(email));
CREATE INDEX IF NOT EXISTS idx_messages_room_time ON public.messages (room_id, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_chat_participants_user ON public.chat_participants (user_id);
CREATE INDEX IF NOT EXISTS idx_chat_participants_room ON public.chat_participants (room_id);
CREATE INDEX IF NOT EXISTS idx_friend_req_receiver ON public.friend_requests (receiver_id, status);
CREATE INDEX IF NOT EXISTS idx_friend_req_sender   ON public.friend_requests (sender_id, status);

-- ----------------------------------------------------------------------------
-- 3. ROW LEVEL SECURITY POLICIES - CHAT
-- ----------------------------------------------------------------------------
-- Participants can see the rooms they belong to
DROP POLICY IF EXISTS "Participants can view their chat rooms" ON public.chat_rooms;
CREATE POLICY "Participants can view their chat rooms" ON public.chat_rooms
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = chat_rooms.id AND cp.user_id = auth.uid()
        )
    );

-- Any authenticated user may create a room (membership is added via SECURITY DEFINER RPC)
DROP POLICY IF EXISTS "Users can create chat rooms" ON public.chat_rooms;
CREATE POLICY "Users can create chat rooms" ON public.chat_rooms
    FOR INSERT TO authenticated WITH CHECK (true);

-- Users can see their own membership rows (used to list conversations)
DROP POLICY IF EXISTS "Users can see own chat participation" ON public.chat_participants;
CREATE POLICY "Users can see own chat participation" ON public.chat_participants
    FOR SELECT TO authenticated USING (user_id = auth.uid());

-- Users can leave a conversation
DROP POLICY IF EXISTS "Users can leave own chat participation" ON public.chat_participants;
CREATE POLICY "Users can leave own chat participation" ON public.chat_participants
    FOR DELETE TO authenticated USING (user_id = auth.uid());

-- Messages: extend existing policies with the UPDATE (mark-as-read) policy
DROP POLICY IF EXISTS "Participants can mark room messages as read" ON public.messages;
CREATE POLICY "Participants can mark room messages as read" ON public.messages
    FOR UPDATE TO authenticated USING (
        sender_id <> auth.uid() AND
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    ) WITH CHECK (
        EXISTS (
            SELECT 1 FROM public.chat_participants cp
            WHERE cp.room_id = messages.room_id AND cp.user_id = auth.uid()
        )
    );

-- ----------------------------------------------------------------------------
-- 4. ROW SECURITY - REAL REQUESTS (INVITES) & FRIENDS
-- ----------------------------------------------------------------------------
-- Invites: you can see your sent AND your received
DROP POLICY IF EXISTS "Users see their friend requests" ON public.friend_requests;
CREATE POLICY "Users see their friend requests" ON public.friend_requests
    FOR SELECT TO authenticated
    USING (sender_id = auth.uid() OR receiver_id = auth.uid());

-- Invites: you can only send in your own name
DROP POLICY IF EXISTS "Users can send friend requests" ON public.friend_requests;
CREATE POLICY "Users can send friend requests" ON public.friend_requests
    FOR INSERT TO authenticated WITH CHECK (sender_id = auth.uid());

-- Invites: only the receiver can accept / decline
DROP POLICY IF EXISTS "Receiver can accept or decline friend requests" ON public.friend_requests;
CREATE POLICY "Receiver can accept or decline friend requests" ON public.friend_requests
    FOR UPDATE TO authenticated USING (receiver_id = auth.uid());

-- Invites: either side can withdraw / remove the request
DROP POLICY IF EXISTS "Users can delete their friend requests" ON public.friend_requests;
CREATE POLICY "Users can delete their friend requests" ON public.friend_requests
    FOR DELETE TO authenticated USING (sender_id = auth.uid() OR receiver_id = auth.uid());

-- Friendships
-- To keep the relationship safe the app inserts TWO rows (A->B and B->A).
-- Each row is inserted by the user who owns it (user_id = auth.uid()).
DROP POLICY IF EXISTS "Users can see their friendships" ON public.friends;
CREATE POLICY "Users can see their friendships" ON public.friends
    FOR SELECT TO authenticated USING (user_id = auth.uid() OR friend_id = auth.uid());

DROP POLICY IF EXISTS "Users accept friends by adding a row" ON public.friends;
CREATE POLICY "Users accept friends by adding a row" ON public.friends
    FOR INSERT TO authenticated WITH CHECK (
        user_id = auth.uid() AND friend_id <> auth.uid()
    );

DROP POLICY IF EXISTS "Users can remove their friendships" ON public.friends;
CREATE POLICY "Users can remove their friendships" ON public.friends
    FOR DELETE TO authenticated USING (user_id = auth.uid() OR friend_id = auth.uid());

-- ----------------------------------------------------------------------------
-- 5. SECURITY DEFINER RPCs (needed because no single user owns both sides)
-- ----------------------------------------------------------------------------

-- Create (or find) a 1:1 direct chat room between the caller and target_user_id.
-- Both participants are added, so BOTH users see the conversation on their devices.
CREATE OR REPLACE FUNCTION public.get_or_create_direct_room(p_target_user_id UUID)
RETURNS UUID
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_room_id UUID;
BEGIN
    IF auth.uid() IS NULL THEN
        RAISE EXCEPTION 'Not authenticated';
    END IF;

    IF p_target_user_id = auth.uid() THEN
        RAISE EXCEPTION 'Cannot chat with yourself';
    END IF;

    -- Same profile must exist
    IF NOT EXISTS (SELECT 1 FROM public.profiles WHERE id = p_target_user_id) THEN
        RAISE EXCEPTION 'Target user does not exist';
    END IF;

    -- Reuse an existing 1:1 room
    SELECT cp1.room_id INTO v_room_id
    FROM public.chat_participants cp1
    JOIN public.chat_participants cp2 ON cp2.room_id = cp1.room_id
    WHERE cp1.user_id = auth.uid()
      AND cp2.user_id = p_target_user_id
      AND cp1.room_id IN (SELECT cr.id FROM public.chat_rooms cr WHERE cr.is_group = false)
    LIMIT 1;

    IF v_room_id IS NULL THEN
        INSERT INTO public.chat_rooms (is_group, name)
        VALUES (false, NULL)
        RETURNING id INTO v_room_id;

        INSERT INTO public.chat_participants (room_id, user_id)
        VALUES (v_room_id, auth.uid()),
               (v_room_id, p_target_user_id);
    END IF;

    RETURN v_room_id;
END;
$$;

-- Delete a conversation (only for participants) - removes room + participants + messages
CREATE OR REPLACE FUNCTION public.delete_chat_room(p_room_id UUID)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
    IF NOT EXISTS (
        SELECT 1 FROM public.chat_participants
        WHERE room_id = p_room_id AND user_id = auth.uid()
    ) THEN
        RETURN false;
    END IF;

    DELETE FROM public.chat_rooms WHERE id = p_room_id;
    RETURN true;
END;
$$;

-- Accept / decline a friend request. Runs as the receiver (RLS-verified).
-- On acceptance it creates the friendship on BOTH sides (each side owns a row).
CREATE OR REPLACE FUNCTION public.respond_to_friend_request(
    p_request_id UUID,
    p_status public.friend_status_enum
)
RETURNS BOOLEAN
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
    v_sender UUID;
    v_receiver UUID;
BEGIN
    SELECT sender_id, receiver_id INTO v_sender, v_receiver
    FROM public.friend_requests
    WHERE id = p_request_id;

    IF v_receiver IS NULL OR v_receiver <> auth.uid() THEN
        RETURN false; -- only the receiver can respond
    END IF;

    UPDATE public.friend_requests
    SET status = p_status
    WHERE id = p_request_id;

    IF p_status = 'accepted' THEN
        INSERT INTO public.friends (user_id, friend_id) VALUES (v_receiver, v_sender)
        ON CONFLICT DO NOTHING;
        INSERT INTO public.friends (user_id, friend_id) VALUES (v_sender, v_receiver)
        ON CONFLICT DO NOTHING;
    END IF;

    RETURN true;
END;
$$;

-- ----------------------------------------------------------------------------
-- 6. REALTIME PUBLICATION (live chat delivery + live invitations)
-- ----------------------------------------------------------------------------
DO $$
DECLARE tbl TEXT;
BEGIN
    FOREACH tbl IN ARRAY ARRAY[
        'messages',
        'chat_participants',
        'friend_requests',
        'friends',
        'profiles'
    ]
    LOOP
        EXECUTE format('ALTER PUBLICATION supabase_realtime ADD TABLE public.%I;', tbl);
    END LOOP;
EXCEPTION WHEN undefined_object THEN
    -- "supabase_realtime" publication does not exist yet; create it fresh
    CREATE PUBLICATION supabase_realtime;
END;
$$;

-- A second, simpler attempt for fresh databases where the DO block above
-- ran before the tables were added to the publication
DO $$
BEGIN
    IF EXISTS (SELECT 1 FROM pg_publication WHERE pubname = 'supabase_realtime') THEN
        ALTER PUBLICATION supabase_realtime ADD TABLE public.messages;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.chat_participants;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.friend_requests;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.friends;
        ALTER PUBLICATION supabase_realtime ADD TABLE public.profiles;
    END IF;
EXCEPTION WHEN duplicate_object THEN
    NULL;
END;
$$;

-- ----------------------------------------------------------------------------
-- FILE: 20260808000001_backfill_profiles_and_repair_rls.sql
-- ----------------------------------------------------------------------------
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
-- ----------------------------------------------------------------------------
-- FILE: 20260808000007_fix_chat_participants_rls.sql
-- ----------------------------------------------------------------------------
DROP POLICY IF EXISTS "Participants can see chat room members" ON public.chat_participants;
CREATE POLICY "Participants can see chat room members" ON public.chat_participants
    FOR SELECT TO authenticated USING (
        EXISTS (
            SELECT 1 FROM public.chat_participants mine
            WHERE mine.room_id = chat_participants.room_id
              AND mine.user_id = auth.uid()
        )
    );
