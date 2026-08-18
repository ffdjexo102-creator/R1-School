import { createClient } from '@/lib/supabase/client';

/**
 * Data layer for persistent AI Tutor conversations.
 *
 * Backed by the existing public.ai_conversations / public.ai_messages tables
 * (created in migration 000001, RLS in 000004, metadata columns in
 * 20260811000002). All queries run through the client-side Supabase session,
 * so RLS keeps every row scoped to auth.uid().
 */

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

/**
 * Runtime capability check: the optional migration
 * (20260811000002_ai_tutor_conversation_metadata) adds model_name / persona /
 * power_mode / metadata columns to ai_conversations and metadata to
 * ai_messages. Some deployments predate it, so every query feature-detects
 * once and falls back to the base schema. Conversations then keep working
 * with the small trade-off that per-message image attachments are not
 * persisted until the migration is applied.
 *
 * The check itself runs on the server (/api/ai-tutor/capabilities): probing
 * the optional columns directly from the browser would make PostgREST answer
 * HTTP 400 (missing column) on unmigrated databases, which showed up as a
 * failed request in DevTools on every page load. The server probes both
 * tables, caches briefly, and the client just reads the boolean.
 */
let metadataCapabilityPromise: Promise<boolean> | null = null;

async function hasMetadataColumns(): Promise<boolean> {
  metadataCapabilityPromise ??= (async () => {
    try {
      const res = await fetch('/api/ai-tutor/capabilities', { cache: 'no-store' });
      if (!res.ok) return false;
      const body = (await res.json()) as { metadataSupported?: boolean };
      return body.metadataSupported === true;
    } catch {
      return false;
    }
  })();
  return metadataCapabilityPromise;
}

export async function listAiConversations(limit = 100): Promise<TutorConversation[]> {
  const columns: string = (await hasMetadataColumns()) ? CONVERSATION_COLUMNS : CONVERSATION_COLUMNS_BASE;
  const { data, error } = await createClient()
    .from('ai_conversations')
    .select(columns)
    .order('updated_at', { ascending: false })
    .limit(limit);

  if (error) throw new Error(error.message);
  return (data as unknown as TutorConversation[]) ?? [];
}

export async function getAiConversation(id: string): Promise<TutorConversation | null> {
  const columns: string = (await hasMetadataColumns()) ? CONVERSATION_COLUMNS : CONVERSATION_COLUMNS_BASE;
  const { data, error } = await createClient()
    .from('ai_conversations')
    .select(columns)
    .eq('id', id)
    .maybeSingle();

  if (error) throw new Error(error.message);
  return (data as unknown as TutorConversation) ?? null;
}

export async function getAiMessages(conversationId: string): Promise<TutorMessageRow[]> {
  const columns: string = (await hasMetadataColumns()) ? MESSAGE_COLUMNS : MESSAGE_COLUMNS_BASE;
  const { data, error } = await createClient()
    .from('ai_messages')
    .select(columns)
    .eq('conversation_id', conversationId)
    .order('created_at', { ascending: true });

  if (error) throw new Error(error.message);
  return (data as unknown as TutorMessageRow[]) ?? [];
}

export interface CreateConversationInput {
  userId: string;
  title: string;
  modelName: string;
  persona: string;
  powerMode: string;
}

export async function createAiConversation(
  input: CreateConversationInput
): Promise<TutorConversation> {
  const hasMetadata = await hasMetadataColumns();
  const columns: string = hasMetadata ? CONVERSATION_COLUMNS : CONVERSATION_COLUMNS_BASE;
  const { data, error } = await createClient()
    .from('ai_conversations')
    .insert(
      hasMetadata
        ? {
            user_id: input.userId,
            title: input.title,
            model_name: input.modelName,
            persona: input.persona,
            power_mode: input.powerMode,
          }
        : {
            user_id: input.userId,
            title: input.title,
          }
    )
    .select(columns)
    .single();

  if (error) throw new Error(error.message);
  return data as unknown as TutorConversation;
}

export interface SaveMessageInput {
  role: 'user' | 'assistant' | 'system';
  content: string;
  tokensUsed?: number;
  metadata?: Record<string, unknown>;
}

/**
 * Persist a message and refresh the conversation's presentation settings.
 * The single UPDATE doubles as the "touch" that reorders the history list:
 * it rewrites model/persona/power (restored on reopen) and the
 * trg_ai_conversations_updated_at trigger bumps updated_at automatically.
 */
export async function saveAiMessage(
  conversationId: string,
  input: SaveMessageInput,
  settings?: { modelName: string; persona: string; powerMode: string }
): Promise<void> {
  const client = createClient();
  const hasMetadata = await hasMetadataColumns();

  if (settings && hasMetadata) {
    const { error: updateError } = await client
      .from('ai_conversations')
      .update({
        model_name: settings.modelName,
        persona: settings.persona,
        power_mode: settings.powerMode,
      })
      .eq('id', conversationId);
    if (updateError) throw new Error(updateError.message);
  }

  const { error } = await client.from('ai_messages').insert({
    conversation_id: conversationId,
    role: input.role,
    content: input.content,
    tokens_used: input.tokensUsed ?? 0,
    ...(hasMetadata ? { metadata: input.metadata ?? {} } : {}),
  });

  if (error) throw new Error(error.message);
}

export async function renameAiConversation(id: string, title: string): Promise<void> {
  const { error } = await createClient()
    .from('ai_conversations')
    .update({ title })
    .eq('id', id);

  if (error) throw new Error(error.message);
}

export async function deleteAiConversation(id: string): Promise<void> {
  const { error } = await createClient().from('ai_conversations').delete().eq('id', id);

  if (error) throw new Error(error.message);
}


