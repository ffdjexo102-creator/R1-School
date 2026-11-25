/**
 * Shared AI Tutor session persistence — reads and writes `public.ai_conversations`
 * and `public.ai_messages` under RLS (`auth.uid()`), using the exact same tables
 * and columns as Web (`src/lib/supabase/ai-tutor.ts`).
 */

import { getSupabaseClient } from '@/lib/supabase/client';

export interface TutorConversation {
  id: string;
  title: string;
  model_name: string | null;
  persona: string | null;
  power_mode: string | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
  updated_at: string;
}

export interface TutorMessageRow {
  id: string;
  conversation_id: string;
  role: 'user' | 'assistant' | 'system';
  content: string;
  tokens_used: number | null;
  metadata: Record<string, unknown> | null;
  created_at: string;
}

const CONVERSATION_COLUMNS =
  'id, title, model_name, persona, power_mode, metadata, created_at, updated_at';
const CONVERSATION_COLUMNS_BASE = 'id, title, created_at, updated_at';
const MESSAGE_COLUMNS = 'id, conversation_id, role, content, tokens_used, metadata, created_at';
const MESSAGE_COLUMNS_BASE = 'id, conversation_id, role, content, tokens_used, created_at';

let metadataSupported = true;

/** Test helper to reset cached schema detection between specs. */
export function resetTutorMetadataSupportForTest(value = true): void {
  metadataSupported = value;
}

function isMissingColumnError(error: { code?: string; message?: string } | null | undefined): boolean {
  if (!error) return false;
  return error.code === '42703' || /\bcolumn\b/i.test(error.message ?? '');
}

function normalizeConversation(row: Partial<TutorConversation>): TutorConversation {
  return {
    id: String(row.id ?? ''),
    title: row.title ?? 'New AI Chat',
    model_name: row.model_name ?? null,
    persona: row.persona ?? null,
    power_mode: row.power_mode ?? null,
    metadata: row.metadata ?? null,
    created_at: String(row.created_at ?? ''),
    updated_at: String(row.updated_at ?? row.created_at ?? ''),
  };
}

function normalizeMessage(row: Partial<TutorMessageRow>): TutorMessageRow {
  return {
    id: String(row.id ?? ''),
    conversation_id: String(row.conversation_id ?? ''),
    role: row.role === 'assistant' || row.role === 'system' ? row.role : 'user',
    content: String(row.content ?? ''),
    tokens_used: row.tokens_used ?? null,
    metadata: row.metadata ?? null,
    created_at: String(row.created_at ?? ''),
  };
}

/** Build a clean single-line session title from the user's opening prompt. */
export function deriveSessionTitle(prompt: string, fallback: string): string {
  const clean = prompt.replace(/\s+/g, ' ').trim();
  if (!clean) return fallback;
  if (clean.length <= 60) return clean;
  return `${clean.slice(0, 57).trimEnd()}\u2026`;
}

async function queryWithFallback<T>(
  withMetadata: () => Promise<{ data: T | null; error: { code?: string; message: string } | null }>,
  withBase: () => Promise<{ data: T | null; error: { code?: string; message: string } | null }>,
): Promise<T | null> {
  if (metadataSupported) {
    const res = await withMetadata();
    if (!res.error) return res.data;
    if (!isMissingColumnError(res.error)) throw new Error(res.error.message);
    metadataSupported = false;
  }
  const fallbackRes = await withBase();
  if (fallbackRes.error) throw new Error(fallbackRes.error.message);
  return fallbackRes.data;
}

export async function listAiConversations(limit = 60): Promise<TutorConversation[]> {
  const supabase = getSupabaseClient();
  const data = await queryWithFallback<Partial<TutorConversation>[]>(
    async () =>
      await supabase
        .from('ai_conversations')
        .select(CONVERSATION_COLUMNS)
        .order('updated_at', { ascending: false })
        .limit(limit),
    async () =>
      await supabase
        .from('ai_conversations')
        .select(CONVERSATION_COLUMNS_BASE)
        .order('updated_at', { ascending: false })
        .limit(limit),
  );
  return (data ?? []).map(normalizeConversation);
}

export async function getAiMessages(conversationId: string): Promise<TutorMessageRow[]> {
  const supabase = getSupabaseClient();
  const data = await queryWithFallback<Partial<TutorMessageRow>[]>(
    async () =>
      await supabase
        .from('ai_messages')
        .select(MESSAGE_COLUMNS)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true }),
    async () =>
      await supabase
        .from('ai_messages')
        .select(MESSAGE_COLUMNS_BASE)
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true }),
  );
  return (data ?? []).map(normalizeMessage);
}

export interface CreateConversationInput {
  userId: string;
  title: string;
  persona: string;
  modelName?: string | null;
  powerMode?: string;
}

export async function createAiConversation(
  input: CreateConversationInput,
): Promise<TutorConversation> {
  const supabase = getSupabaseClient();
  const data = await queryWithFallback<Partial<TutorConversation>>(
    async () =>
      await supabase
        .from('ai_conversations')
        .insert({
          user_id: input.userId,
          title: input.title,
          persona: input.persona,
          ...(input.modelName ? { model_name: input.modelName } : {}),
          power_mode: input.powerMode ?? 'max',
        })
        .select(CONVERSATION_COLUMNS)
        .single(),
    async () =>
      await supabase
        .from('ai_conversations')
        .insert({
          user_id: input.userId,
          title: input.title,
        })
        .select(CONVERSATION_COLUMNS_BASE)
        .single(),
  );
  if (!data) throw new Error('Could not create AI conversation');
  return normalizeConversation(data);
}

export interface SaveMessageInput {
  role: 'user' | 'assistant' | 'system';
  content: string;
  tokensUsed?: number;
  metadata?: Record<string, unknown>;
}

export async function saveAiMessage(
  conversationId: string,
  input: SaveMessageInput,
  settings?: { persona: string; modelName?: string | null; powerMode?: string },
): Promise<void> {
  const supabase = getSupabaseClient();

  if (metadataSupported) {
    const updatePromise = settings
      ? supabase
          .from('ai_conversations')
          .update({
            persona: settings.persona,
            ...(settings.modelName ? { model_name: settings.modelName } : {}),
            power_mode: settings.powerMode ?? 'max',
          })
          .eq('id', conversationId)
      : null;

    const insertRes = await supabase.from('ai_messages').insert({
      conversation_id: conversationId,
      role: input.role,
      content: input.content,
      tokens_used: input.tokensUsed ?? 0,
      metadata: input.metadata ?? {},
    });

    if (!insertRes.error) {
      if (updatePromise) {
        const updateRes = await updatePromise;
        if (updateRes.error && isMissingColumnError(updateRes.error)) {
          metadataSupported = false;
        }
      }
      return;
    }

    if (!isMissingColumnError(insertRes.error)) {
      throw new Error(insertRes.error.message);
    }
    metadataSupported = false;
  }

  const baseInsert = await supabase.from('ai_messages').insert({
    conversation_id: conversationId,
    role: input.role,
    content: input.content,
    tokens_used: input.tokensUsed ?? 0,
  });
  if (baseInsert.error) throw new Error(baseInsert.error.message);
}

export async function renameAiConversation(id: string, title: string): Promise<void> {
  const clean = title.trim();
  if (!clean) return;
  const { error } = await getSupabaseClient()
    .from('ai_conversations')
    .update({ title: clean })
    .eq('id', id);
  if (error) throw new Error(error.message);
}

export async function deleteAiConversation(id: string): Promise<void> {
  const { error } = await getSupabaseClient().from('ai_conversations').delete().eq('id', id);
  if (error) throw new Error(error.message);
}
