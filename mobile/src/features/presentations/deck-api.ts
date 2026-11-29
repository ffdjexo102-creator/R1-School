/**
 * Presentation Studio API.
 *
 * Wraps the *existing* web routes — no parallel backend:
 *   GET    /api/presentations
 *   POST   /api/presentations
 *   GET    /api/presentations/[id]
 *   PATCH  /api/presentations/[id]
 *   DELETE /api/presentations/[id]
 *   POST   /api/presentations/[id]/images
 *   POST   /api/presentations/agent
 *   GET    /api/presentations/[id]/versions
 *   POST   /api/presentations/[id]/versions
 *   POST   /api/presentations/[id]/versions/restore
 *   GET    /api/presentations/[id]/export
 *
 * Types below structurally mirror `src/lib/presentations/schema.ts` in the
 * web app so documents edited on mobile remain 100% compatible with Web/Desktop.
 */

import { Platform } from 'react-native';

import { AppError, describeForLog, isAbort, isNetworkFailure } from '@/lib/api/errors';
import { API_ORIGIN, IS_API_ORIGIN_CONFIGURED, SUPABASE_URL } from '@/lib/supabase/env';

import {
  buildUrl,
  DEFAULT_TIMEOUT_MS,
  errorForResponse,
  getSessionForBridge,
  LONG_TIMEOUT_MS,
  r1Fetch,
  refreshSessionForBridge,
} from '../shared/r1fetch';
import { buildSessionCookieHeader } from '../shared/session-cookie';
import { documentForDuplicate } from './draft';

// ─── Document model (mirrors src/lib/presentations/schema.ts v3) ───────────────

export type ComponentKind =
  // text
  | 'heading'
  | 'subheading'
  | 'paragraph'
  | 'caption'
  | 'quote'
  | 'label'
  | 'list'
  | 'numbered-list'
  // shapes
  | 'rect'
  | 'rounded-rect'
  | 'circle'
  | 'ellipse'
  | 'line'
  | 'arrow'
  | 'polygon'
  | 'divider'
  // media
  | 'image'
  | 'image-slot'
  | 'media-frame'
  // data
  | 'table'
  | 'bar-chart'
  | 'line-chart'
  | 'pie-chart'
  | 'donut-chart'
  | 'area-chart'
  | 'stat-card'
  | 'metric'
  | 'timeline'
  // presentation chrome & diagrams
  | 'slide-title'
  | 'header'
  | 'footer'
  | 'page-number'
  | 'citation'
  | 'callout'
  | 'diagram-node'
  | 'diagram-connector'
  | 'flowchart'
  // authored custom HTML block
  | 'html';

export type TextAlignment = 'start' | 'center' | 'end' | 'justify';

export interface TextRun {
  text: string;
  fontFamily?: string;
  fontSize?: number;
  weight?: 'normal' | 'bold';
  /** Legacy compatibility field sometimes present in older drafts. */
  bold?: boolean;
  italic?: boolean;
  underline?: boolean;
  color?: string;
}

export interface TextParagraph {
  id?: string;
  runs: TextRun[];
  spaceAfter?: number;
  /** Legacy compatibility field sometimes present in older drafts. */
  align?: 'left' | 'center' | 'right' | 'justify';
}

export interface TextContent {
  paragraphs: TextParagraph[];
  alignment?: TextAlignment;
  lineHeight?: number;
  letterSpacing?: number;
  overflow?: 'visible' | 'hidden' | 'auto-fit';
  autoFit?: boolean;
}

export interface ElementShadow {
  enabled?: boolean;
  blur?: number;
  offsetX?: number;
  offsetY?: number;
  color?: string;
}

export interface ElementAppearance {
  fill?: string;
  stroke?: string;
  strokeWidth?: number;
  radius?: number;
  opacity?: number;
  sides?: number;
  shadow?: ElementShadow;
  [key: string]: unknown;
}

export interface ImageCrop {
  x: number;
  y: number;
  w: number;
  h: number;
  zoom?: number;
}

export interface ImageSlot {
  subject: string;
  aspect?: string;
  status?: 'missing' | 'filled';
  assetId?: string;
  imageUrl?: string;
  fit?: 'fit' | 'fill';
  focalX?: number;
  focalY?: number;
  crop?: { x: number; y: number; w: number; h: number };
}

export interface TableData {
  headers: string[];
  rows: string[][];
  style?: {
    background?: string;
    color?: string;
    headerBackground?: string;
    headerColor?: string;
    borderColor?: string;
    borderWidth?: number;
    fontSize?: number;
  };
  cells?: Record<string, { background?: string; color?: string }>;
}

export interface ChartData {
  labels: string[];
  series: { name: string; values: number[]; color?: string }[];
}

export interface TimelineData {
  title?: string;
  events: { id: string; label: string; date?: string; description?: string }[];
}

export interface DiagramData {
  title?: string;
  nodes: { id: string; label: string }[];
  edges: { id: string; from: string; to: string; label?: string }[];
}

export interface PresentationElement {
  id: string;
  kind: ComponentKind | string;
  x: number;
  y: number;
  w: number;
  h: number;
  rotation?: number;
  scale?: number;
  layerIndex: number;
  locked?: boolean;
  hidden?: boolean;
  groupId?: string;
  constraints?: Record<string, unknown>;
  appearance?: ElementAppearance;
  text?: TextContent;
  imageSlot?: ImageSlot;
  imageUrl?: string;
  fit?: 'fit' | 'fill';
  focalX?: number;
  focalY?: number;
  crop?: ImageCrop;
  animation?: Record<string, unknown>;
  tableData?: TableData;
  chartData?: ChartData;
  timelineData?: TimelineData;
  diagramData?: DiagramData;
  code?: { html?: string; css?: string; js?: string };
  metadata?: Record<string, unknown>;
}

export interface ElementGroup {
  id: string;
  slideId: string;
  children: string[];
  transform: { x: number; y: number; rotation?: number };
  bounds: { x: number; y: number; w: number; h: number };
  locked?: boolean;
  hidden?: boolean;
  layout?: {
    direction?: 'row' | 'column';
    gap?: number;
    padding?: number;
    align?: 'start' | 'center' | 'end';
  };
  metadata?: Record<string, unknown>;
}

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
  elements?: PresentationElement[];
  groups?: ElementGroup[];
  source?: SlideSource;
  transition?: string;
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

export interface UploadedDeckImage {
  url: string;
  key: string;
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
  changes: { document?: DeckDocument; title?: string; expectedVersion?: number },
  signal?: AbortSignal,
): Promise<DeckSaveReceipt> {
  const body: { document?: DeckDocument; title?: string; expectedVersion?: number } = {};
  if (changes.document !== undefined) body.document = changes.document;
  if (changes.title !== undefined) body.title = changes.title;
  if (changes.expectedVersion !== undefined) body.expectedVersion = changes.expectedVersion;

  const payload = await r1Fetch<{ presentation?: DeckSaveReceipt }>(`/api/presentations/${id}`, {
    method: 'PATCH',
    body,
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

/**
 * Upload an image asset through the existing `/api/presentations/[id]/images`
 * multipart route, returning a signed Supabase Storage URL safe to store in `imageUrl`.
 */
async function postMultipartWithSessionAuth(
  path: string,
  buildForm: () => Promise<FormData>,
  timeoutDetail: string,
  signal?: AbortSignal,
): Promise<Record<string, unknown>> {
  if (!IS_API_ORIGIN_CONFIGURED) {
    throw new AppError('unknown', { detail: 'API origin not configured.' });
  }

  const perform = async (sessionOverride?: Awaited<ReturnType<typeof getSessionForBridge>>): Promise<Response> => {
    const session = sessionOverride ?? (await getSessionForBridge());
    const cookieHeader = buildSessionCookieHeader(session, SUPABASE_URL);
    if (!cookieHeader) throw new AppError('unauthorized');

    const form = await buildForm();
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), Math.max(DEFAULT_TIMEOUT_MS, 45_000));
    const forwardAbort = () => controller.abort();
    signal?.addEventListener('abort', forwardAbort);

    try {
      return await fetch(buildUrl(path, undefined, API_ORIGIN), {
        method: 'POST',
        headers: {
          Accept: 'application/json',
          Cookie: cookieHeader,
        },
        body: form,
        signal: controller.signal,
        credentials: 'omit',
        cache: 'no-store',
      });
    } catch (error) {
      if (isAbort(error)) {
        if (signal?.aborted) throw error;
        throw new AppError('timeout', { detail: timeoutDetail });
      }
      if (isNetworkFailure(error)) {
        throw new AppError('offline', { detail: describeForLog(error) });
      }
      throw new AppError('unknown', { detail: describeForLog(error) });
    } finally {
      clearTimeout(timer);
      signal?.removeEventListener('abort', forwardAbort);
    }
  };

  let response = await perform();
  if (response.status === 401) {
    const refreshed = await refreshSessionForBridge();
    if (refreshed?.access_token) {
      response = await perform(refreshed);
    }
  }

  const text = await response.text();
  let payload: Record<string, unknown> | null = null;
  if (text) {
    try {
      payload = JSON.parse(text) as Record<string, unknown>;
    } catch {
      payload = null;
    }
  }
  if (!response.ok) {
    throw errorForResponse(path, response, payload);
  }
  return payload ?? {};
}

export async function uploadDeckImage(
  id: string,
  asset: { uri: string; mimeType: string; fileName: string },
  signal?: AbortSignal,
): Promise<UploadedDeckImage> {
  const path = `/api/presentations/${encodeURIComponent(id)}/images`;
  const payload = await postMultipartWithSessionAuth(
    path,
    async () => {
      const form = new FormData();
      if (Platform.OS === 'web') {
        const fileRes = await fetch(asset.uri);
        const blob = await fileRes.blob();
        form.append('file', blob, asset.fileName || 'image.jpg');
      } else {
        form.append('file', {
          uri: asset.uri,
          name: asset.fileName || 'image.jpg',
          type: asset.mimeType || 'image/jpeg',
        } as unknown as Blob);
      }
      return form;
    },
    'Image upload timed out.',
    signal,
  );
  if (typeof payload.url !== 'string' || !payload.url) {
    throw new AppError('unknown', { detail: 'upload-image: missing signed URL' });
  }
  return {
    url: payload.url,
    key: typeof payload.key === 'string' ? payload.key : '',
  };
}

export interface UploadedSourceFile {
  id: string;
  originalName: string;
  kind: string;
  sizeBytes: number;
  extension: string;
  mimeType?: string;
}

export interface ExtractedSourceFileResult {
  ok: boolean;
  status: string;
  chunks?: number;
  tables?: number;
  images?: number;
  sheets?: string[];
  warnings?: string[];
  error?: string;
}

export async function uploadSourceFile(
  asset: { uri: string; name: string; mimeType: string },
  signal?: AbortSignal,
): Promise<UploadedSourceFile> {
  const payload = await postMultipartWithSessionAuth(
    '/api/files',
    async () => {
      const form = new FormData();
      if (Platform.OS === 'web') {
        const fileRes = await fetch(asset.uri);
        const blob = await fileRes.blob();
        form.append('file', blob, asset.name || 'document');
      } else {
        form.append('file', {
          uri: asset.uri,
          name: asset.name || 'document',
          type: asset.mimeType || 'application/octet-stream',
        } as unknown as Blob);
      }
      return form;
    },
    'Source file upload timed out.',
    signal,
  );
  const file = payload.file as Record<string, unknown> | undefined;
  if (!file || typeof file.id !== 'string' || !file.id) {
    throw new AppError('unknown', { detail: 'upload-source-file: missing file record' });
  }
  return {
    id: file.id,
    originalName: typeof file.originalName === 'string' ? file.originalName : asset.name,
    kind: typeof file.kind === 'string' ? file.kind : 'document',
    sizeBytes: typeof file.sizeBytes === 'number' ? file.sizeBytes : 0,
    extension: typeof file.extension === 'string' ? file.extension : '',
    mimeType: typeof file.mimeType === 'string' ? file.mimeType : asset.mimeType,
  };
}

export async function extractSourceFile(
  fileId: string,
  signal?: AbortSignal,
): Promise<ExtractedSourceFileResult> {
  const payload = await r1Fetch<ExtractedSourceFileResult>(
    `/api/files/${encodeURIComponent(fileId)}/extract`,
    {
      method: 'POST',
      timeoutMs: LONG_TIMEOUT_MS,
      signal,
    },
  );
  if (!payload || typeof payload !== 'object') {
    return { ok: false, status: 'failed', error: 'Malformed extract response.' };
  }
  return payload;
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

export interface AgentRequestContext {
  fileIds?: string[];
  taskQuery?: string;
}

export interface AgentRequestSelection {
  elementIds?: string[];
  groupIds?: string[];
}

export interface AgentRequest {
  presentationId: string;
  action: AgentAction;
  intent?: string;
  slideId?: string;
  model?: string;
  theme?: string;
  history?: AgentTurn[];
  label?: string;
  operations?: unknown[];
  context?: AgentRequestContext;
  selection?: AgentRequestSelection;
}

export interface AgentOperationError {
  index: number;
  op: string;
  message: string;
}

export type AgentProposal =
  | string
  | {
      title?: string;
      summary?: string;
      intent?: string;
      slideCount?: number;
    };

export type AgentSummary =
  | string
  | {
      summary?: string;
      created?: number;
      updated?: number;
      removed?: number;
      slideCount?: number;
      highlights?: string[];
      notes?: string[];
    };

export interface AgentIntegrityReport {
  ok?: boolean;
  score?: number;
  slideCount?: number;
  expectedSlideCount?: number;
  emptySlides?: string[];
  blockingCount?: number;
  warningCount?: number;
  notes?: string[];
  [key: string]: unknown;
}

export type AgentResult =
  | { status: 'discuss'; reply?: string; proposal?: AgentProposal; needsInput?: boolean }
  | {
      status: 'preview';
      operations?: unknown[];
      summary?: AgentSummary;
      quality?: Record<string, unknown> | string;
      integrity?: AgentIntegrityReport;
      enhanced?: string;
      warnings?: string[];
    }
  | {
      status: 'applied';
      document?: DeckDocument;
      summary?: AgentSummary;
      version?: number;
      quality?: Record<string, unknown> | string;
      integrity?: AgentIntegrityReport;
      warnings?: string[];
    }
  | { status: 'error'; code?: string; errors?: AgentOperationError[] };

function hasStatus<T extends AgentResult['status']>(payload: unknown, status: T): boolean {
  return Boolean(payload && typeof payload === 'object' && (payload as { status?: string }).status === status);
}

export function isAgentErrorResult(result: AgentResult): boolean {
  return hasStatus(result, 'error');
}

export function agentErrorsOf(result: AgentResult): AgentOperationError[] {
  if (result.status === 'error') return result.errors ?? [];
  return [];
}

/** Extract safe plain-text lines from a string or structured server summary object. */
export function agentSummaryLinesOf(result: AgentResult): string[] {
  if (result.status === 'discuss') {
    return result.reply ? [result.reply] : [];
  }
  if (result.status === 'error') {
    return agentErrorsOf(result).map((e) => e.message).filter(Boolean);
  }
  const raw = result.summary;
  if (typeof raw === 'string') {
    return raw.trim() ? [raw.trim()] : [];
  }
  if (!raw || typeof raw !== 'object') {
    return [];
  }
  const lines: string[] = [];
  if (typeof raw.summary === 'string' && raw.summary.trim()) {
    lines.push(raw.summary.trim());
  }
  const counts: string[] = [];
  if (typeof raw.created === 'number' && raw.created > 0) counts.push(`${raw.created} created`);
  if (typeof raw.updated === 'number' && raw.updated > 0) counts.push(`${raw.updated} updated`);
  if (typeof raw.removed === 'number' && raw.removed > 0) counts.push(`${raw.removed} removed`);
  if (counts.length > 0) {
    lines.push(counts.join(' · '));
  }
  if (Array.isArray(raw.highlights)) {
    for (const h of raw.highlights) {
      if (typeof h === 'string' && h.trim()) lines.push(h.trim());
    }
  }
  if (Array.isArray(result.warnings)) {
    for (const w of result.warnings) {
      if (typeof w === 'string' && w.trim()) lines.push(w.trim());
    }
  }
  return lines;
}

export function agentSummaryOf(result: AgentResult): string {
  return agentSummaryLinesOf(result).join('\n');
}

export async function runAgent(request: AgentRequest, signal?: AbortSignal): Promise<AgentResult> {
  const hasContextFiles = Boolean(request.context?.fileIds?.length);
  const hasContextQuery = Boolean(request.context?.taskQuery?.trim());
  const hasSelection = Boolean(
    request.selection?.elementIds?.length || request.selection?.groupIds?.length,
  );
  const payload = await r1Fetch<AgentResult>('/api/presentations/agent', {
    method: 'POST',
    body: {
      presentationId: request.presentationId,
      action: request.action,
      ...(request.intent ? { intent: request.intent } : {}),
      ...(request.slideId ? { slideId: request.slideId } : {}),
      ...(request.model ? { model: request.model } : {}),
      ...(request.theme ? { theme: request.theme } : {}),
      ...(request.history?.length ? { history: request.history.slice(-12) } : {}),
      ...(request.label ? { label: request.label } : {}),
      ...(request.operations?.length ? { operations: request.operations } : {}),
      ...(hasContextFiles || hasContextQuery ? { context: request.context } : {}),
      ...(hasSelection ? { selection: request.selection } : {}),
    },
    timeoutMs: LONG_TIMEOUT_MS,
    signal,
  });

  if (!payload || typeof payload !== 'object' || !('status' in payload)) {
    return { status: 'error', errors: [{ index: -1, op: '*', message: 'Malformed agent response.' }] };
  }
  return payload;
}

export function isMissingProviderKey(error: unknown): boolean {
  return Boolean(
    error &&
      typeof error === 'object' &&
      (error as { status?: number }).status === 401 &&
      (error as { name?: string }).name === 'AppError',
  );
}
