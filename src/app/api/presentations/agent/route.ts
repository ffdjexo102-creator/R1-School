import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { fingerprint } from '@/lib/presentations/fingerprint';
import { validatePresentation } from '@/lib/presentations/validator';
import { buildAgentContext } from '@/lib/presentations/agent/context';
import { AGENT_FIELD_GUIDE, buildAgentSystemPrompt, buildRefinementUserPrompt, buildShardSystemPrompt } from '@/lib/presentations/agent/prompts';
import { runAgentTurn, AgentError, AGENT_TIMEOUT_MESSAGE } from '@/lib/presentations/agent/model';
import {
  AGENT_REQUEST_TIMEOUT_MS,
  StaleVersionError,
  acquireLock,
  createAgentBudget,
  releaseLock,
  type AgentBudget,
} from '@/lib/presentations/agent/execution-budget';
import { runPipeline } from '@/lib/presentations/agent/pipeline';
import type { PipelineSuccess } from '@/lib/presentations/agent/pipeline';
import { assertNoDangerousMarkup, collectReferencedAssetIds, parseAgentOp } from '@/lib/presentations/agent/ops-schema';
import type { AgentOp } from '@/lib/presentations/agent/ops-schema';
import { formatCodeWithinLimits } from '@/lib/presentations/code-format';
import { SLIDE_SOURCE_LIMITS } from '@/lib/presentations/custom-code';
import { buildFallbackSpec, renderExecutionSpec } from '@/lib/presentations/agent/enhance';
import { changedSourceSlideIds, inspectPresentation, runRefineLoop } from '@/lib/presentations/agent/quality';
import { pruneEmptyCreatedTrailingSlides } from '@/lib/presentations/agent/slide-hygiene';
import { DEFAULT_AGENT_MODEL, resolveFastDeckModel } from '@/lib/presentations/agent/model-choice';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildDesignSystemPrompt, buildDesignUserPrompt, detectDesignIntent, inspectDesign, isMultiSlideEditRequest, isRestyleIntent, parseDesignArtifact, planDesign, prepareDesign, renderDesignBrief, requestedSlideCount, stripBannedCssImports, VISUAL_DIRECTIONS } from '@/lib/presentations/agent/design';
import { mergeShardOperations, runParallelDeckGeneration } from '@/lib/presentations/agent/parallel-deck';
import { buildInstantCoverOperations, pickAgencyThemeName } from '@/lib/presentations/agent/archetypes';
import { buildSceneStabilizationOps } from '@/lib/presentations/agent/scene-stabilizer';
import {
  blueprintToCreativeDirection,
  inferDesiredSlideCount,
  isDeckCreationRequest,
  planPresentationBlueprint,
  renderBlueprintForPrompt,
  type PresentationBlueprint,
} from '@/lib/presentations/agent/architect';
import {
  buildDeterministicRepairOps,
  inspectDeckIntegrity,
  verifyCompletion,
} from '@/lib/presentations/agent/integrity';
import { AGENT_STREAM_CONTENT_TYPE, encodeNdjsonLine, type AgentStreamEvent } from '@/lib/presentations/agent/stream-protocol';
import type { DesignPlan } from '@/lib/presentations/agent/design';
import { inspectDesignComposition } from '@/lib/presentations/agent/design-review';
import {
  checkDeckVariety,
  compositionForLayout,
  renderCreativeDirection,
  resolveCreativeDirection,
  sceneLayoutSignature,
} from '@/lib/presentations/agent/creative-direction';
import type { CreativeDirectionResult } from '@/lib/presentations/agent/creative-direction';
import { buildDiscussionSystemPrompt, buildDiscussionUserPrompt, parseAgentDiscussion } from '@/lib/presentations/agent/discuss';
import { INTENT_MAX, extractRequirements, parseSlideCount } from '@/lib/presentations/agent/intent-spec';
import { inspectRequirements } from '@/lib/presentations/agent/requirements';
import {
  buildReferenceContextBundle,
  linkPresentationSourceFiles,
  resolveOwnedImageAssets,
  type ResolvedUploadedAsset,
} from '@/lib/files/agent-bridge';
import { enforceDocumentContrast } from '@/lib/presentations/contrast-guard';
import { findTheme } from '@/lib/presentations/themes';
import {
  buildStudio4AgentPromptAugmentation,
  enrichPipelineResultToStudio4,
  summarizeStudio4ForRouteResponse,
} from '@/lib/presentations/v4';

import type { QualityReport } from '@/lib/presentations/quality-contract';

export const runtime = 'nodejs';
export const maxDuration = 120;

/**
 * Stable failure codes returned to the client. The human-readable message
 * stays in the existing `errors[]` envelope so every current caller keeps
 * working; `code`/`requestId` are additive.
 */
type RouteErrorCode =
  | 'invalid_request'
  | 'invalid_stored_document'
  | 'agent_no_key'
  | 'agent_auth'
  | 'agent_invalid_model'
  | 'agent_rate_limited'
  | 'agent_safety'
  | 'agent_bad_response'
  | 'agent_transport'
  | 'agent_timeout'
  | 'cancelled'
  | 'stale_version'
  | 'save_rejected'
  | 'save_conflict'
  | 'save_forbidden'
  | 'database_unavailable'
  | 'save_failed'
  | 'incomplete_generation'
  | 'internal_error';

function newRequestId(): string {
  try {
    return (globalThis as { crypto?: { randomUUID?: () => string } }).crypto?.randomUUID?.()
      ?? `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  } catch {
    return `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
  }
}

function errorResponse(
  status: number,
  message: string,
  code: RouteErrorCode,
  requestId: string,
  options: { retryable?: boolean; op?: string; retryAfterMs?: number } = {},
): NextResponse {
  const retryAfterSeconds =
    typeof options.retryAfterMs === 'number' && Number.isFinite(options.retryAfterMs) && options.retryAfterMs > 0
      ? Math.max(1, Math.ceil(options.retryAfterMs / 1000))
      : undefined;
  return NextResponse.json(
    {
      status: 'error' as const,
      code,
      requestId,
      retryable: Boolean(options.retryable),
      errors: [{ index: -1, op: options.op ?? '*', message }],
    },
    {
      status,
      headers: {
        'X-Request-Id': requestId,
        ...(retryAfterSeconds ? { 'Retry-After': String(retryAfterSeconds) } : {}),
      },
    },
  );
}

/**
 * A persistence failure that belongs to the database, not to the request.
 * Kept as a distinct type so the route can map it to an honest status and a
 * retryable flag instead of letting a raw throw become Next's opaque 500.
 */
class PresentationSaveError extends Error {
  readonly dbCode: string;
  readonly dbStatus?: number;
  readonly dbMessage: string;

  constructor(error: { code?: string; message?: string; status?: number }) {
    super('The AI result could not be saved.');
    this.name = 'PresentationSaveError';
    this.dbCode = String(error.code ?? '');
    this.dbStatus = typeof error.status === 'number' ? error.status : undefined;
    this.dbMessage = String(error.message ?? '');
  }
}

function isAbortError(error: unknown): boolean {
  if (!error || typeof error !== 'object') return false;
  const name = (error as { name?: string }).name;
  return name === 'AbortError' || name === 'TimeoutError';
}

function looksLikePostgrestError(error: unknown): error is { code?: string; message?: string; status?: number } {
  if (!error || typeof error !== 'object') return false;
  const e = error as { name?: unknown; code?: unknown; message?: unknown };
  // PostgREST/Supabase errors are plain objects with a machine code. A plain
  // Error (our own bug) has a name but no code and must reach the generic
  // handler so its stack is logged instead of being mislabelled as a DB fault.
  if (e.name === 'PostgrestError') return true;
  return typeof e.code === 'string' && e.code.length > 0 && typeof e.message === 'string';
}

/**
 * Convert anything that escaped the request into a stable JSON failure.
 *
 * The browser never receives a stack, SQL text, provider body, key or file
 * path. Full diagnostics — including the correlation id — are written to the
 * server log exactly once.
 */
function failureResponse(error: unknown, requestId: string): NextResponse {
  if (error instanceof AgentError) {
    if (error.code === 'no_key') {
      return errorResponse(401, error.message, 'agent_no_key', requestId, { retryable: false });
    }
    if (error.code === 'auth_error') {
      return errorResponse(401, error.message, 'agent_auth', requestId, { retryable: false });
    }
    if (error.code === 'invalid_model') {
      return errorResponse(400, error.message, 'agent_invalid_model', requestId, { retryable: false });
    }
    if (error.code === 'invalid_request') {
      return errorResponse(400, error.message, 'invalid_request', requestId, { retryable: false });
    }
    if (error.code === 'rate_limited') {
      return errorResponse(429, error.message, 'agent_rate_limited', requestId, {
        retryable: true,
        retryAfterMs: error.retryAfterMs,
      });
    }
    if (error.code === 'safety') {
      return errorResponse(422, error.message, 'agent_safety', requestId, { retryable: false });
    }
    if (error.code === 'timeout') {
      return errorResponse(504, AGENT_TIMEOUT_MESSAGE, 'agent_timeout', requestId, { retryable: true });
    }
    if (error.code === 'bad_response') {
      return errorResponse(422, error.message, 'agent_bad_response', requestId, { retryable: true });
    }
    return errorResponse(502, error.message, 'agent_transport', requestId, { retryable: true });
  }

  if (error instanceof PresentationSaveError || looksLikePostgrestError(error)) {
    const dbCode = error instanceof PresentationSaveError ? error.dbCode : String(error.code ?? '');
    const dbStatus = error instanceof PresentationSaveError ? error.dbStatus : error.status;
    const dbMessage = error instanceof PresentationSaveError ? error.dbMessage : String(error.message ?? '');
    console.error(
      `[presentations/agent] requestId=${requestId} persistence failed code=${dbCode || 'unknown'} status=${dbStatus ?? 'n/a'}: ${dbMessage}`,
    );
    // A check-constraint violation is the result's fault (422); a serialization
    // failure or stale snapshot is retryable (409); a permission failure is
    // honest (403); a timeout/deadlock/network blip is temporary (503).
    if (dbCode === '23514') {
      return errorResponse(
        422,
        'The AI result exceeded the presentation limits and was not saved. Ask for a smaller change and try again.',
        'save_rejected',
        requestId,
      );
    }
    if (dbCode === '40001' || dbCode === '40P01' || dbCode === '23505') {
      return errorResponse(
        409,
        'This presentation changed while the AI was saving. Nothing was overwritten — retry against the latest version.',
        'save_conflict',
        requestId,
        { retryable: true },
      );
    }
    if (dbCode === '42501' || dbStatus === 403) {
      return errorResponse(
        403,
        'You do not have permission to save this presentation.',
        'save_forbidden',
        requestId,
      );
    }
    if (
      dbCode === '57014' ||
      dbStatus === 0 ||
      dbStatus === 503 ||
      /timeout|timed out|fetch failed|network|econnreset|eai_again|enotfound/i.test(dbMessage)
    ) {
      return errorResponse(
        503,
        'The presentation database is temporarily unavailable. Nothing was saved — try again in a moment.',
        'database_unavailable',
        requestId,
        { retryable: true },
      );
    }
    return errorResponse(
      500,
      `The AI result could not be saved. Nothing was overwritten. Reference: ${requestId}`,
      'save_failed',
      requestId,
      { retryable: true },
    );
  }

  // Unknown failure: the only case that is genuinely our bug. Log the full
  // stack server-side and return a safe, correlated message.
  console.error(
    `[presentations/agent] requestId=${requestId} unhandled failure:`,
    error instanceof Error ? error.stack ?? error.message : error,
  );
  return errorResponse(
    500,
    `The presentation request failed before anything was saved. Reference: ${requestId}`,
    'internal_error',
    requestId,
  );
}

const TalkTurnSchema = z.object({
  role: z.enum(['user', 'agent']),
  text: z.string().trim().min(1).max(4000),
}).strict();

const RequestSchema = z.object({
  presentationId: z.string().trim().min(1).max(80),
  action: z.enum(['discuss', 'plan', 'design', 'apply']),
  intent: z.string().trim().min(1).max(INTENT_MAX).optional(),
  slideId: z.string().trim().min(1).max(80).optional(),
  selection: z.object({ elementIds: z.array(z.string().trim().min(1).max(80)).max(50).optional() }).optional(),
  operations: z.array(z.unknown()).max(120).optional(),
  label: z.string().trim().max(120).optional(),
  /** Prior turns, so a discussion answer can build on what was already said. */
  history: z.array(TalkTurnSchema).max(12).optional(),
  /**
   * The model the user picked in the Agent panel. Validated against the offered
   * options, then used for every model call this request makes — discussion,
   * planning, design planning, generation and refinement alike.
   */
  model: z.string().trim().min(1).max(80).optional(),
  /**
   * Visual problems measured on the previously generated design AFTER it
   * rendered in the real slide. Sent by the client, which is the only place
   * in this stack with a real layout engine — the server never renders HTML.
   */
  renderProblems: z.array(z.string().trim().min(1).max(300)).max(20).optional(),
  /**
   * Attached reference files (R1 File System). Additive: when absent, behavior
   * is byte-identical to before. When present, a bounded cited context
   * section is appended to prompts; the agent pipeline is unchanged.
   */
  context: z.object({
    fileIds: z.array(z.string().trim().min(1).max(80)).max(20),
    taskQuery: z.string().trim().max(2000).optional(),
  }).optional(),
  /** Explicit studio theme requested by the client (overrides prompt heuristic). */
  theme: z.string().trim().min(1).max(80).optional(),
  /** Opt-in NDJSON progressive streaming for multi-slide deck generation. */
  stream: z.boolean().optional(),
  /** Include full Studio 4.0 PresentationIRv4 payload alongside compact Studio 4.0 summary. */
  includeStudio4: z.boolean().optional(),
});

// Prevent concurrent conflicting AI transactions on the same presentation.
// The lock is advisory (in-memory, single instance) — correctness of the
// commit itself does NOT depend on it (see saveDocument's compare-and-swap).
// Ownership: acquire returns a token; only the holder may release. A TTL
// expiry lets a new holder in, but the old holder can never release (or
// commit through) the new holder's work.
// (Implementation lives in ./execution-budget — see AGENT_REQUEST_TIMEOUT_MS
// for the documented request-level budget.)

function timeoutResponse(): NextResponse {
  return NextResponse.json(
    { status: 'error', errors: [{ index: -1, op: '*', message: AGENT_TIMEOUT_MESSAGE }] },
    { status: 504 },
  );
}

function cancelledResponse(): NextResponse {
  return NextResponse.json(
    { status: 'error', errors: [{ index: -1, op: '*', message: 'The request was cancelled before anything was committed. Nothing was saved.' }] },
    { status: 499 },
  );
}

function staleResponse(): NextResponse {
  return NextResponse.json(
    { status: 'error', errors: [{ index: -1, op: '*', message: 'This presentation changed while the AI was working. Nothing was overwritten — retry against the latest version.' }] },
    { status: 409 },
  );
}

/**
 * A stale-revision source write is a conflict (409), not a validation failure
 * (422): nothing was written, the writer just needs to re-read the slide and
 * retry. The client surfaces this as "changed underneath you", not as an error.
 */
function conflictStatus(errors: { message?: string }[]): 422 | 409 {
  return errors.some((e) => (e?.message ?? '').includes('SOURCE_VERSION_CONFLICT')) ? 409 : 422;
}

/**
 * Slides whose scene this batch rewrote — the ones refinement may repair.
 *
 * A multi-slide generation batch targets slides it created moments earlier by
 * `slideRef`, so production ops carry no `slideId` for those scenes. Reading
 * the ids back from the built document (what actually changed) is the only
 * honest answer to "which scenes did THIS request author?".
 */
function authoredSourceSlides(before: Presentation, after: Presentation): Set<string> {
  return changedSourceSlideIds(before, after);
}

/**
 * Composition critiques for every slide carrying a source scene. Findings on
 * slides this request authored are fixable defects; findings on older scenes
 * are advisory context only — rewriting someone's earlier slide to satisfy a
 * heuristic would violate "edit only what the request asks for".
 */
function collectSceneFindings(
  doc: Presentation,
  authored: ReadonlySet<string>,
): { authored: string[]; advisory: string[] } {
  const out: { authored: string[]; advisory: string[] } = { authored: [], advisory: [] };
  const themeTokens = {
    ...(findTheme(doc.theme?.name)?.tokens ?? {}),
    ...(doc.theme?.tokens ?? {}),
  };
  doc.slides.forEach((slide, i) => {
    if (!slide.source || (!slide.source.html && !slide.source.css)) return;
    const review = inspectDesignComposition(
      { html: slide.source.html, css: slide.source.css, js: slide.source.js },
      null,
      { themeTokens, slideBackgroundFill: slide.background?.fill },
    );
    for (const c of review.critiques) {
      const line = `slide ${i + 1}${slide.name ? ` “${slide.name}”` : ''}: ${c}`;
      if (authored.has(slide.id)) out.authored.push(line);
      else out.advisory.push(line);
    }
  });

  // Deck-level variety: scenes are authored freely, so their layout family is
  // read from the markup. A run of identical neighbours is a defect on the
  // slides THIS request authored and advisory context everywhere else — the
  // same ownership rule as per-slide composition findings.
  const layouts = doc.slides.map((s) => (s.source ? sceneLayoutSignature(s.source.html, s.source.css) : ''));
  for (const finding of checkDeckVariety(layouts)) {
    const slide = doc.slides[finding.slideIndex];
    const line = `slide ${finding.slideIndex + 1}${slide?.name ? ` “${slide.name}”` : ''}: ${finding.message}`;
    if (slide && authored.has(slide.id)) out.authored.push(line);
    else out.advisory.push(line);
  }
  return out;
}

/**
 * The Creative Director stage, resolved deterministically once per request.
 * Resolves palette, typography, narrative arc, and non-repeating slide
 * compositions in <1ms without spending a blocking pre-generation LLM leg.
 */
async function resolveDeckDirection(args: {
  intent: string;
  doc: Presentation;
  model?: string;
  budget: AgentBudget;
  requirements?: string[];
  slidePlan?: string[];
}): Promise<CreativeDirectionResult> {
  const canUseModel =
    process.env.NODE_ENV !== 'test' &&
    args.budget.remainingMs() > 35_000 &&
    args.budget.canStartLeg();
  return resolveCreativeDirection({
    intent: args.intent,
    doc: args.doc,
    requirements: args.requirements,
    slidePlan: args.slidePlan,
    canStartLeg: () => canUseModel && args.budget.canStartLeg(),
    ...(canUseModel
      ? {
          run: async ({ systemPrompt, userPrompt }) => {
            const { response } = await runAgentTurn(
              systemPrompt,
              userPrompt,
              undefined,
              undefined,
              3000,
              {
                parse: (raw) => raw,
                ...(args.model ? { model: args.model } : {}),
                timeoutMs: args.budget.timeoutMsFor(16_000),
                signal: args.budget.signal,
                noRetry: true,
                maxAttempts: 2,
                maxRetries: 0,
              },
            );
            return response;
          },
        }
      : {}),
  });
}

async function loadOwned(supabase: ReturnType<typeof createServerSupabaseClient>, id: string, userId: string) {
  const { data } = await supabase
    .from('presentations')
    .select('id,title,document,theme,version')
    .eq('id', id)
    .eq('creator_id', userId)
    .maybeSingle();
  return data as null | { id: string; title: string; document: unknown; theme: unknown; version: number };
}

/**
 * Build the scoped model context defensively. The context digester walks
 * stored slide/element state; a document that passed the schema but carries
 * an unexpected shape must yield a clear 422, not escape as a 500 before the
 * route's main try block.
 */
function buildContext(
  doc: Presentation,
  slideId: string,
  elementIds: string[],
  requestId: string,
  options?: { includeSlideSources?: boolean },
): { ctx: ReturnType<typeof buildAgentContext> } | { response: NextResponse } {
  try {
    return { ctx: buildAgentContext(doc, { slideId: slideId || null, elementIds }, options) };
  } catch (error) {
    console.error(
      `[presentations/agent] requestId=${requestId} context build failed presentation=${doc.id}:`,
      error instanceof Error ? error.stack ?? error.message : error,
    );
    return {
      response: errorResponse(
        422,
        'The selected slide could not be read for AI editing. Nothing was changed — reopen the presentation and try again.',
        'invalid_stored_document',
        requestId,
      ),
    };
  }
}

/**
 * Everything a commit needs to reconcile itself if the row moves underneath
 * it: the document the result was derived from (the merge base), the
 * operations that produced it, and how to re-run them. Absent for callers
 * that cannot rebase — those keep the strict fence (stale ⇒ 409, no write).
 */
interface CommitRebase {
  /** The document this request read — the common ancestor of any rebase. */
  base: Presentation;
  /** The operations that produced the document being committed. */
  ops: AgentOp[];
  /** Slide ops resolve against when a `slideRef` has no id yet. */
  defaultSlideId: string;
  destructive: boolean;
  /** Server-verified uploaded visual assets, so rebase never drops uploaded images. */
  resolvedAssets?: ReadonlyMap<string, ResolvedUploadedAsset>;
}

/** Bounded rebase attempts after a compare-and-swap miss. Never a blind loop. */
const MAX_COMMIT_REBASES = 2;

/** Slides that differ between two revisions: edited, added, or removed. */
function divergedSlides(a: Presentation, b: Presentation): Set<string> {
  const out = new Set<string>();
  const bById = new Map(b.slides.map((s) => [s.id, s]));
  for (const s of a.slides) {
    const t = bById.get(s.id);
    if (!t || fingerprint(s) !== fingerprint(t)) out.add(s.id);
  }
  for (const s of b.slides) {
    if (!a.slides.some((x) => x.id === s.id)) out.add(s.id);
  }
  return out;
}

/**
 * Deck-scoped operations and the exact document field each one writes. Two
 * writers touching *different* deck fields (or a deck field and a slide) are
 * independent and rebase cleanly; only a collision on the SAME field is a
 * conflict.
 */
const DECK_OP_FIELDS: Partial<Record<AgentOp['op'], readonly string[]>> = {
  apply_theme: ['theme'],
  update_theme: ['theme'],
  update_title: ['title'],
  set_deck_story: ['story'],
};

/** Extract a bounded, unannotated CSS color token from palette entries like "#0B1020 (bg)". */
function extractSafeCssColor(raw?: string): string | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed) return null;
  const hex = /#(?:[0-9a-f]{3,8})\b/i.exec(trimmed);
  if (hex) return hex[0];
  const fn = /^(?:rgb|rgba|hsl|hsla)\([^)]{1,32}\)$/i.exec(trimmed);
  if (fn && fn[0].length <= 40) return fn[0];
  const named = /^([a-z]{3,24})\b/i.exec(trimmed);
  if (named && trimmed.length <= 40 && !/[;{}]/.test(trimmed)) return named[1].toLowerCase();
  return null;
}

/**
 * True when re-running this batch on `latest` could destroy someone else's
 * work: a slide the batch rewrote that also changed underneath, or a
 * deck-level field the batch writes that changed underneath. Independent
 * changes (other slides, other fields) are NOT overlapping — they rebase.
 */
function rebaseOverlaps(
  rebase: CommitRebase,
  derivedFrom: Presentation,
  pending: Presentation,
  latest: Presentation,
): boolean {
  const ours = divergedSlides(derivedFrom, pending);
  const theirs = divergedSlides(derivedFrom, latest);
  for (const id of ours) if (theirs.has(id)) return true;
  for (const op of rebase.ops) {
    const fields = DECK_OP_FIELDS[op.op];
    if (!fields) continue;
    for (const field of fields) {
      const a = (derivedFrom as unknown as Record<string, unknown>)[field];
      const b = (latest as unknown as Record<string, unknown>)[field];
      if (fingerprint(a) !== fingerprint(b)) return true;
    }
  }
  return false;
}

/**
 * Version-history checkpoint for a committed document. Secondary to the deck
 * itself: a failed checkpoint is logged (with detail enough to repair it),
 * never allowed to turn a successful save into an error the user would retry
 * into a version conflict.
 */
async function insertCheckpoint(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  id: string,
  version: number,
  label: string,
  snapshot: Presentation,
): Promise<void> {
  try {
    const { error } = await supabase.from('presentation_versions').insert({
      presentation_id: id,
      version,
      label: label.slice(0, 200),
      snapshot,
    });
    if (error) {
      console.warn(
        `[presentations/agent] checkpoint insert failed presentation=${id} version=${version} code=${error.code ?? 'unknown'}: ${error.message ?? 'unknown error'}`,
      );
    }
  } catch (error) {
    console.warn(
      `[presentations/agent] checkpoint insert threw presentation=${id} version=${version}:`,
      error instanceof Error ? error.message : error,
    );
  }
}

/**
 * Commit a document with a version fence, reconciling instead of discarding
 * when the fence is refused.
 *
 * The update only lands while the row is still at `expectedVersion` — a
 * worker that outlived its lock (or lost a race) can never overwrite a newer
 * version, even one committed after this request's lock expired. When the row
 * HAS moved, rather than failing the whole AI transaction the commit re-reads
 * the latest state and, within a bounded budget:
 *
 *   1. version-only move (the document is byte-identical) → re-fence and
 *      commit the same result — the deterministic autosave-echo collision;
 *   2. independent changes (nothing this batch rewrote also changed) →
 *      re-run the same operations against the latest document (no model
 *      re-call) and commit the reconciled result — both sides survive;
 *   3. overlapping changes → StaleVersionError ⇒ 409 with nothing written;
 *      the client merges or asks the user. Never a blind repeat, never an
 *      overwrite of either side.
 */
async function saveDocument(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  id: string,
  userId: string,
  doc: Presentation,
  label: string,
  expectedVersion: number,
  rebase?: CommitRebase,
): Promise<{ version: number; document: Presentation }> {
  let pending = doc;
  let expected = expectedVersion;
  let derivedFrom: Presentation | null = rebase ? rebase.base : null;

  for (let attempt = 0; ; attempt += 1) {
    const nextVersion = expected + 1;
    const { data, error } = await supabase
      .from('presentations')
      .update({ document: pending, theme: pending.theme, title: pending.title, version: nextVersion })
      .eq('id', id)
      .eq('creator_id', userId)
      .eq('version', expected)
      .select('version');
    if (error) throw new PresentationSaveError(error);
    if (data && data.length > 0) {
      await insertCheckpoint(supabase, id, nextVersion, label, pending);
      return { version: nextVersion, document: pending };
    }

    // The row moved: the fence refused the write. Reconcile or report —
    // never overwrite, never loop without a bound.
    if (!rebase || !derivedFrom || attempt >= MAX_COMMIT_REBASES) {
      throw new StaleVersionError(expected);
    }
    const { data: latestRow, error: readError } = await supabase
      .from('presentations')
      .select('document,version')
      .eq('id', id)
      .eq('creator_id', userId)
      .maybeSingle();
    if (readError) throw new PresentationSaveError(readError);
    if (!latestRow || typeof latestRow.version !== 'number') throw new StaleVersionError(expected);

    let latestDoc: Presentation;
    try {
      latestDoc = migratePresentation(latestRow.document);
    } catch {
      // Stored document unreadable: reconciliation is impossible, so report
      // the conflict and let the client re-read (it will get a clean 422).
      throw new StaleVersionError(latestRow.version);
    }

    // 1. Version-only move — the exact document this commit was built from is
    //    still what is stored (an echo autosave, a restore of the same state).
    //    Re-fence at the new version and commit the same result.
    if (fingerprint(latestDoc) === fingerprint(derivedFrom)) {
      expected = latestRow.version;
      continue;
    }

    // 2/3. The document changed. The overlap check decides between a rebase
    //      and a conflict — both sides' data stays intact either way.
    if (rebaseOverlaps(rebase, derivedFrom, pending, latestDoc)) {
      throw new StaleVersionError(latestRow.version);
    }
    const rebased = runPipeline(latestDoc, rebase.ops, rebase.defaultSlideId, rebase.destructive, {
      resolvedAssets: rebase.resolvedAssets,
    });
    // A re-run that now demands a preview (or fails validation) changes the
    // commit policy: report the conflict instead of guessing.
    if (!rebased.ok || rebased.needsPreview) throw new StaleVersionError(latestRow.version);

    pending = rebased.document;
    derivedFrom = latestDoc;
    expected = latestRow.version;
  }
}

export async function POST(req: NextRequest) {
  const requestId = newRequestId();
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-agent', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return errorResponse(400, 'Invalid request.', 'invalid_request', requestId);
  }
  const { presentationId, action, intent, slideId, selection, operations, label, history, renderProblems, context: fileContext, theme: requestedThemeRaw, includeStudio4 } = parsed.data;
  // Model selection: an explicit model must be one this account can run (400
  // otherwise — never silently substituted); absent → the saved "presentation"
  // preference; no preference → the curated default agent model.
  // The config loader is designed to degrade to empty config; this boundary
  // covers an unexpected failure in provider/model catalogs so it cannot turn
  // into an opaque 500 before the main error handler is even entered.
  let modelSelection: Awaited<ReturnType<typeof resolveRequestModel>>;
  try {
    modelSelection = await resolveRequestModel({ feature: 'presentation', requested: parsed.data.model });
  } catch (error) {
    console.error(
      `[presentations/agent] requestId=${requestId} model selection failed:`,
      error instanceof Error ? error.stack ?? error.message : error,
    );
    return errorResponse(
      503,
      'Model selection is temporarily unavailable. Try again in a moment.',
      'database_unavailable',
      requestId,
      { retryable: true },
    );
  }
  if (modelSelection.error) {
    return errorResponse(
      modelSelection.error.status,
      modelSelection.error.message,
      'invalid_request',
      requestId,
    );
  }
  const model = modelSelection.model ?? DEFAULT_AGENT_MODEL;

  const owner = acquireLock(presentationId);
  if (!owner) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: 'An AI transaction is already running for this presentation. Wait for it to finish.' }] },
      { status: 409 },
    );
  }
  // The execution budget starts with the agent operation. It aborts on
  // deadline expiry or client disconnect; every model leg below receives the
  // remaining time and the shared signal.
  const budget = createAgentBudget(
    AGENT_REQUEST_TIMEOUT_MS,
    (req as { signal?: AbortSignal }).signal,
  );
  let streamOwnsCleanup = false;
  try {
    const supabase = createServerSupabaseClient();
    const row = await loadOwned(supabase, presentationId, auth.user.id);
    if (!row) return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Not found.' }] }, { status: 404 });
    // Fencing base: the version this request read. commitResult refuses to
    // persist unless the row is still here, so a stale worker can never
    // overwrite a newer transaction — even one that committed after this
    // request's lock expired.
    const baseVersion = row.version;

    let doc: Presentation;
    try {
      doc = migratePresentation(row.document);
    } catch (error) {
      // Corrupt/unsupported stored data is a client-visible data problem, not
      // a server crash. It must never masquerade as an opaque 500: the user
      // gets a stable code and the correlation id, the server gets the detail.
      console.error(
        `[presentations/agent] requestId=${requestId} stored document rejected presentation=${presentationId}:`,
        error instanceof Error ? error.message : error,
      );
      return errorResponse(
        422,
        'This presentation’s stored document could not be read by the current editor. Nothing was changed — reopen the deck or restore a previous version.',
        'invalid_stored_document',
        requestId,
      );
    }

    const defaultSlideId = slideId ?? doc.slides[0]?.id ?? '';
    const elementIds = selection?.elementIds ?? [];

    // ── attached reference files (additive + verified visual assets) ──────
    // Bounded, cited context + table recovery + signed visual asset allowlist
    // built once per request from the R1 File System.
    const referenceBundle = fileContext?.fileIds.length
      ? await buildReferenceContextBundle(supabase, auth.user.id, {
          fileIds: fileContext.fileIds,
          taskQuery: fileContext.taskQuery ?? intent ?? '',
        })
      : {
          promptSection: '',
          sources: [],
          tables: [],
          visualAssets: [],
          warnings: [],
          fileIds: [],
        };
    const referenceSection = referenceBundle.promptSection;
    const resolvedAssets = new Map<string, ResolvedUploadedAsset>(
      referenceBundle.visualAssets.map((a) => [a.assetId, a]),
    );
    const allowedAssetIds = new Set(resolvedAssets.keys());

    // ── discuss: the agent talks. No operations, no persistence, no history.
    // Execution always goes back through `plan`, so nothing can mutate here.
    if (action === 'discuss') {
      if (!intent) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Say what you would like to change.' }] }, { status: 400 });
      }
      const built = buildContext(doc, defaultSlideId, elementIds, requestId);
      if ('response' in built) return built.response;
      const ctx = built.ctx;
      try {
        if (!budget.canStartLeg()) return budget.timedOut() ? timeoutResponse() : cancelledResponse();
        const { response } = await runAgentTurn(
          buildDiscussionSystemPrompt(buildAgentSystemPrompt()),
          buildDiscussionUserPrompt(intent, ctx, history ?? [], referenceSection),
          undefined,
          undefined,
          2000,
          { parse: parseAgentDiscussion, retryHint: 'DISCUSSION MODE: reply with {"reply","proposal","needsInput"} only.', model, timeoutMs: budget.timeoutMsFor(120000), signal: budget.signal },
        );
        return NextResponse.json({ status: 'discuss' as const, ...parseAgentDiscussion(response) });
      } catch (e) {
        if (e instanceof AgentError) {
          return mapAgentError(e, budget, requestId);
        }
        if (e instanceof Error && /Invalid agent discussion/.test(e.message)) {
          return errorResponse(502, e.message, 'agent_bad_response', requestId, { retryable: true });
        }
        throw e;
      }
    }

    if (action === 'plan' || action === 'design') {
      if (!intent) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Describe what you want the agent to do.' }] }, { status: 400 });
      }

      // ── mode routing (M11 + Presentation Architect) ───────────────────────
      const requestedTheme = findTheme(requestedThemeRaw);
      const workingDoc: Presentation = requestedTheme
        ? {
            ...doc,
            theme: {
              name: requestedTheme.name,
              variant: requestedTheme.variant,
              tokens: { ...requestedTheme.tokens },
              fontPair: { ...requestedTheme.fontPair },
            },
          }
        : doc;
      const multiSlideEdit = isMultiSlideEditRequest(intent);
      const built = buildContext(workingDoc, defaultSlideId, elementIds, requestId, {
        includeSlideSources: multiSlideEdit,
      });
      if ('response' in built) return built.response;
      const ctx0 = built.ctx;
      const routing = action === 'design' && !multiSlideEdit
        ? { route: 'design' as const, reason: 'design mode requested explicitly' }
        : detectDesignIntent(intent, elementIds.length > 0, {
            existingSlideCount: workingDoc.slides.length,
            hasReferenceFiles: referenceBundle.fileIds.length > 0,
          });

      if (routing.route === 'design') {
        if (referenceBundle.fileIds.length > 0) {
          await linkPresentationSourceFiles(supabase, auth.user.id, presentationId, referenceBundle.fileIds);
        }
        return await generateDesign({
          supabase, presentationId, userId: auth.user.id, doc: workingDoc, intent,
          slideId: defaultSlideId, ctx: ctx0, label: label ?? intent.slice(0, 120), model,
          renderProblems, budget, baseVersion, referenceSection, resolvedAssets,
        });
      }

      // ── Architecture Planning Layer (Intent → Blueprint → Direction) ──────
      const isDeckGeneration = isDeckCreationRequest(
        intent,
        workingDoc.slides.length,
        referenceBundle.fileIds.length > 0,
      );
      const explicitRequested = Math.min(20, requestedSlideCount(intent));
      const requested = isDeckGeneration
        ? explicitRequested > 0
          ? explicitRequested
          : inferDesiredSlideCount(intent, referenceBundle, workingDoc.slides.length)
        : explicitRequested;

      const preStudio4Augment = buildStudio4AgentPromptAugmentation({
        requestedThemeName: requestedTheme?.name,
        doc: workingDoc,
        compact: true,
      });

      let blueprint: PresentationBlueprint | undefined;
      let architectSource: 'llm' | 'deterministic' = 'deterministic';
      if (isDeckGeneration && requested >= 2) {
        const planned = await planPresentationBlueprint({
          intent,
          doc: workingDoc,
          sourceBundle: referenceBundle,
          requestedThemeName: requestedTheme?.name,
          desiredSlideCount: requested,
          model,
          signal: budget.signal,
          timeoutMs: budget.timeoutMsFor(budget.remainingMs() > 50_000 ? 35_000 : 24_000),
          studio4ThemePrompt: preStudio4Augment.promptSection,
        });
        blueprint = planned.blueprint;
        architectSource = planned.source;
      }

      const enhanced = {
        spec: buildFallbackSpec(intent, workingDoc),
        enhanced: architectSource === 'llm',
      };
      if (blueprint) {
        enhanced.spec.slidePlan = blueprint.slides.map(
          (s) => `slide ${s.slideNumber}: ${s.title} — ${s.layoutFamily}`,
        );
      }
      const ctx = ctx0;
      const requirements = extractRequirements(intent);

      // ── creative direction (deck level) ────────────────────────────────
      const directionResult = blueprint
        ? { direction: blueprintToCreativeDirection(blueprint), source: architectSource === 'llm' ? ('model' as const) : ('fallback' as const) }
        : await resolveDeckDirection({
            intent,
            doc: workingDoc,
            model,
            budget,
            requirements,
            slidePlan: enhanced.spec.slidePlan,
          });
      const creativeDirection = renderCreativeDirection(directionResult.direction);

      const tokenBudget =
        requested > 2
          ? Math.min(32000, 5000 + requested * 3200)
          : multiSlideEdit
            ? 24000
            : 8000;
      const isSharded = requested >= 5;
      const studio4Augment = buildStudio4AgentPromptAugmentation({
        requestedThemeName: requestedTheme?.name,
        doc: workingDoc,
        blueprint,
        compact: isSharded,
      });
      const systemPrompt = isSharded ? buildShardSystemPrompt() : buildAgentSystemPrompt();
      const canFastRouteGemini =
        !modelSelection.optionKey || modelSelection.optionKey.startsWith('gemini|');
      const deckModel = isSharded && canFastRouteGemini ? resolveFastDeckModel(model) : model;
      const hasExistingSlide = workingDoc.slides.length > 0 && Boolean(defaultSlideId);
      const wantsStream = parsed.data.stream === true && requested >= 2;
      const planLabel = label ?? intent.slice(0, 120);
      const retryShards = process.env.NODE_ENV !== 'test';

      if (referenceBundle.fileIds.length > 0) {
        await linkPresentationSourceFiles(supabase, auth.user.id, presentationId, referenceBundle.fileIds);
      }

      if (!budget.canStartLeg()) return budget.timedOut() ? timeoutResponse() : cancelledResponse();

      if (wantsStream) {
        let cleanedUp = false;
        let closed = false;
        const releaseResources = () => {
          if (cleanedUp) return;
          cleanedUp = true;
          budget.dispose();
          releaseLock(presentationId, owner);
        };

        const stream = new ReadableStream<Uint8Array>({
          async start(controller) {
            const emit = (event: AgentStreamEvent) => {
              if (closed) return;
              try {
                controller.enqueue(encodeNdjsonLine(event));
              } catch {
                closed = true;
              }
            };

            try {
              const heroAsset = referenceBundle.visualAssets[0];
              const instantCoverOps = buildInstantCoverOperations({
                intent: enhanced.spec.intent,
                title: blueprint?.deckTitle || workingDoc.title,
                ...(requestedTheme ? { themeName: requestedTheme.name } : {}),
                hasExistingSlide,
                defaultSlideId,
                totalSlides: requested,
                direction: directionResult.direction,
                ...(heroAsset ? { heroAssetId: heroAsset.assetId, heroAssetLabel: heroAsset.fileName } : {}),
              });
              const draftPipe = runPipeline(workingDoc, instantCoverOps, defaultSlideId, false, { resolvedAssets });
              if (draftPipe.ok) {
                emit({
                  type: 'draft',
                  phase: 'planning',
                  document: draftPipe.document,
                  completedSlides: 1,
                  totalSlides: requested,
                  detail: blueprint
                    ? `Planned ${requested} slides · previewing Slide 1`
                    : `Previewing slide 1 of ${requested}`,
                });
              }

              const generated = await runParallelDeckGeneration({
                systemPrompt,
                intent: enhanced.spec.intent,
                ctx,
                executionSpec: renderExecutionSpec(enhanced.spec, creativeDirection),
                referenceSection,
                studio4ThemeSection: `${studio4Augment.promptSection}\n\n${studio4Augment.motionSchemaHint}`,
                blueprint,
                allowedAssetIds,
                requestedSlides: requested,
                defaultSlideId,
                hasExistingSlide,
                tokenBudget,
                model: deckModel,
                budget,
                direction: directionResult.direction,
                slidePlan: enhanced.spec.slidePlan,
                ...(requestedTheme ? { themeName: requestedTheme.name } : {}),
                retryOnDefect: retryShards,
                onShardComplete: ({ completedShards, totalSlides, shard, usedFallback }) => {
                  const hasShard0 = completedShards.some((s) => s.shardIndex === 0);
                  const previewShards = hasShard0
                    ? completedShards
                    : [
                        { shardIndex: 0, startSlide: 1, endSlide: 1, operations: instantCoverOps, destructive: false },
                        ...completedShards,
                      ];
                  const mergedPreview = mergeShardOperations(previewShards, totalSlides, hasExistingSlide, defaultSlideId);
                  const partialPipe = runPipeline(workingDoc, mergedPreview.operations, defaultSlideId, false, { resolvedAssets });
                  if (partialPipe.ok) {
                    emit({
                      type: 'progress',
                      phase: 'editing',
                      document: partialPipe.document,
                      completedSlides: partialPipe.document.slides.length,
                      totalSlides,
                      shardIndex: shard.shardIndex,
                      usedFallback,
                      detail: `${partialPipe.document.slides.length} of ${totalSlides} slides ready`,
                    });
                  }
                },
              });

              const finalRes = await finalizePlanGeneration({
                supabase,
                presentationId,
                userId: auth.user.id,
                doc: workingDoc,
                persistBaseDoc: doc,
                intent,
                defaultSlideId,
                label: planLabel,
                baseVersion,
                enhanced: enhanced.enhanced,
                requirements,
                referenceSection,
                requested,
                isDeckGeneration,
                blueprint,
                requestedThemeName: requestedTheme?.name,
                includeStudio4,
                resolvedAssets,
                modelOps: generated.operations,
                modelDestructive: generated.destructive,
                fallbackShards: generated.fallbackShards,
                model,
                budget,
              });
              const payload = ((await finalRes.json().catch(() => null)) ?? {}) as Record<string, unknown>;
              emit({ type: finalRes.ok ? 'done' : 'error', status: finalRes.status, payload });
            } catch (err) {
              const errRes = mapRouteException(err, budget, requestId);
              const errPayload = ((await errRes.json().catch(() => null)) ?? {}) as Record<string, unknown>;
              emit({ type: 'error', status: errRes.status, payload: errPayload });
            } finally {
              releaseResources();
              if (!closed) {
                closed = true;
                try {
                  controller.close();
                } catch {
                  /* stream already closed */
                }
              }
            }
          },
          cancel() {
            closed = true;
            releaseResources();
          },
        });

        streamOwnsCleanup = true;
        return new Response(stream, {
          status: 200,
          headers: {
            'Content-Type': AGENT_STREAM_CONTENT_TYPE,
            'Cache-Control': 'no-cache, no-transform',
            'X-Accel-Buffering': 'no',
            'X-Request-Id': requestId,
          },
        });
      }

      let modelOps;
      let modelDestructive = false;
      let fallbackShards: number[] = [];
      try {
        const generated = await runParallelDeckGeneration({
          systemPrompt,
          intent: enhanced.spec.intent,
          ctx,
          executionSpec: blueprint
            ? `${renderExecutionSpec(enhanced.spec, creativeDirection)}\n\n${renderBlueprintForPrompt(blueprint)}`
            : renderExecutionSpec(enhanced.spec, creativeDirection),
          referenceSection,
          studio4ThemeSection: `${studio4Augment.promptSection}\n\n${studio4Augment.motionSchemaHint}`,
          blueprint,
          allowedAssetIds,
          requestedSlides: requested,
          defaultSlideId,
          hasExistingSlide,
          tokenBudget,
          model: deckModel,
          budget,
          direction: directionResult.direction,
          slidePlan: enhanced.spec.slidePlan,
          ...(requestedTheme ? { themeName: requestedTheme.name } : {}),
          retryOnDefect: retryShards,
        });
        modelOps = generated.operations;
        modelDestructive = generated.destructive;
        fallbackShards = generated.fallbackShards;
      } catch (e) {
        if (e instanceof AgentError) {
          return mapAgentError(e, budget, requestId);
        }
        throw e;
      }
      return await finalizePlanGeneration({
        supabase,
        presentationId,
        userId: auth.user.id,
        doc: workingDoc,
        persistBaseDoc: doc,
        intent,
        defaultSlideId,
        label: planLabel,
        baseVersion,
        enhanced: enhanced.enhanced,
        requirements,
        referenceSection,
        requested,
        isDeckGeneration,
        blueprint,
        requestedThemeName: requestedTheme?.name,
        includeStudio4,
        resolvedAssets,
        modelOps,
        modelDestructive,
        fallbackShards,
        model,
        budget,
      });
    }

    // action === 'apply': client sends back preview ops; NEVER trust them —
    // re-validate every op from scratch and re-verify any referenced uploaded assets.
    if (!operations || operations.length === 0) {
      return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'No operations to apply.' }] }, { status: 400 });
    }
    const clean: Parameters<typeof runPipeline>[1] = [];
    const errors: { index: number; op: string; message: string }[] = [];
    operations.forEach((raw, i) => {
      let validatedOp: AgentOp;
      try {
        validatedOp = parseAgentOp(raw);
      } catch (e) {
        errors.push({
          index: i,
          op: (raw as { op?: string })?.op ?? '?',
          message: e instanceof Error ? e.message : 'invalid op',
        });
        return;
      }
      try {
        assertNoDangerousMarkup(validatedOp, `operations[${i}]`);
        clean.push(validatedOp);
      } catch (e) {
        errors.push({ index: i, op: validatedOp.op, message: e instanceof Error ? e.message : 'rejected' });
      }
    });
    if (errors.length > 0) {
      return NextResponse.json({ status: 'error', errors }, { status: 422 });
    }
    const referencedAssetIds = collectReferencedAssetIds(clean);
    const applyResolvedAssets = new Map<string, ResolvedUploadedAsset>(resolvedAssets);
    if (referencedAssetIds.length > 0) {
      const owned = await resolveOwnedImageAssets(supabase, auth.user.id, referencedAssetIds);
      for (const [id, asset] of owned) applyResolvedAssets.set(id, asset);
    }
    const result = runPipeline(doc, clean, defaultSlideId, false, { resolvedAssets: applyResolvedAssets });
    if (!result.ok) {
      return NextResponse.json({ status: 'error', errors: result.errors }, { status: conflictStatus(result.errors) });
    }
    const contrastedApply: PipelineSuccess = {
      ...result,
      document: enforceDocumentContrast(result.document, findTheme(result.document.theme?.name)?.tokens),
    };
    if (budget.signal.aborted) {
      return budget.timedOut() ? timeoutResponse() : cancelledResponse();
    }
    return await commitResult(supabase, presentationId, auth.user.id, contrastedApply, label ?? 'AI edit', baseVersion, undefined, {
      base: doc,
      ops: clean,
      defaultSlideId,
      destructive: false,
      resolvedAssets: applyResolvedAssets,
    });
  } catch (e) {
    // Fencing: the row moved underneath this worker — report, never overwrite.
    if (e instanceof StaleVersionError) return staleResponse();
    // A client disconnect / deadline abort is not a server fault. Before this
    // boundary existed, the abort error escaped as an opaque 500.
    if (budget.signal.aborted || isAbortError(e)) {
      return budget.timedOut() ? timeoutResponse() : cancelledResponse();
    }
    return failureResponse(e, requestId);
  } finally {
    if (!streamOwnsCleanup) {
      budget.dispose();
      releaseLock(presentationId, owner);
    }
  }
}

/**
 * Design generation mode (M11).
 *
 * PLAN → GENERATE → INSPECT → (REFINE) → COMMIT
 *
 * The whole path is bounded and fail-safe: one planning call, one generation
 * call per attempt, at most MAX_DESIGN_REFINE extra attempts, and every
 * artifact is sanitized + inspected before it can touch the document. A failed
 * attempt never destroys the previous design — the deck simply keeps what it
 * had, which is also the "first valid design is preserved" rule.
 */
const MAX_DESIGN_REFINE = 1;
const MAX_DESIGN_ATTEMPTS = 1 + MAX_DESIGN_REFINE;

async function generateDesign(args: {
  supabase: ReturnType<typeof createServerSupabaseClient>;
  presentationId: string;
  userId: string;
  doc: Presentation;
  intent: string;
  slideId: string;
  ctx: ReturnType<typeof buildAgentContext>;
  label: string;
  /** The model the user picked; used for planning, generation and refinement. */
  model?: string;
  /** Problems measured on the previous design once it actually rendered. */
  renderProblems?: string[];
  budget: AgentBudget;
  /** Row version read at request start — the commit fence. */
  baseVersion: number;
  /** Attached reference-file context section (additive; '' when none). */
  referenceSection?: string;
  /** Server-verified uploaded visual assets. */
  resolvedAssets?: ReadonlyMap<string, ResolvedUploadedAsset>;
}) {
  const { supabase, presentationId, userId, doc, intent, slideId, ctx, label, model, renderProblems, budget, baseVersion, referenceSection, resolvedAssets } = args;
  const slideIndex = doc.slides.findIndex((s) => s.id === slideId) + 1;
  // Requirements for this path: deterministic, verbatim — minus slide-count
  // asks, which are deck-level and cannot be judged from a single design.
  const requirements = extractRequirements(intent).filter(
    (r) => parseSlideCount(r) < 1,
  );
  // The slide's existing CANONICAL source — not a separate design element. The
  // agent is handed what is already on the slide so it edits the same artifact
  // a human edits in Coding Mode instead of rebuilding an unrelated slide.
  const previous = doc.slides.find((s) => s.id === slideId)?.source ?? null;

  // ── creative direction (deck level) ────────────────────────────────────
  // Even a single-slide design belongs to a deck: the direction fixes the
  // palette, type pairing, concept and motion, and the neighbouring slides tell
  // this one which composition NOT to reuse. Resolved once, before planning, so
  // every attempt designs to the same direction.
  const directionResult = await resolveDeckDirection({
    intent,
    doc,
    model,
    budget,
    requirements,
  });
  const directionText = renderCreativeDirection(directionResult.direction);
  const slideIndexInDeck = doc.slides.findIndex((s) => s.id === slideId);
  const neighbourCompositions = [doc.slides[slideIndexInDeck - 1], doc.slides[slideIndexInDeck + 1]]
    .filter((s): s is NonNullable<typeof s> => Boolean(s?.source))
    .map((s) => compositionForLayout(sceneLayoutSignature(s.source!.html, s.source!.css)))
    .filter((c) => c.length > 0);

  let brief = '';
  const restyle = isRestyleIntent(intent, Boolean(previous));
  if (!restyle && process.env.NODE_ENV !== 'test' && budget.remainingMs() > 35_000 && budget.canStartLeg()) {
    try {
      const planned = await planDesign(
        intent,
        async ({ systemPrompt, userPrompt }) => {
          const { response } = await runAgentTurn(
            systemPrompt,
            userPrompt,
            undefined,
            undefined,
            2400,
            {
              parse: (raw) => raw,
              ...(model ? { model } : {}),
              timeoutMs: budget.timeoutMsFor(16_000),
              signal: budget.signal,
              noRetry: true,
              maxAttempts: 2,
              maxRetries: 0,
            },
          );
          return response;
        },
        slideIndex || undefined,
        doc.slides.length,
        requirements,
        directionText,
        neighbourCompositions,
      );
      brief = renderDesignBrief(planned);
    } catch {
      brief = '';
    }
  }

  let problems: string[] = [];
  // A style/motion/typography request edits the existing scene in place (the
  // agent is shown the real code at readable size); anything else is a full
  // replacement and shows the compact summary of what is there now.
  const prevCaps = restyle ? { html: 2500, css: 4000, js: 2000 } : { html: 600, css: 400, js: 300 };
  let previousDesign = previous
    ? [
        previous.html ? `current html:\n${previous.html.slice(0, prevCaps.html)}` : '',
        previous.css ? `current css:\n${previous.css.slice(0, prevCaps.css)}` : '',
        previous.js ? `current js:\n${previous.js.slice(0, prevCaps.js)}` : '',
      ]
        .filter(Boolean)
        .join('\n\n')
    : '';
  let lastError = 'The design could not be generated.';
  // Last fully-validated design, retained so a budget expiry still ships
  // proven work instead of discarding it (commit policy: validated work is
  // preserved; only unvalidated drafts are dropped).
  let lastGood: { result: PipelineSuccess; artifact: { summary: unknown; plan: DesignPlan; design: { html: string; css?: string; js?: string } }; ops: AgentOp[] } | null = null;

  for (let attempt = 0; attempt < MAX_DESIGN_ATTEMPTS; attempt += 1) {
    // No new attempt starts without time left; cancellation stops immediately.
    if (!budget.canStartLeg()) {
      lastError = budget.timedOut() ? AGENT_TIMEOUT_MESSAGE : 'The request was cancelled before the design was finished.';
      break;
    }
    let artifact;
    try {
      const { response } = await runAgentTurn(
        buildDesignSystemPrompt(),
        buildDesignUserPrompt({
          intent,
          brief,
          previous: attempt > 0 ? '' : previousDesign,
          restyle,
          problems,
          renderProblems,
          requirements,
          direction: directionText,
          neighbourCompositions,
          slideIndex: slideIndex || undefined,
          totalSlides: doc.slides.length,
          referenceSection,
        }),
        undefined,
        undefined,
        16000,
        {
          parse: parseDesignArtifact,
          retryHint: `DESIGN MODE: reply with {"plan":{...},"design":{"html","css","js"},"summary":[...]}. The design must fill the ${1280}x${720} slide and use no external resources. NEVER emit @import (no Google Fonts) — use system fonts only.`,
          ...(model ? { model } : {}),
          timeoutMs: budget.timeoutMsFor(120000),
          signal: budget.signal,
        },
      );
      artifact = response;
    } catch (e) {
      lastError = e instanceof AgentError ? e.message : String(e).slice(0, 200);
      // A malformed reply is worth one more try with the reason attached; permanent
      // auth/model/config errors, safety blocks, rate limits, timeouts, and aborts
      // must stop immediately without wasting quota or masking config bugs.
      if (
        e instanceof AgentError &&
        (e.code === 'safety' ||
          e.code === 'no_key' ||
          e.code === 'auth_error' ||
          e.code === 'invalid_model' ||
          e.code === 'invalid_request' ||
          e.code === 'rate_limited' ||
          e.code === 'timeout')
      ) {
        if (!lastGood && e.code !== 'safety') {
          return mapAgentError(e, budget);
        }
        break;
      }
      if (budget.signal.aborted) break;
      problems = [`The previous reply was unusable: ${lastError}`];
      continue;
    }

    // Auto-repair: models emit `@import url(googlefonts…)` despite the prompt.
    // The sanitizer drops it anyway, so strip it before inspection — one font
    // line must not fail the whole slide when the rest is good.
    if (artifact.design?.css) {
      const stripped = stripBannedCssImports(artifact.design.css);
      if (stripped !== artifact.design.css) artifact.design.css = stripped;
    }

    // Format-before-inspect: the scene that gets inspected, reviewed and later
    // committed must be byte-identical. The same deterministic formatter that
    // runs on every agent code payload (translate.ts) lifts the model's
    // artifact here, so a compact JSON reply lands as readable, replay-stable
    // source instead of a one-line blob. Bounded the same way the op path is.
    if (artifact.design) {
      artifact.design = formatCodeWithinLimits(artifact.design, SLIDE_SOURCE_LIMITS);
    }

    const check = inspectDesign(artifact.design);
    if (!check.ok) {
      problems = check.problems;
      lastError = `Design inspection: ${check.problems[0]}`;
      continue;
    }

    // Visual quality is judged the same way a designer would judge it: does
    // this look like a designed slide, and does it honour the brief? Only
    // critical placeholder or document-prose defects trigger a second LLM turn;
    // minor heuristic critiques never force a slow retry when inspectDesign passed.
    const themeTokens = {
      ...(findTheme(doc.theme?.name)?.tokens ?? {}),
      ...(doc.theme?.tokens ?? {}),
    };
    const activeSlideBg = doc.slides.find((s) => s.id === slideId)?.background;
    const activeSlideFill =
      typeof activeSlideBg === 'string' ? activeSlideBg : activeSlideBg?.fill;
    const paletteBg = extractSafeCssColor(artifact.plan.palette[0]);
    const review = inspectDesignComposition(artifact.design, artifact.plan, {
      themeTokens,
      slideBackgroundFill: paletteBg ?? activeSlideFill,
    });
    const criticalCritiques = review.critiques.filter((c) =>
      /placeholder text|reads as a document|poor contrast|low contrast|overflow|clip|overlap|dense|no dominant|hierarchy/i.test(c),
    );
    if (criticalCritiques.length > 0 && attempt < MAX_DESIGN_ATTEMPTS - 1) {
      problems = criticalCritiques;
      lastError = `Design inspection: ${criticalCritiques[0]}`;
      continue;
    }

    // The generated design is committed as the slide's CANONICAL source. If the
    // deck had zero slides (`slideId === ''`), auto-create Slide 1 first.
    const needsNewSlide = !slideId || !doc.slides.some((s) => s.id === slideId);
    const ops: AgentOp[] = needsNewSlide
      ? [
          {
            op: 'create_slide',
            ref: 's1',
            name: artifact.plan.slidePurpose.slice(0, 60) || 'Slide 1',
          },
          {
            op: 'set_slide_source',
            slideRef: 's1',
            source: {
              html: artifact.design.html,
              css: artifact.design.css ?? '',
              js: artifact.design.js ?? '',
            },
            narrative: {
              purpose: artifact.plan.purpose,
              keyMessage: artifact.plan.slidePurpose,
              visualFocus: artifact.plan.dominantVisual,
            },
          },
          ...(paletteBg
            ? [{ op: 'set_slide_background' as const, slideRef: 's1', fill: paletteBg }]
            : []),
        ]
      : [
          {
            op: 'set_slide_source',
            slideId,
            source: {
              html: artifact.design.html,
              css: artifact.design.css ?? '',
              js: artifact.design.js ?? '',
            },
            narrative: {
              purpose: artifact.plan.purpose,
              keyMessage: artifact.plan.slidePurpose,
              visualFocus: artifact.plan.dominantVisual,
            },
          },
          ...(paletteBg
            ? [{ op: 'set_slide_background' as const, slideId, fill: paletteBg }]
            : []),
        ];
    const result = runPipeline(doc, ops, slideId, true, { resolvedAssets });
    if (!result.ok) {
      problems = [`The design could not be applied: ${result.errors[0]?.message ?? 'unknown'}`];
      lastError = problems[0];
      continue;
    }

    // Requirement verification before commit. A miss steers one more attempt
    // (bounded by MAX_DESIGN_ATTEMPTS); on the final attempt the best design
    // we have ships with the gap reported — a heuristic never takes a slide away.
    const reqCheck = inspectRequirements(result.document, requirements, { structuralOnly: true });
    const contrastedDoc = enforceDocumentContrast(
      result.document,
      findTheme(doc.theme?.name)?.tokens,
    );
    const contrastedResult =
      contrastedDoc === result.document ? result : { ...result, document: contrastedDoc };
    lastGood = { result: contrastedResult, artifact, ops };
    if (reqCheck.unmet.length > 0 && attempt < MAX_DESIGN_ATTEMPTS - 1) {
      problems = reqCheck.unmet;
      lastError = `Requirement check: ${reqCheck.unmet[0]}`;
      continue;
    }

    if (budget.signal.aborted) {
      // Validated work exists but the request was cancelled: never commit
      // unseen work — report, do not persist.
      return budget.timedOut() ? timeoutResponse() : cancelledResponse();
    }
    return await commitResult(supabase, presentationId, userId, contrastedResult, label, baseVersion, {
      mode: 'design',
      designSummary: artifact.summary,
      designPlan: artifact.plan,
      attempts: attempt + 1,
      requirements: { checked: reqCheck.checked, unmet: reqCheck.unmet },
    }, {
      base: doc,
      ops,
      defaultSlideId: slideId,
      destructive: true,
    });
  }

  // Budget expiry with a validated design in hand still ships it — the same
  // commit the loop would have made — instead of discarding proven work.
  // Cancellation, or expiry with nothing validated, saves nothing.
  if (budget.signal.aborted && !budget.timedOut()) return cancelledResponse();
  if (lastGood && budget.timedOut()) {
    const safeLastDoc = enforceDocumentContrast(
      lastGood.result.document,
      findTheme(doc.theme?.name)?.tokens,
    );
    const safeLastResult =
      safeLastDoc === lastGood.result.document
        ? lastGood.result
        : { ...lastGood.result, document: safeLastDoc };
    return await commitResult(supabase, presentationId, userId, safeLastResult, label, baseVersion, {
      mode: 'design',
      designSummary: lastGood.artifact.summary,
      designPlan: lastGood.artifact.plan,
      attempts: MAX_DESIGN_ATTEMPTS,
      timedOut: true,
      note: 'Refinement ran out of execution budget; the last validated design was kept.',
    }, {
      base: doc,
      ops: lastGood.ops,
      defaultSlideId: slideId,
      destructive: true,
    });
  }
  if (budget.timedOut()) return timeoutResponse();

  return NextResponse.json(
    {
      status: 'error' as const,
      errors: [{ index: -1, op: 'set_slide_design', message: `${lastError} Your existing slide was left unchanged.` }],
    },
    { status: 422 },
  );
}
async function commitResult(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  presentationId: string,
  userId: string,
  result: PipelineSuccess,
  label: string,
  baseVersion: number,
  extra?: Record<string, unknown>,
  rebase?: CommitRebase,
) {
  // Final whole-document gate before persistence.
  const check = validatePresentation(result.document);
  if (!check.valid) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: `AI result failed validation: ${check.issues[0]?.message}` }] },
      { status: 422 },
    );
  }
  // saveDocument throws StaleVersionError when the row moved and could not be
  // reconciled: the POST handler maps it to 409 and nothing is overwritten.
  // When it CAN reconcile (version-only move, independent changes) it returns
  // the document it actually persisted — which is what the client must adopt.
  const { version, document: saved } = await saveDocument(
    supabase, presentationId, userId, result.document, `AI: ${label}`.slice(0, 200), baseVersion, rebase,
  );
  // slideCount is the verification the client reports back ("created N
  // slides"): the number of slides the committed document actually holds.
  return NextResponse.json({
    status: 'applied' as const,
    document: saved,
    summary: result.summary,
    version,
    slideCount: saved.slides.length,
    ...(extra ?? {}),
  });
}

function mapAgentError(e: AgentError, budget: AgentBudget, requestId = newRequestId()): NextResponse {
  if (e.code === 'timeout') return timeoutResponse();
  if (budget.signal.aborted) return cancelledResponse();
  return failureResponse(e, requestId);
}

function mapRouteException(error: unknown, budget: AgentBudget, requestId: string): NextResponse {
  if (error instanceof AgentError) return mapAgentError(error, budget);
  if (error instanceof StaleVersionError) return staleResponse();
  if (budget.signal.aborted || isAbortError(error)) {
    return budget.timedOut() ? timeoutResponse() : cancelledResponse();
  }
  return failureResponse(error, requestId);
}

async function finalizePlanGeneration(args: {
  supabase: ReturnType<typeof createServerSupabaseClient>;
  presentationId: string;
  userId: string;
  doc: Presentation;
  persistBaseDoc?: Presentation;
  intent: string;
  defaultSlideId: string;
  label: string;
  baseVersion: number;
  enhanced: boolean;
  requirements: string[];
  referenceSection?: string;
  requested: number;
  isDeckGeneration?: boolean;
  blueprint?: PresentationBlueprint;
  requestedThemeName?: string;
  includeStudio4?: boolean;
  resolvedAssets?: ReadonlyMap<string, ResolvedUploadedAsset>;
  modelOps: AgentOp[];
  modelDestructive: boolean;
  fallbackShards: number[];
  model?: string;
  budget: AgentBudget;
}): Promise<NextResponse> {
  const {
    supabase,
    presentationId,
    userId,
    doc,
    persistBaseDoc,
    intent,
    defaultSlideId,
    label,
    baseVersion,
    enhanced,
    requirements,
    referenceSection,
    requested,
    isDeckGeneration = false,
    blueprint,
    requestedThemeName,
    includeStudio4 = false,
    resolvedAssets,
    modelOps,
    modelDestructive,
    fallbackShards,
    model,
    budget,
  } = args;

  if (!modelOps || modelOps.length === 0) {
    return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'The AI returned no usable operations, so nothing was created.' }] }, { status: 422 });
  }
  const result = runPipeline(doc, modelOps, defaultSlideId, modelDestructive, { resolvedAssets });
  if (!result.ok) {
    return NextResponse.json({ status: 'error', errors: result.errors }, { status: conflictStatus(result.errors) });
  }

  let finalOps = modelOps;
  let finalResult = result;
  const initialAuthoredIds = authoredSourceSlides(doc, result.document);

  // Deterministic scene stabilization (normalizes 100vw/100vh, bounds infinite loops,
  // and holds reveal end states) before structural integrity & LLM refinement checks.
  const stabilized = buildSceneStabilizationOps(finalResult.document, initialAuthoredIds);
  if (stabilized.ops.length > 0) {
    const stabilizedReplay = runPipeline(doc, [...finalOps, ...stabilized.ops], defaultSlideId, modelDestructive, { resolvedAssets });
    if (stabilizedReplay.ok) {
      finalOps = [...finalOps, ...stabilized.ops];
      finalResult = stabilizedReplay;
    }
  }

  const inspection = inspectPresentation(finalResult.document);
  const reqReport = inspectRequirements(finalResult.document, requirements);
  const expectedSlides = isDeckGeneration && requested > 0 ? requested : 0;
  const initialIntegrity = inspectDeckIntegrity(finalResult.document, {
    expectedSlides,
    isDeckGeneration,
    authoredSlideIds: initialAuthoredIds,
  });
  const initialScene = collectSceneFindings(finalResult.document, initialAuthoredIds);

  const repairedSlides = new Set<string>(stabilized.repairedSlideIds);
  let quality: QualityReport & { integrity?: Record<string, unknown> } = {
    inspected: inspection.weaknesses.length,
    passes: 0,
    resolved: 0,
    remaining: inspection.weaknesses.length,
    notes: [...stabilized.notes],
  };

  const hasActionableDefect =
    !initialIntegrity.complete ||
    initialIntegrity.warnings.some((w) => w.code === 'thin-scene') ||
    initialScene.authored.length > 0 ||
    (requested >= 5
      ? inspection.weaknesses.some((w) => w.severity >= 75) ||
        reqReport.unmet.some((u) => /slide/i.test(u))
      : inspection.weaknesses.some((w) => w.severity >= 65) || reqReport.unmet.length > 0);
  const shouldRefine = hasActionableDefect && budget.remainingMs() > 25_000;
  if (shouldRefine && process.env.NODE_ENV !== 'test') {
    const refineOps: AgentOp[] = [];
    const loop = await runRefineLoop(finalResult.document, (ops) => {
      const refined = runPipeline(finalResult.document, ops, defaultSlideId, false, { resolvedAssets });
      if (!refined.ok) return null;
      refineOps.push(...ops);
      return refined.document;
    }, {
      maxPasses: 1,
      shouldContinue: () => budget.canStartLeg(),
      recheck: (d) => [
        ...inspectRequirements(d, requirements).unmet,
        ...collectSceneFindings(d, initialAuthoredIds).authored,
      ],
      refiner: async ({ document, report, weaknesses }) => {
        const unmet = inspectRequirements(document, requirements).unmet;
        const scenes = collectSceneFindings(document, initialAuthoredIds);
        const curIntegrity = inspectDeckIntegrity(document, {
          expectedSlides,
          isDeckGeneration,
          authoredSlideIds: initialAuthoredIds,
        });
        const integritySummary = [...curIntegrity.blockingIssues, ...curIntegrity.warnings]
          .slice(0, 8)
          .map((i) => `- [${i.severity}] ${i.message} (${i.repairHint})`)
          .join('\n');
        const { response } = await runAgentTurn(
          buildAgentSystemPrompt(),
          buildRefinementUserPrompt(report, weaknesses.slice(0, 12), {
            requirements,
            unmetRequirements: unmet,
            sceneFindings: scenes.authored,
            advisorySceneFindings: scenes.advisory,
            integritySummary,
            referenceSection,
          }),
          undefined,
          AGENT_FIELD_GUIDE,
          8000,
          { model, timeoutMs: budget.timeoutMsFor(90_000), signal: budget.signal },
        );
        return response.operations;
      },
    });
    quality = {
      inspected: inspection.weaknesses.length,
      passes: loop.passes,
      resolved: loop.resolved,
      remaining: loop.remaining,
      notes: loop.notes,
    };
    if (loop.passes > 0 && refineOps.length > 0) {
      const combined = [...finalOps, ...refineOps];
      const replay = runPipeline(doc, combined, defaultSlideId, modelDestructive, { resolvedAssets });
      if (replay.ok) {
        finalOps = combined;
        finalResult = replay;
        for (const sId of replay.summary.affectedSlides) repairedSlides.add(sId);
      }
    }
  }

  if (fallbackShards.length > 0) {
    quality.notes = [
      ...quality.notes,
      `Recovered ${fallbackShards.length} worker shard${fallbackShards.length === 1 ? '' : 's'} using blueprint-grounded architecture.`,
    ];
  }

  // Prune accidental empty trailing slides ONLY when not needed to satisfy expectedSlides
  if (!isDeckGeneration || (expectedSlides > 0 && finalResult.document.slides.length > expectedSlides)) {
    const hygiene = pruneEmptyCreatedTrailingSlides(doc, finalResult.document);
    if (hygiene.removedSlideIds.length > 0) {
      const trimCount = isDeckGeneration && expectedSlides > 0
        ? Math.min(hygiene.removedSlideIds.length, finalResult.document.slides.length - expectedSlides)
        : hygiene.removedSlideIds.length;
      const toRemove = hygiene.removedSlideIds.slice(-trimCount);
      if (toRemove.length > 0) {
        const guardOps: AgentOp[] = toRemove.map((id) => ({ op: 'delete_slide', slideId: id }));
        const replay = runPipeline(doc, [...finalOps, ...guardOps], defaultSlideId, modelDestructive, { resolvedAssets });
        if (replay.ok) {
          finalOps = [...finalOps, ...guardOps];
          finalResult = replay;
          quality.notes = [
            ...quality.notes,
            `Removed ${guardOps.length} extraneous empty trailing slide${guardOps.length === 1 ? '' : 's'}.`,
          ];
        }
      }
    }
  }

  // Deterministic Self-Healing: fill any stubborn empty slides (start, middle, or tail)
  // OR missing slides below expectedSlides using verified blueprint content.
  if (isDeckGeneration) {
    const postAuthoredIds = authoredSourceSlides(doc, finalResult.document);
    const midIntegrity = inspectDeckIntegrity(finalResult.document, {
      expectedSlides,
      isDeckGeneration,
      authoredSlideIds: postAuthoredIds,
    });
    if (
      midIntegrity.emptySlideIds.length > 0 ||
      midIntegrity.missingSlideNumbers.length > 0 ||
      midIntegrity.blockingIssues.some(
        (i) =>
          i.code === 'blank-root' ||
          i.code === 'broken-source' ||
          i.code === 'placeholder-copy',
      )
    ) {
      const repair = buildDeterministicRepairOps({
        doc: finalResult.document,
        integrity: midIntegrity,
        blueprint,
        intent,
        allowedAssetIds: resolvedAssets ? new Set(resolvedAssets.keys()) : undefined,
      });
      if (repair.ops.length > 0) {
        const replay = runPipeline(doc, [...finalOps, ...repair.ops], defaultSlideId, modelDestructive, { resolvedAssets });
        if (replay.ok) {
          finalOps = [...finalOps, ...repair.ops];
          finalResult = replay;
          for (const id of repair.repairedSlideIds) repairedSlides.add(id);
          quality.resolved += repair.repairedSlideIds.length;
          quality.notes = [
            ...quality.notes,
            `Automatically repaired ${repair.repairedSlideIds.length} incomplete or empty slide${repair.repairedSlideIds.length === 1 ? '' : 's'}.`,
          ];
        }
      }
    }
  }

  const finalReq = inspectRequirements(finalResult.document, requirements);
  quality.requirements = { checked: finalReq.checked, unmet: finalReq.unmet };

  const safeFinalDoc = enforceDocumentContrast(
    finalResult.document,
    findTheme(finalResult.document.theme?.name)?.tokens,
  );
  const safeFinalResult =
    safeFinalDoc === finalResult.document
      ? finalResult
      : { ...finalResult, document: safeFinalDoc };

  // Strict Completion Gate: never pretend an incomplete/empty/broken deck succeeded.
  const finalIntegrity = verifyCompletion(safeFinalDoc, {
    expectedSlides,
    isDeckGeneration,
    authoredSlideIds: authoredSourceSlides(doc, safeFinalDoc),
    repairedSlides: [...repairedSlides],
  });
  quality.remaining = inspectPresentation(safeFinalDoc).weaknesses.length;
  quality.integrity = {
    phase: finalIntegrity.phase,
    complete: finalIntegrity.complete,
    score: finalIntegrity.score,
    expectedSlides: finalIntegrity.expectedSlides,
    actualSlides: finalIntegrity.actualSlides,
    emptySlides: finalIntegrity.emptySlideIds.length,
    missingSlides: finalIntegrity.missingSlideNumbers.length,
    repairedSlides: finalIntegrity.repairedSlides.length,
  };

  if (budget.signal.aborted) {
    return budget.timedOut() ? timeoutResponse() : cancelledResponse();
  }

  if (!finalIntegrity.complete) {
    return NextResponse.json(
      {
        status: 'error' as const,
        code: 'incomplete_generation',
        retryable: true,
        errors: finalIntegrity.blockingIssues.slice(0, 6).map((issue, idx) => ({
          index: idx,
          op: '*',
          message: `${issue.message}. ${issue.repairHint}`,
        })),
        quality,
      },
      { status: 422 },
    );
  }

  let studio4Payload: ReturnType<typeof summarizeStudio4ForRouteResponse> | undefined;
  try {
    const studio4Enriched = enrichPipelineResultToStudio4({
      v3Doc: safeFinalDoc,
      intent,
      requestedThemeName,
      blueprint,
    });
    if (studio4Enriched.ok) {
      studio4Payload = summarizeStudio4ForRouteResponse(studio4Enriched, includeStudio4);
    }
  } catch {
    // Non-blocking additive enrichment: never break legacy v3 commit or preview.
  }

  if (safeFinalResult.needsPreview) {
    return NextResponse.json(
      {
        status: 'preview' as const,
        operations: finalOps,
        summary: safeFinalResult.summary,
        quality,
        enhanced,
        ...(studio4Payload ? { studio4: studio4Payload } : {}),
      },
    );
  }
  return await commitResult(
    supabase,
    presentationId,
    userId,
    safeFinalResult,
    label || intent.slice(0, 120),
    baseVersion,
    {
      quality,
      enhanced,
      ...(studio4Payload ? { studio4: studio4Payload } : {}),
    },
    {
      base: persistBaseDoc ?? doc,
      ops: finalOps,
      defaultSlideId,
      destructive: modelDestructive,
      resolvedAssets,
    },
  );
}
