-- ============================================================================
-- R1 SCHOOL — Migration 20260811000002: AI Tutor conversation metadata
-- Extends the existing ai_conversations / ai_messages tables so the AI Tutor
-- app can persist: model, persona, power mode, free-form metadata, and
-- per-message metadata (e.g. image attachments). Purely additive — the base
-- tables, RLS policies (20260805000004) and updated_at trigger
-- (20260805000003) already exist and are reused as-is.
-- ============================================================================

-- Conversation-level settings, restored when a chat is reopened
ALTER TABLE public.ai_conversations
    ADD COLUMN IF NOT EXISTS model_name VARCHAR(150),
    ADD COLUMN IF NOT EXISTS persona VARCHAR(50) NOT NULL DEFAULT 'tutor',
    ADD COLUMN IF NOT EXISTS power_mode VARCHAR(20) NOT NULL DEFAULT 'max',
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;

-- Message-level extras (image data URLs, model used, etc.)
ALTER TABLE public.ai_messages
    ADD COLUMN IF NOT EXISTS metadata JSONB NOT NULL DEFAULT '{}'::jsonb;
