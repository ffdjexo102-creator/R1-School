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

  const updatePromise =
    settings && hasMetadata
      ? client
          .from('ai_conversations')
          .update({
            model_name: settings.modelName,
            persona: settings.persona,
            power_mode: settings.powerMode,
          })
          .eq('id', conversationId)
      : null;

  const insertPromise = client.from('ai_messages').insert({
    conversation_id: conversationId,
    role: input.role,
    content: input.content,
    tokens_used: input.tokensUsed ?? 0,
    ...(hasMetadata ? { metadata: input.metadata ?? {} } : {}),
  });

  if (updatePromise) {
    const [updateRes, insertRes] = await Promise.all([updatePromise, insertPromise]);
    if (updateRes.error) throw new Error(updateRes.error.message);
    if (insertRes.error) throw new Error(insertRes.error.message);
    return;
  }

  const { error } = await insertPromise;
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

export interface ConversationSearchHit {
  conversation: TutorConversation;
  /** Match found in the conversation title (snippet is null then). */
  titleMatch: boolean;
  /** Highlighted excerpt from a matching message, if the match was in content. */
  snippet: string | null;
}

/** Escape LIKE wildcards so user input is matched literally. */
function escapeLike(value: string): string {
  return value.replace(/[\\%_]/g, (ch) => `\\${ch}`);
}

/** Extract ~80 chars of content around the first case-insensitive match. */
function buildSnippet(content: string, query: string): string {
  const haystack = content.toLowerCase();
  const needle = query.toLowerCase();
  const idx = haystack.indexOf(needle);
  if (idx < 0) return content.slice(0, 80).replace(/\s+/g, ' ').trim();
  const start = Math.max(0, idx - 40);
  const end = Math.min(content.length, idx + needle.length + 40);
  const raw = content.slice(start, end).replace(/\s+/g, ' ').trim();
  return `${start > 0 ? '…' : ''}${raw}${end < content.length ? '…' : ''}`;
}

/**
 * Search the user's full conversation history by title and message content.
 * Runs two ILIKE queries (titles + message bodies), merges and dedupes them,
 * then fetches any conversation rows the message matches referenced.
 */
export async function searchAiConversations(
  query: string,
  knownConversations: TutorConversation[] = []
): Promise<ConversationSearchHit[]> {
  const q = query.trim();
  if (!q) return [];
  const columns: string = (await hasMetadataColumns())
    ? CONVERSATION_COLUMNS
    : CONVERSATION_COLUMNS_BASE;
  const pattern = `%${escapeLike(q)}%`;
  const client = createClient();

  const [titleRes, messageRes] = await Promise.all([
    client
      .from('ai_conversations')
      .select(`${columns}`)
      .ilike('title', pattern)
      .order('updated_at', { ascending: false })
      .limit(50),
    client
      .from('ai_messages')
      .select('conversation_id, content')
      .ilike('content', pattern)
      .order('created_at', { ascending: false })
      .limit(100),
  ]);

  if (titleRes.error) throw new Error(titleRes.error.message);
  if (messageRes.error) throw new Error(messageRes.error.message);

  const titleRows = (titleRes.data as unknown as TutorConversation[]) ?? [];
  const messageRows =
    (messageRes.data as { conversation_id: string; content: string }[]) ?? [];

  const byId = new Map<string, TutorConversation>();
  for (const conv of knownConversations) byId.set(conv.id, conv);
  for (const conv of titleRows) byId.set(conv.id, conv);

  // Hydrate conversations only referenced by message matches.
  const messageIds = [...new Set(messageRows.map((m) => m.conversation_id))];
  const missingIds = messageIds.filter((id) => !byId.has(id));
  if (missingIds.length > 0) {
    const extraRes = await client
      .from('ai_conversations')
      .select(columns)
      .in('id', missingIds)
      .order('updated_at', { ascending: false });
    if (extraRes.error) throw new Error(extraRes.error.message);
    for (const conv of (extraRes.data as unknown as TutorConversation[]) ?? []) {
      byId.set(conv.id, conv);
    }
  }

  // First matching message per conversation (rows are newest-first).
  const contentMatch = new Map<string, string>();
  for (const row of messageRows) {
    if (!contentMatch.has(row.conversation_id)) {
      contentMatch.set(row.conversation_id, row.content);
    }
  }

  const titleIds = new Set(titleRows.map((c) => c.id));
  const hits: ConversationSearchHit[] = [];
  const seen = new Set<string>();

  for (const conv of titleRows) {
    hits.push({ conversation: conv, titleMatch: true, snippet: null });
    seen.add(conv.id);
  }
  for (const [convId, content] of contentMatch) {
    if (seen.has(convId)) continue;
    const conv = byId.get(convId);
    if (!conv) continue;
    hits.push({
      conversation: conv,
      titleMatch: titleIds.has(convId),
      snippet: buildSnippet(content, q),
    });
    seen.add(convId);
  }

  hits.sort(
    (a, b) =>
      new Date(b.conversation.updated_at).getTime() -
      new Date(a.conversation.updated_at).getTime()
  );
  return hits;
}


