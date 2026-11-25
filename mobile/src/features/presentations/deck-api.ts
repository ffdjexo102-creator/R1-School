/**
 * Presentation Studio API.
 *
 * Wraps the *existing* web routes — no parallel backend:
 *   GET    /api/presentations
 *   POST   /api/presentations
 *   GET    /api/presentations/[id]
 *   PATCH  /api/presentations/[id]
 *   DELETE /api/presentations/[id]
 *   POST   /api/presentations/agent
 *   GET    /api/presentations/[id]/versions
 *   POST   /api/presentations/[id]/versions
 *   POST   /api/presentations/[id]/versions/restore
 *   GET    /api/presentations/[id]/export
 *
 * Types below are a structural mirror of `src/lib/presentations/schema.ts` in
 * the web app. They are intentionally partial: the phone only needs the fields
 * it renders or mutates, and anything unknown is preserved untouched (the whole
 * document round-trips on PATCH, never a re-built subset).
 */

import { LONG_TIMEOUT_MS, r1Fetch } from '../shared/r1fetch';
import { documentForDuplicate } from './draft';

// ─── Document model ───────────────────────────────────────────────────────────

export interface SlideSource {
  html?: string;
  css?: string;
  js?: string;
  sourceVersion?: number;
}

export interface SlideBackgroundObject {
  fill?: string;
  imageUrl?: string;
}

/**
 * The web schema stores `{ fill, imageUrl }` objects while older/local drafts
 * may carry a plain CSS string. Supporting both prevents type-level drift.
 */
export type SlideBackground = string | SlideBackgroundObject;

export interface DeckTheme {
  name?: string;
  variant?: string;
  tokens?: Record<string, string>;
  fontPair?: { display?: string; body?: string };
}

export interface Slide {
  id: string;
  name?: string;
  background?: SlideBackground;
  elements?: unknown[];
  source?: SlideSource;
  notes?: string;
  hidden?: boolean;
  [key: string]: unknown;
}

export interface DeckDocument {
  schemaVersion: number;
  id: string;
  title: string;
  ownerId: string;
  theme?: DeckTheme;
  slides: Slide[];
  [key: string]: unknown;
}

export interface DeckSummary {
  id: string;
  title: string;
  version: number;
  updated_at: string;
  created_at: string;
}

export interface DeckDetail {
  id: string;
  title: string;
  theme: string;
  version: number;
  updated_at: string;
  document: DeckDocument;
}

/**
 * What `PATCH /api/presentations/[id]` answers with: the row, **without** the
 * document (`id,title,version,updated_at` only). Declared separately because
 * reading `document` off a save response silently yields `undefined` — typing
 * it here turns that into a compile error instead of a crash after the first
 * save.
 */
export interface DeckSaveReceipt {
  id: string;
  title: string;
  version: number;
  updated_at: string;
}

export interface DeckVersion {
  id: string;
  version: number;
  label: string | null;
  created_at: string;
}

// ─── Deck CRUD ────────────────────────────────────────────────────────────────

export async function listDecks(signal?: AbortSignal): Promise<DeckSummary[]> {
  const payload = await r1Fetch<{ presentations?: DeckSummary[] }>('/api/presentations', { signal });
  return payload?.presentations ?? [];
}

export async function createDeck(title: string, signal?: AbortSignal): Promise<DeckSummary> {
  const payload = await r1Fetch<{ presentation?: DeckSummary }>('/api/presentations', {
    method: 'POST',
    body: { title },
    signal,
  });
  if (!payload?.presentation) throw new Error('create-deck: malformed response');
  return payload.presentation;
}

export async function fetchDeck(id: string, signal?: AbortSignal): Promise<DeckDetail> {
  const payload = await r1Fetch<{ presentation?: DeckDetail }>(`/api/presentations/${id}`, { signal });
  if (!payload?.presentation) throw new Error('fetch-deck: malformed response');
  return payload.presentation;
}

export async function saveDeck(
  id: string,
  changes: { document?: DeckDocument; title?: string },
  signal?: AbortSignal,
): Promise<DeckSaveReceipt> {
  const payload = await r1Fetch<{ presentation?: DeckSaveReceipt }>(`/api/presentations/${id}`, {
    method: 'PATCH',
    body: changes,
    signal,
  });
  if (!payload?.presentation) throw new Error('save-deck: malformed response');
  return payload.presentation;
}

export async function deleteDeck(id: string, signal?: AbortSignal): Promise<void> {
  await r1Fetch<{ ok?: boolean }>(`/api/presentations/${id}`, { method: 'DELETE', signal });
}

/**
 * Duplicate a deck's content into a new one.
 *
 * There is no server-side copy endpoint, so this is the honest composition of
 * the three that exist: create an empty deck, read the source, then write the
 * source's slides into the new row with identity re-pointed (the new deck mints
 * its own `document.id`/`ownerId`). The extra round trip is the cost of not
 * inventing an API the server does not implement.
 */
export async function duplicateDeck(
  deck: DeckSummary,
  ownerId: string,
  signal?: AbortSignal,
): Promise<DeckSummary> {
  const source = await fetchDeck(deck.id, signal);
  const created = await createDeck(`${deck.title} (copy)`, signal);
  await saveDeck(
    created.id,
    { document: documentForDuplicate(source.document, { id: created.id, ownerId }) },
    signal,
  );
  return created;
}

/** Full HTML export (the route returns an attachment; we read it as text). */
export async function exportDeckHtml(id: string, signal?: AbortSignal): Promise<string> {
  const response = await r1Fetch<Response>(`/api/presentations/${id}/export`, { signal, raw: true });
  if (!response.ok) throw new Error(`export failed: HTTP ${response.status}`);
  return response.text();
}

export interface DeckShareState {
  visibility: 'private' | 'link';
  status: 'private' | 'active' | 'revoked';
  linkRole: 'viewer' | 'commenter' | 'editor';
  token: string | null;
  url: string | null;
}

export async function enableShareLink(id: string, signal?: AbortSignal): Promise<DeckShareState> {
  const payload = await r1Fetch<{ sharing?: DeckShareState }>(`/api/presentations/${id}/share`, {
    method: 'PUT',
    body: { visibility: 'link', linkRole: 'viewer' },
    signal,
  });
  if (!payload?.sharing?.url) throw new Error('share-deck: missing url');
  return payload.sharing;
}

// ─── Versions ─────────────────────────────────────────────────────────────────

export async function listVersions(id: string, signal?: AbortSignal): Promise<DeckVersion[]> {
  const payload = await r1Fetch<{ versions?: DeckVersion[] }>(`/api/presentations/${id}/versions`, {
    signal,
  });
  return payload?.versions ?? [];
}

export async function createVersion(
  id: string,
  label: string,
  signal?: AbortSignal,
): Promise<DeckVersion> {
  const payload = await r1Fetch<{ version?: DeckVersion }>(`/api/presentations/${id}/versions`, {
    method: 'POST',
    body: { label },
    signal,
  });
  if (!payload?.version) throw new Error('create-version: malformed response');
  return payload.version;
}

/**
 * Restore a checkpoint. The version id is a **path segment** on the server
 * (`/versions/[versionId]/restore`), and the server snapshots the pre-restore
 * state first, so a restore is itself reversible.
 */
export async function restoreVersion(
  id: string,
  versionId: string,
  signal?: AbortSignal,
): Promise<DeckDocument> {
  const payload = await r1Fetch<{ document?: DeckDocument }>(
    `/api/presentations/${id}/versions/${versionId}/restore`,
    { method: 'POST', signal },
  );
  if (!payload?.document) throw new Error('restore-version: malformed response');
  return payload.document;
}

// ─── Agent ────────────────────────────────────────────────────────────────────

export type AgentAction = 'discuss' | 'plan' | 'design' | 'apply';

export interface AgentTurn {
  role: 'user' | 'agent';
  text: string;
}

export interface AgentRequest {
  presentationId: string;
  action: AgentAction;
  /** Required by the server for `discuss`, `plan` and `design`. */
  intent?: string;
  slideId?: string;
  model?: string;
  history?: AgentTurn[];
  label?: string;
  /**
   * `apply` only: the operations a `design` preview returned. The server
   * validates and applies them one by one, so the client never invents them —
   * it echoes back what the model proposed.
   */
  operations?: unknown[];
}

export interface AgentOperationError {
  index: number;
  op: string;
  message: string;
}

export type AgentResult =
  | { status: 'discuss'; reply?: string; proposal?: string; needsInput?: boolean }
  | { status: 'preview'; operations?: unknown[]; summary?: string; quality?: string; enhanced?: string }
  | { status: 'applied'; document?: DeckDocument; summary?: string; version?: number }
  | { status: 'error'; errors?: AgentOperationError[] };

function hasStatus<T extends AgentResult['status']>(payload: unknown, status: T): boolean {
  return Boolean(payload && typeof payload === 'object' && (payload as { status?: string }).status === status);
}

/** True when the server reports `{status:'error'}` (partial operation failures). */
export function isAgentErrorResult(result: AgentResult): boolean {
  return hasStatus(result, 'error');
}

export function agentErrorsOf(result: AgentResult): AgentOperationError[] {
  if (result.status === 'error') return result.errors ?? [];
  return [];
}

export function agentSummaryOf(result: AgentResult): string {
  if (result.status === 'applied' || result.status === 'preview') return result.summary ?? '';
  if (result.status === 'discuss') return result.reply ?? '';
  return agentErrorsOf(result).map((e) => e.message).join('\n');
}

/**
 * Run one agent turn. `timeoutMs` defaults to the long budget because a
 * generation can legitimately take minutes; the server also honours client
 * disconnect, so passing `signal` really cancels the LLM work.
 */
export async function runAgent(request: AgentRequest, signal?: AbortSignal): Promise<AgentResult> {
  const payload = await r1Fetch<AgentResult>('/api/presentations/agent', {
    method: 'POST',
    body: {
      presentationId: request.presentationId,
      action: request.action,
      ...(request.intent ? { intent: request.intent } : {}),
      ...(request.slideId ? { slideId: request.slideId } : {}),
      ...(request.model ? { model: request.model } : {}),
      ...(request.history?.length ? { history: request.history.slice(-12) } : {}),
      ...(request.label ? { label: request.label } : {}),
      ...(request.operations?.length ? { operations: request.operations } : {}),
    },
    timeoutMs: LONG_TIMEOUT_MS,
    signal,
  });

  if (!payload || typeof payload !== 'object' || !('status' in payload)) {
    return { status: 'error', errors: [{ index: -1, op: '*', message: 'Malformed agent response.' }] };
  }
  return payload;
}

/** A 401 from the agent route means "no provider key on this account". */
export function isMissingProviderKey(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      (error as { status?: number }).status === 401 &&
      (error as { name?: string }).name === 'AppError',
  );
}