import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAuth } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { migratePresentation } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';
import { buildAgentContext } from '@/lib/presentations/agent/context';
import { AGENT_FIELD_GUIDE, buildAgentSystemPrompt, buildAgentUserPrompt, buildRefinementUserPrompt } from '@/lib/presentations/agent/prompts';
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
import { AgentOpSchema, assertNoDangerousMarkup } from '@/lib/presentations/agent/ops-schema';
import type { AgentOp } from '@/lib/presentations/agent/ops-schema';
import { formatCodeWithinLimits } from '@/lib/presentations/code-format';
import { SLIDE_SOURCE_LIMITS } from '@/lib/presentations/custom-code';
import { enhancePrompt, renderExecutionSpec } from '@/lib/presentations/agent/enhance';
import { changedSourceSlideIds, inspectPresentation, runRefineLoop } from '@/lib/presentations/agent/quality';
import { pruneEmptyCreatedTrailingSlides } from '@/lib/presentations/agent/slide-hygiene';
import { DEFAULT_AGENT_MODEL } from '@/lib/presentations/agent/model-choice';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import { buildDesignSystemPrompt, buildDesignUserPrompt, detectDesignIntent, inspectDesign, isRestyleIntent, parseDesignArtifact, planDesign, prepareDesign, renderDesignBrief, requestedSlideCount, stripBannedCssImports, VISUAL_DIRECTIONS } from '@/lib/presentations/agent/design';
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
import { buildReferenceSection } from '@/lib/files/agent-bridge';

import type { QualityReport } from '@/lib/presentations/quality-contract';

export const runtime = 'nodejs';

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
  doc.slides.forEach((slide, i) => {
    if (!slide.source || (!slide.source.html && !slide.source.css)) return;
    const review = inspectDesignComposition(
      { html: slide.source.html, css: slide.source.css, js: slide.source.js },
      null,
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
 * The Creative Director stage, resolved once per request. One model leg when
 * the budget allows; the deterministic fallback otherwise. It never throws and
 * never blocks the request — a deck without a direction is built from the
 * request itself, exactly as before this stage existed.
 */
async function resolveDeckDirection(args: {
  intent: string;
  doc: Presentation;
  model?: string;
  budget: AgentBudget;
  requirements?: string[];
  slidePlan?: string[];
}): Promise<CreativeDirectionResult> {
  return resolveCreativeDirection({
    intent: args.intent,
    doc: args.doc,
    requirements: args.requirements,
    slidePlan: args.slidePlan,
    run: async ({ systemPrompt, userPrompt }) => {
      const { response } = await runAgentTurn(systemPrompt, userPrompt, undefined, undefined, 2400, {
        parse: (raw) => (raw as { direction?: unknown })?.direction ?? raw,
        ...(args.model ? { model: args.model } : {}),
        timeoutMs: args.budget.timeoutMsFor(60000),
        signal: args.budget.signal,
      });
      return response;
    },
    canStartLeg: () => args.budget.canStartLeg(),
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

async function saveDocument(
  supabase: ReturnType<typeof createServerSupabaseClient>,
  id: string,
  userId: string,
  doc: Presentation,
  label: string,
  expectedVersion: number,
): Promise<{ version: number }> {
  // Fencing: the update only lands when the row is still at the version this
  // request read. A worker that outlived its lock (or lost a race) gets zero
  // rows back instead of overwriting the newer version — the commit is safe
  // even when the advisory lock has expired.
  const nextVersion = expectedVersion + 1;
  const { data, error } = await supabase
    .from('presentations')
    .update({ document: doc, theme: doc.theme, title: doc.title, version: nextVersion })
    .eq('id', id)
    .eq('creator_id', userId)
    .eq('version', expectedVersion)
    .select('version');
  if (error) throw new Error('Could not save the AI result.');
  if (!data || data.length === 0) throw new StaleVersionError(expectedVersion);
  await supabase.from('presentation_versions').insert({
    presentation_id: id,
    version: nextVersion,
    label: label.slice(0, 200),
    snapshot: doc,
  });
  return { version: nextVersion };
}

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;
  const auth = await requireAuth();
  if (!auth.ok) return auth.response;
  const limited = await rateLimit({ request: req, namespace: 'presentations-agent', limit: 20, windowMs: 60_000, userId: auth.user.id });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => null);
  const parsed = RequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Invalid request.' }] }, { status: 400 });
  }
  const { presentationId, action, intent, slideId, selection, operations, label, history, renderProblems, context: fileContext } = parsed.data;
  // Model selection: an explicit model must be one this account can run (400
  // otherwise — never silently substituted); absent → the saved "presentation"
  // preference; no preference → the curated default agent model.
  const modelSelection = await resolveRequestModel({ feature: 'presentation', requested: parsed.data.model });
  if (modelSelection.error) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: modelSelection.error.message }] },
      { status: modelSelection.error.status },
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
    } catch {
      return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Stored document is invalid.' }] }, { status: 500 });
    }

    const defaultSlideId = slideId ?? doc.slides[0]?.id ?? '';
    const elementIds = selection?.elementIds ?? [];

    // ── attached reference files (additive) ───────────────────────────────
    // Bounded, cited context built once per request from the R1 File System.
    // Absent/empty fileIds → '' and prompts are unchanged.
    const referenceSection = fileContext?.fileIds.length
      ? await buildReferenceSection(supabase, auth.user.id, {
          fileIds: fileContext.fileIds,
          taskQuery: fileContext.taskQuery ?? intent ?? '',
        })
      : '';

    // ── discuss: the agent talks. No operations, no persistence, no history.
    // Execution always goes back through `plan`, so nothing can mutate here.
    if (action === 'discuss') {
      if (!intent) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Say what you would like to change.' }] }, { status: 400 });
      }
      const ctx = buildAgentContext(doc, { slideId: defaultSlideId || null, elementIds });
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
        // Re-parse at the boundary: the discussion envelope is what reaches the
        // client, so it is validated here even if a transport skipped it. Inside
        // the same try as the turn — a parse failure here is an agent-response
        // failure (502), not an unhandled server error.
        return NextResponse.json({ status: 'discuss' as const, ...parseAgentDiscussion(response) });
      } catch (e) {
        if (e instanceof AgentError) {
          if (e.code === 'timeout') return timeoutResponse();
          if (budget.signal.aborted) return cancelledResponse();
          const status = e.code === 'no_key' ? 401 : e.code === 'safety' ? 422 : 502;
          return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: e.message }] }, { status });
        }
        if (e instanceof Error && /Invalid agent discussion/.test(e.message)) {
          return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: e.message }] }, { status: 502 });
        }
        throw e;
      }
    }

    if (action === 'plan' || action === 'design') {
      if (!intent) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'Describe what you want the agent to do.' }] }, { status: 400 });
      }

      // ── mode routing (M11) ──────────────────────────────────────────────
      // The user never chooses a mode. A design-heavy request ("make a premium
      // dark title slide", "build a sophisticated timeline") is generated as
      // real HTML/CSS; a precise edit stays on the structured operation path.
      // `action:'design'` forces design mode without adding any UI.
      const ctx0 = buildAgentContext(doc, { slideId: defaultSlideId || null, elementIds });
      const routing = action === 'design'
        ? { route: 'design' as const, reason: 'design mode requested explicitly' }
        : detectDesignIntent(intent, elementIds.length > 0);

      if (routing.route === 'design') {
        // Awaited (not floating): generateDesign's commit must stay inside
        // this try so fencing failures map to 409 instead of escaping.
        return await generateDesign({
          supabase, presentationId, userId: auth.user.id, doc, intent,
          slideId: defaultSlideId, ctx: ctx0, label: label ?? intent.slice(0, 120), model,
          renderProblems, budget, baseVersion, referenceSection,
        });
      }

      // ── prompt enhancement layer ────────────────────────────────────────
      // Every request is first turned into an execution specification. It can
      // only improve the request, never replace it (the original intent is kept
      // verbatim in the spec), and it degrades to a deterministic spec when the
      // enhancement model is unavailable, so it is never a point of failure.
      // The enhancement call is clamped to the remaining budget; when none
      // remains it resolves deterministically without a model call.
      const enhanced = await enhancePrompt(intent, { doc, model, timeoutMs: budget.timeoutMsFor(60000), signal: budget.signal });
      const ctx = ctx0;
      // Deterministic, verbatim requirement extraction — independent of any
      // model, so requirements exist even when enhancement is unavailable.
      const requirements = extractRequirements(intent);

      // ── creative direction (deck level) ────────────────────────────────
      // The Creative Director decides the narrative, the visual system and the
      // per-slide layout variety BEFORE any operation is generated. It reads
      // the execution spec's slide plan so its per-slide plan matches the deck
      // that is about to be built. One model leg, deterministic fallback.
      const directionResult = await resolveDeckDirection({
        intent,
        doc,
        model,
        budget,
        requirements,
        slidePlan: enhanced.spec.slidePlan,
      });
      const creativeDirection = renderCreativeDirection(directionResult.direction);

      // Token budget scales with requested slide count (generation needs room
      // for complete JSON; truncation otherwise fails extraction). The shared
      // parser reads the count whether it was written as digits ("4 slides")
      // or as a number word ("four slides") — a spelled-out count used to
      // fall back to the small single-slide budget and truncate the batch.
      const requested = Math.min(20, requestedSlideCount(intent));
      const tokenBudget = requested > 3 ? Math.min(32000, 4000 + requested * 2600) : 6000;

      let modelOps;
      let modelDestructive = false;
      try {
        if (!budget.canStartLeg()) return budget.timedOut() ? timeoutResponse() : cancelledResponse();
        const { response } = await runAgentTurn(
          buildAgentSystemPrompt(),
          buildAgentUserPrompt(enhanced.spec.intent, ctx, renderExecutionSpec(enhanced.spec, creativeDirection), referenceSection),
          undefined,
          AGENT_FIELD_GUIDE,
          tokenBudget,
          { model, timeoutMs: budget.timeoutMsFor(120000), signal: budget.signal },
        );
        modelOps = response.operations;
        modelDestructive = response.destructive;
      } catch (e) {
        if (e instanceof AgentError) {
          if (e.code === 'timeout') return timeoutResponse();
          if (budget.signal.aborted) return cancelledResponse();
          const status = e.code === 'no_key' ? 401 : e.code === 'safety' ? 422 : e.code === 'bad_response' ? 422 : 502;
          return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: e.message }] }, { status });
        }
        throw e;
      }
      // A text-only reply with no operations must never become a "successful"
      // commit: persisting an unchanged document as a new AI version looks
      // like success while creating no slides.
      if (!modelOps || modelOps.length === 0) {
        return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'The AI returned no usable operations, so nothing was created.' }] }, { status: 422 });
      }
      const result = runPipeline(doc, modelOps, defaultSlideId, modelDestructive);
      if (!result.ok) {
        return NextResponse.json({ status: 'error', errors: result.errors }, { status: conflictStatus(result.errors) });
      }

      // ── quality loop ────────────────────────────────────────────────────
      // INSPECT is deterministic (no model call): geometry inspection plus
      // requirement verification (did the build satisfy the user's literal
      // requirements?) plus scene composition findings on slides this request
      // authored. REFINE is bounded, and a refinement is adopted only when it
      // applies cleanly AND leaves the deck no worse on both axes — so the
      // first valid build can never be replaced by a worse or broken one, and
      // a pass cannot fix layout by dropping a requirement. A refinement is a
      // second transaction against the built document; its operations travel
      // back to the client with the preview so 'apply' re-validates the whole
      // batch exactly as before.
      const inspection = inspectPresentation(result.document);
      const authoredIds = authoredSourceSlides(doc, result.document);
      const scene = collectSceneFindings(result.document, authoredIds);
      const reqReport = inspectRequirements(result.document, requirements);
      let finalOps = modelOps;
      let finalResult = result;
      let quality: QualityReport = {
        inspected: inspection.weaknesses.length,
        passes: 0,
        resolved: 0,
        remaining: inspection.weaknesses.length,
        notes: [],
      };

      const shouldRefine =
        inspection.weaknesses.length > 0 ||
        reqReport.unmet.length > 0 ||
        scene.authored.length > 0;
      if (shouldRefine && process.env.NODE_ENV !== 'test') {
        // Element ids are derived from the op's own ref (see stableElementId),
        // so a refinement written against the built document resolves when the
        // whole batch is replayed from the original document.
        const refineOps: AgentOp[] = [];
        const loop = await runRefineLoop(result.document, (ops) => {
          const refined = runPipeline(result.document, ops, defaultSlideId, false);
          if (!refined.ok) return null;
          refineOps.push(...ops);
          return refined.document;
        }, {
          maxPasses: 2,
          // A refinement round never starts without time left in the request
          // budget; the loop then keeps the last validated document.
          shouldContinue: () => budget.canStartLeg(),
          // Unmet requirements and authored-scene defects keep the loop alive
          // just like geometry weaknesses do.
          recheck: (d) => [
            ...inspectRequirements(d, requirements).unmet,
            ...collectSceneFindings(d, authoredIds).authored,
          ],
          refiner: async ({ document, report, weaknesses }) => {
            // Recompute from the document the refiner is looking at: what is
            // unmet NOW, and which scenes still fall short.
            const unmet = inspectRequirements(document, requirements).unmet;
            const scenes = collectSceneFindings(document, authoredIds);
            const { response } = await runAgentTurn(
              buildAgentSystemPrompt(),
              buildRefinementUserPrompt(report, weaknesses.slice(0, 12), {
                requirements,
                unmetRequirements: unmet,
                sceneFindings: scenes.authored,
                advisorySceneFindings: scenes.advisory,
                referenceSection,
              }),
              undefined,
              AGENT_FIELD_GUIDE,
              4000,
              { model, timeoutMs: budget.timeoutMsFor(120000), signal: budget.signal },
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
          // Replay the whole transaction (build + refinements) from the original
          // document so the committed document and the operations the client
          // will re-validate stay in lockstep.
          const combined = [...modelOps, ...refineOps];
          const replay = runPipeline(doc, combined, defaultSlideId, modelDestructive);
          if (replay.ok) {
            finalOps = combined;
            finalResult = replay;
          }
        }
      }

      // ── post-build guard: no accidental empty final slide ───────────────
      // `create_slide` legitimately makes an empty slide (a human adding one
      // expects that), but a generation batch that emits `create_slide` and
      // then runs out of operations used to ship a blank white last slide.
      // The guard is narrow: trailing, created by THIS request, and painting
      // nothing. A theme background, authored scene, hidden slide or single
      // shape all disqualify it. The same `delete_slide` op is appended to the
      // operations the client replays, so the preview and the commit agree.
      const hygiene = pruneEmptyCreatedTrailingSlides(doc, finalResult.document);
      if (hygiene.removedSlideIds.length > 0) {
        const guardOps: AgentOp[] = hygiene.removedSlideIds.map((slideId) => ({ op: 'delete_slide', slideId }));
        const replay = runPipeline(doc, [...finalOps, ...guardOps], defaultSlideId, modelDestructive);
        if (replay.ok) {
          finalOps = [...finalOps, ...guardOps];
          finalResult = replay;
          quality.notes = [
            ...quality.notes,
            `Removed ${guardOps.length} empty slide${guardOps.length === 1 ? '' : 's'} the build created but never filled.`,
          ];
        }
      }

      // Requirement verification on the document that actually ships.
      const finalReq = inspectRequirements(finalResult.document, requirements);
      quality.requirements = { checked: finalReq.checked, unmet: finalReq.unmet };

      // Commit policy on budget expiry (explicit): cancellation before a
      // commit never persists anything (499). A deadline expiry after a valid
      // result was built still ships that validated result — the same commit
      // the path would have made — with the shortfall recorded in quality
      // notes, rather than discarding proven work. Anything earlier is a 504
      // with nothing saved.
      if (budget.signal.aborted) {
        return budget.timedOut() ? timeoutResponse() : cancelledResponse();
      }

      if (finalResult.needsPreview) {
        return NextResponse.json(
          { status: 'preview' as const, operations: finalOps, summary: finalResult.summary, quality, enhanced: enhanced.enhanced },
        );
      }
      // Awaited: the fenced commit below must stay inside this try so a stale
      // row maps to 409 instead of escaping as an unhandled rejection.
      return await commitResult(supabase, presentationId, auth.user.id, finalResult, label ?? intent.slice(0, 120), baseVersion, { quality, enhanced: enhanced.enhanced });
    }

    // action === 'apply': client sends back preview ops; NEVER trust them —
    // re-validate every op from scratch.
    if (!operations || operations.length === 0) {
      return NextResponse.json({ status: 'error', errors: [{ index: -1, op: '*', message: 'No operations to apply.' }] }, { status: 400 });
    }
    const clean: Parameters<typeof runPipeline>[1] = [];
    const errors: { index: number; op: string; message: string }[] = [];
    operations.forEach((raw, i) => {
      const p = AgentOpSchema.safeParse(raw);
      if (!p.success) {
        const first = p.error.issues[0];
        errors.push({ index: i, op: (raw as { op?: string })?.op ?? '?', message: first ? `${first.path.join('.')} — ${first.message}` : 'invalid op' });
        return;
      }
      try {
        assertNoDangerousMarkup(raw, `operations[${i}]`);
        clean.push(p.data);
      } catch (e) {
        errors.push({ index: i, op: p.data.op, message: e instanceof Error ? e.message : 'rejected' });
      }
    });
    if (errors.length > 0) {
      return NextResponse.json({ status: 'error', errors }, { status: 422 });
    }
    const result = runPipeline(doc, clean, defaultSlideId, false);
    if (!result.ok) {
      return NextResponse.json({ status: 'error', errors: result.errors }, { status: conflictStatus(result.errors) });
    }
    if (budget.signal.aborted) {
      return budget.timedOut() ? timeoutResponse() : cancelledResponse();
    }
    return await commitResult(supabase, presentationId, auth.user.id, result, label ?? 'AI edit', baseVersion);
  } catch (e) {
    // Fencing: the row moved underneath this worker — report, never overwrite.
    if (e instanceof StaleVersionError) return staleResponse();
    throw e;
  } finally {
    budget.dispose();
    releaseLock(presentationId, owner);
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
const MAX_DESIGN_REFINE = 2;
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
}) {
  const { supabase, presentationId, userId, doc, intent, slideId, ctx, label, model, renderProblems, budget, baseVersion, referenceSection } = args;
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
  let planned: DesignPlan | null = null;
  try {
    // Same broker, same correction retry — planning adds no new transport.
    // Skipped outright when the budget cannot start another leg.
    if (!budget.canStartLeg()) throw new AgentError('timeout', AGENT_TIMEOUT_MESSAGE);
    planned = await planDesign(
      intent,
      async ({ systemPrompt, userPrompt }) => {
        const { response } = await runAgentTurn(systemPrompt, userPrompt, undefined, undefined, 1600, {
          parse: (raw) => (raw as { plan?: unknown })?.plan ?? raw,
          ...(model ? { model } : {}),
          timeoutMs: budget.timeoutMsFor(120000),
          signal: budget.signal,
        });
        return response;
      },
      slideIndex,
      doc.slides.length,
      requirements,
      directionText,
      neighbourCompositions,
    );
    brief = renderDesignBrief(planned);
  } catch {
    // Planning is guidance: if it fails, the generator still designs from the
    // request itself rather than the request failing.
    brief = '';
    planned = null;
  }

  let problems: string[] = [];
  // A style/motion/typography request edits the existing scene in place (the
  // agent is shown the real code at readable size); anything else is a full
  // replacement and shows the compact summary of what is there now.
  const restyle = isRestyleIntent(intent, Boolean(previous));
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
  let lastGood: { result: PipelineSuccess; artifact: { summary: unknown; plan: DesignPlan; design: { html: string; css?: string; js?: string } } } | null = null;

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
      // A malformed reply is worth one more try with the reason attached; a
      // safety block or a missing key is not. Timeouts/cancellation stop via
      // the budget gate above instead of burning another attempt.
      if (e instanceof AgentError && (e.code === 'safety' || e.code === 'no_key')) break;
      if (e instanceof AgentError && e.code === 'timeout') break;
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
    // this look like a designed slide, and does it honour the brief? These
    // findings steer refinement rather than rejecting the artifact, because a
    // heuristic must never be able to take a slide away — on the final
    // attempt the best design we have is shipped.
    const review = inspectDesignComposition(artifact.design, artifact.plan);
    const critiques = [...review.critiques];
    if (planned && planned.composition !== artifact.plan.composition) {
      critiques.push(
        `the brief chose the “${planned.composition}” composition and this attempt uses “${artifact.plan.composition}” — implement the brief's composition, or explain in the plan why this content demands a different one`,
      );
    }
    if (critiques.length > 0 && attempt < MAX_DESIGN_ATTEMPTS - 1) {
      problems = critiques;
      lastError = `Design inspection: ${critiques[0]}`;
      continue;
    }

    // The generated design is committed as the slide's CANONICAL source — the
    // same artifact Coding Mode edits and the same renderer draws. There is no
    // second representation: the agent does not emit elements, and the
    // structured elements already on the slide keep rendering above the source.
    const ops: AgentOp[] = [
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
      ...(artifact.plan.palette[0]
        ? [{ op: 'set_slide_background' as const, slideId, fill: artifact.plan.palette[0] }]
        : []),
    ];
    const result = runPipeline(doc, ops, slideId, true);
    if (!result.ok) {
      problems = [`The design could not be applied: ${result.errors[0]?.message ?? 'unknown'}`];
      lastError = problems[0];
      continue;
    }

    // Requirement verification before commit. A miss steers one more attempt
    // (bounded by MAX_DESIGN_ATTEMPTS); on the final attempt the best design
    // we have ships with the gap reported — a heuristic never takes a slide away.
    const reqCheck = inspectRequirements(result.document, requirements, { structuralOnly: true });
    lastGood = { result, artifact };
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
    return await commitResult(supabase, presentationId, userId, result, label, baseVersion, {
      mode: 'design',
      designSummary: artifact.summary,
      designPlan: artifact.plan,
      attempts: attempt + 1,
      requirements: { checked: reqCheck.checked, unmet: reqCheck.unmet },
    });
  }

  // Budget expiry with a validated design in hand still ships it — the same
  // commit the loop would have made — instead of discarding proven work.
  // Cancellation, or expiry with nothing validated, saves nothing.
  if (budget.signal.aborted && !budget.timedOut()) return cancelledResponse();
  if (lastGood && budget.timedOut()) {
    return await commitResult(supabase, presentationId, userId, lastGood.result, label, baseVersion, {
      mode: 'design',
      designSummary: lastGood.artifact.summary,
      designPlan: lastGood.artifact.plan,
      attempts: MAX_DESIGN_ATTEMPTS,
      timedOut: true,
      note: 'Refinement ran out of execution budget; the last validated design was kept.',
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
) {
  // Final whole-document gate before persistence.
  const check = validatePresentation(result.document);
  if (!check.valid) {
    return NextResponse.json(
      { status: 'error', errors: [{ index: -1, op: '*', message: `AI result failed validation: ${check.issues[0]?.message}` }] },
      { status: 422 },
    );
  }
  // saveDocument throws StaleVersionError when the row moved: the POST
  // handler maps it to 409 and nothing is overwritten.
  const { version } = await saveDocument(supabase, presentationId, userId, result.document, `AI: ${label}`.slice(0, 200), baseVersion);
  // slideCount is the verification the client reports back ("created N
  // slides"): the number of slides the committed document actually holds.
  return NextResponse.json({
    status: 'applied' as const,
    document: result.document,
    summary: result.summary,
    version,
    slideCount: result.document.slides.length,
    ...(extra ?? {}),
  });
}
