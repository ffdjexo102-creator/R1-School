// ─── R1 Presentation Agent: parallel sharded deck generation ─────────────────
//
// Multi-slide decks (5–20 slides) used to be generated in one monolithic LLM
// turn emitting 8,000–32,000 tokens in a single serial stream — frequently
// pushing past gateway/proxy request timeouts (504).
//
// For decks of 5+ slides, this module splits generation into contiguous 3-slide
// shards executed concurrently via Promise.all:
//   • Every shard shares the exact same Creative Direction (palette, typography,
//     visual concept, motion) and full Slide Plan so all slides read as one
//     coherent agency-grade deck with zero repeated neighbour layouts.
//   • Shard 0 owns deck-level setup (apply_theme, update_title, set_deck_story)
//     and slides 1..endSlide.
//   • Shards 1..N-1 emit only create_slide + content ops for their assigned slice.
//   • mergeShardOperations() stitches all shards in slide order, deduplicates
//     deck-level ops, and namespaces colliding slide/element refs so the
//     downstream runPipeline() transaction stays atomic and replay-stable.

import { AgentError, runAgentTurn } from './model';
import { buildFallbackShardOperations } from './archetypes';
import type { CreativeDirection } from './creative-direction';
import { packIntent } from './intent-spec';
import type { AgentOp } from './ops-schema';
import type { AgentContext } from './context';
import type { AgentBudget } from './execution-budget';
import { AGENT_FIELD_GUIDE, buildAgentUserPrompt } from './prompts';

export interface SlideShard {
  shardIndex: number;
  startSlide: number;
  endSlide: number;
}

export interface ShardGenerationResult extends SlideShard {
  operations: AgentOp[];
  destructive: boolean;
  usedFallback?: boolean;
}

export interface ShardProgressEvent {
  shard: ShardGenerationResult;
  completedShards: ShardGenerationResult[];
  completedSlides: number;
  totalSlides: number;
  usedFallback: boolean;
}

export interface BuildShardUserPromptArgs {
  intent: string;
  ctx: AgentContext;
  executionSpec: string;
  referenceSection?: string;
  shard: SlideShard;
  totalSlides: number;
  hasExistingSlide: boolean;
  defaultSlideId: string;
}

export interface RunParallelDeckGenerationArgs {
  systemPrompt: string;
  intent: string;
  ctx: AgentContext;
  executionSpec: string;
  referenceSection?: string;
  requestedSlides: number;
  defaultSlideId: string;
  hasExistingSlide: boolean;
  tokenBudget: number;
  model?: string;
  budget: AgentBudget;
  direction?: CreativeDirection;
  slidePlan?: string[];
  themeName?: string;
  shardTimeoutMs?: number;
  onShardComplete?: (event: ShardProgressEvent) => void | Promise<void>;
  runTurn?: typeof runAgentTurn;
}

const DEFAULT_SHARD_SIZE = 3;
const DEFAULT_SHARD_TIMEOUT_MS = 32_000;
const PARALLEL_THRESHOLD_SLIDES = 5;

const DECK_LEVEL_OPS = new Set<AgentOp['op']>([
  'apply_theme',
  'update_title',
  'set_deck_story',
]);

const SLIDE_SCOPED_OPS = new Set<AgentOp['op']>([
  'duplicate_slide',
  'delete_slide',
  'reorder_slide',
  'rename_slide',
  'set_slide_background',
  'set_slide_notes',
  'toggle_slide_hidden',
  'set_slide_transition',
  'set_slide_source',
  'add_element',
  'update_media',
  'duplicate_element',
  'remove_element',
  'move_element',
  'resize_element',
  'rotate_element',
  'update_text',
  'update_run',
  'update_appearance',
  'set_layer',
  'set_lock',
  'set_hidden',
  'update_slot',
  'set_crop',
  'group',
  'ungroup',
  'align',
  'distribute',
  'stack',
  'update_data',
  'set_custom_code',
  'set_animation',
]);

/** Partition `totalSlides` into contiguous 1-based shards of `shardSize`. */
export function planSlideShards(
  totalSlides: number,
  shardSize: number = DEFAULT_SHARD_SIZE,
): SlideShard[] {
  const total = Math.max(0, Math.floor(totalSlides));
  const size = Math.max(1, Math.floor(shardSize));
  if (total === 0) return [];
  const shards: SlideShard[] = [];
  let shardIndex = 0;
  for (let start = 1; start <= total; start += size) {
    shards.push({
      shardIndex,
      startSlide: start,
      endSlide: Math.min(total, start + size - 1),
    });
    shardIndex += 1;
  }
  return shards;
}

/**
 * Build a minimal context summary for parallel deck shards so we don't repeat
 * kilobytes of empty starter slide state into every concurrent worker.
 */
function compactContextSummary(ctx: AgentContext, defaultSlideId: string): string {
  const slideSummary =
    ctx.slideCount > 1 && Array.isArray(ctx.slides)
      ? ctx.slides.slice(0, 8).map((s) => ({ id: s.id, name: s.name }))
      : undefined;
  return JSON.stringify({
    title: ctx.title,
    theme: ctx.theme?.name || undefined,
    slideCount: ctx.slideCount,
    ...(defaultSlideId ? { starterSlideId: defaultSlideId } : {}),
    ...(slideSummary ? { slides: slideSummary } : {}),
  });
}

/**
 * Strip duplicated intent echoes and verbose boilerplate sections inside
 * `executionSpec` when sending parallel shard prompts to keep TTFT ultra-low.
 */
function compactSpecForShard(executionSpec: string): string {
  if (!executionSpec) return '';
  return executionSpec
    .replace(/SUBJECT \/ INTENT \(authoritative, do not change\):\n[\s\S]*?\n\n(?=PRESENTATION TYPE:)/, '')
    .replace(/\nQUALITY BAR \(check before you finish\):\n[\s\S]*?(?=\n\nCREATIVE DIRECTION|\n*$)/, '')
    .trim();
}

/** Build an ultra-lean user prompt scoped to one parallel slide shard. */
export function buildShardUserPrompt(args: BuildShardUserPromptArgs): string {
  const {
    intent,
    ctx,
    executionSpec,
    referenceSection,
    shard,
    totalSlides,
    hasExistingSlide,
    defaultSlideId,
  } = args;

  const rangeLabel =
    shard.startSlide === shard.endSlide
      ? `slide ${shard.startSlide}`
      : `slides ${shard.startSlide}–${shard.endSlide}`;

  const assignmentLines: string[] = [
    `PARALLEL SHARD ASSIGNMENT (supersedes whole-deck count for this worker):`,
    `You are generating ONLY ${rangeLabel} of a ${totalSlides}-slide presentation. Sibling workers are building all other slides concurrently.`,
    `Follow the shared CREATIVE DIRECTION and SLIDE PLAN so palette, typography, and layout variety stay unified without repeating neighbouring layouts.`,
  ];

  if (shard.shardIndex === 0) {
    assignmentLines.push(
      `1. Emit deck-level setup ops once: apply_theme (exact R1 theme name), update_title, and set_deck_story.`,
    );
    if (hasExistingSlide) {
      assignmentLines.push(
        `2. Reuse starter slide (slideId: "${defaultSlideId}") as Slide 1: rename_slide + set_slide_source{slideId:"${defaultSlideId}", ...}.`,
      );
    } else {
      assignmentLines.push(
        `2. Create Slide 1 with create_slide{ref:"s1", name:"..."} and populate via set_slide_source{slideRef:"s1", ...}.`,
      );
    }
    if (shard.endSlide >= 2) {
      assignmentLines.push(
        `3. Create and populate ONLY slides 2 through ${shard.endSlide} using refs "s2"..${`"s${shard.endSlide}"`}: emit create_slide{ref:"s{n}", name:"..."} then set_slide_source{slideRef:"s{n}", ...}. Do NOT set afterSlideId or create slides after ${shard.endSlide}.`,
      );
    }
  } else {
    assignmentLines.push(
      `1. Generate ONLY ${rangeLabel} (no slides outside ${shard.startSlide}–${shard.endSlide}).`,
      `2. Do NOT emit apply_theme, update_title, set_deck_story, delete_slide, or target any existing slideId${defaultSlideId ? ` ("${defaultSlideId}")` : ''}.`,
      `3. For each slide n from ${shard.startSlide} to ${shard.endSlide} in order: emit create_slide{ref:"s{n}", name:"..."} (no afterSlideId) then set_slide_source{slideRef:"s{n}", ...} and any native elements with slideRef:"s{n}".`,
      `4. Prefix element refs with "sh${shard.shardIndex}_" (e.g. "sh${shard.shardIndex}_el1").`,
    );
  }

  const trimmedSpec = compactSpecForShard(executionSpec);
  const parts = [
    `USER INTENT:\n${packIntent(intent, 4000)}`,
    trimmedSpec ? trimmedSpec : '',
    referenceSection ? referenceSection.trim() : '',
    `DECK STATE: ${compactContextSummary(ctx, defaultSlideId)}`,
    assignmentLines.join('\n'),
    `Return ONLY the valid JSON envelope for ${rangeLabel} now.`,
  ].filter(Boolean);

  return parts.join('\n\n');
}

function uniqueRef(
  desired: string | undefined,
  shardIndex: number,
  fallbackBase: string,
  used: Set<string>,
): string {
  const base = desired && desired.trim().length > 0 ? desired.trim() : fallbackBase;
  if (!used.has(base)) {
    used.add(base);
    return base;
  }
  const prefixed = `sh${shardIndex}_${base}`;
  if (!used.has(prefixed)) {
    used.add(prefixed);
    return prefixed;
  }
  let n = 2;
  while (used.has(`${prefixed}_${n}`)) n += 1;
  const candidate = `${prefixed}_${n}`;
  used.add(candidate);
  return candidate;
}

function remapElementRefFields(
  op: AgentOp,
  elementRefMap: Map<string, string>,
): AgentOp {
  if (elementRefMap.size === 0) return op;
  const next: Record<string, unknown> = { ...op };
  const mapEl = (id: string) => elementRefMap.get(id) ?? id;

  if (typeof next.elementId === 'string') {
    next.elementId = mapEl(next.elementId);
  }
  if (Array.isArray(next.elementIds)) {
    next.elementIds = next.elementIds.map((id) => (typeof id === 'string' ? mapEl(id) : id));
  }
  if (typeof next.groupId === 'string') {
    next.groupId = mapEl(next.groupId);
  }
  if (op.op === 'move_element' && op.moves && typeof op.moves === 'object') {
    const mappedMoves: Record<string, { x: number; y: number }> = {};
    for (const [k, v] of Object.entries(op.moves)) {
      mappedMoves[mapEl(k)] = v;
    }
    next.moves = mappedMoves;
  }
  return next as AgentOp;
}

/**
 * Merge ordered shard results into one valid, collision-free `AgentOp[]` batch.
 * Preserves existing test-stub behavior when Shard 0 already emits the full deck.
 */
export function mergeShardOperations(
  shards: ShardGenerationResult[],
  requestedSlides: number,
  hasExistingSlide: boolean,
  defaultSlideId = '',
): { operations: AgentOp[]; destructive: boolean } {
  if (shards.length === 0) return { operations: [], destructive: false };
  const sorted = [...shards].sort((a, b) => a.shardIndex - b.shardIndex);
  const shard0 = sorted[0];

  const created0 = shard0.operations.filter((o) => o.op === 'create_slide').length;
  const deleted0 = shard0.operations.filter((o) => o.op === 'delete_slide').length;
  const totalFrom0 = (hasExistingSlide ? 1 : 0) + created0 - deleted0;
  if (sorted.length === 1 || (requestedSlides > 0 && totalFrom0 >= requestedSlides)) {
    return { operations: shard0.operations, destructive: shard0.destructive };
  }

  const merged: AgentOp[] = [];
  const seenDeckOps = new Set<AgentOp['op']>();
  const usedSlideRefs = new Set<string>();
  const usedElementRefs = new Set<string>();
  let destructive = false;

  for (const shard of sorted) {
    if (shard.destructive) destructive = true;

    if (shard.shardIndex === 0) {
      for (const op of shard.operations) {
        if (DECK_LEVEL_OPS.has(op.op)) {
          if (seenDeckOps.has(op.op)) continue;
          seenDeckOps.add(op.op);
        }
        if (op.op === 'create_slide' && op.ref) usedSlideRefs.add(op.ref);
        if (op.op === 'add_element' && op.ref) usedElementRefs.add(op.ref);
        merged.push(op);
      }
      continue;
    }

    const slideRefMap = new Map<string, string>();
    const elementRefMap = new Map<string, string>();
    let lastCreatedSlideRef: string | null = null;
    let shardSlideCounter = 0;

    for (const rawOp of shard.operations) {
      if (DECK_LEVEL_OPS.has(rawOp.op)) {
        if (seenDeckOps.has(rawOp.op)) continue;
        seenDeckOps.add(rawOp.op);
        merged.push(rawOp);
        continue;
      }

      // Later shards must not delete slides owned by earlier shards or the starter slide.
      if (rawOp.op === 'delete_slide') {
        const targetRef = rawOp.slideRef ?? rawOp.slideId;
        if (!targetRef || !slideRefMap.has(targetRef)) continue;
      }

      if (rawOp.op === 'create_slide') {
        shardSlideCounter += 1;
        const origRef = rawOp.ref;
        const targetRef = uniqueRef(
          origRef,
          shard.shardIndex,
          `sh${shard.shardIndex}_s${shard.startSlide + shardSlideCounter - 1}`,
          usedSlideRefs,
        );
        if (origRef) slideRefMap.set(origRef, targetRef);
        lastCreatedSlideRef = targetRef;

        const nextOp: Extract<AgentOp, { op: 'create_slide' }> = {
          ...rawOp,
          ref: targetRef,
        };
        if (nextOp.afterSlideId && slideRefMap.has(nextOp.afterSlideId)) {
          nextOp.afterSlideId = slideRefMap.get(nextOp.afterSlideId);
        }
        merged.push(nextOp);
        continue;
      }

      let op: AgentOp = rawOp;

      if (op.op === 'add_element' && op.ref) {
        const targetElRef = uniqueRef(
          op.ref,
          shard.shardIndex,
          `sh${shard.shardIndex}_el`,
          usedElementRefs,
        );
        if (targetElRef !== op.ref) {
          elementRefMap.set(op.ref, targetElRef);
          op = { ...op, ref: targetElRef };
        }
      }

      op = remapElementRefFields(op, elementRefMap);

      if (SLIDE_SCOPED_OPS.has(op.op)) {
        const scoped = op as AgentOp & { slideRef?: string; slideId?: string };
        if (scoped.slideRef && slideRefMap.has(scoped.slideRef)) {
          op = { ...op, slideRef: slideRefMap.get(scoped.slideRef) } as AgentOp;
        } else if (scoped.slideId && slideRefMap.has(scoped.slideId)) {
          op = { ...op, slideId: slideRefMap.get(scoped.slideId) } as AgentOp;
        } else if (!scoped.slideRef && !scoped.slideId && lastCreatedSlideRef) {
          op = { ...op, slideRef: lastCreatedSlideRef } as AgentOp;
        } else if (
          defaultSlideId &&
          scoped.slideId === defaultSlideId &&
          !scoped.slideRef &&
          lastCreatedSlideRef
        ) {
          const rest = { ...scoped };
          delete rest.slideId;
          op = { ...rest, slideRef: lastCreatedSlideRef } as AgentOp;
        }
      }

      merged.push(op);
    }
  }

  return { operations: merged, destructive };
}

function isFatalDeckError(error: unknown, budget: AgentBudget): boolean {
  if (budget.signal.aborted) return true;
  return error instanceof AgentError && (error.code === 'no_key' || error.code === 'safety');
}

/**
 * Generate deck operations in one call for ≤4 slides, or as parallel 3-slide
 * shards via `Promise.all` for 5+ slides. Shards run with `noRetry: true` and
 * fall back immediately to pre-compiled agency archetypes if any worker stalls
 * or returns invalid output, firing `onShardComplete` as each shard lands.
 */
export async function runParallelDeckGeneration(
  args: RunParallelDeckGenerationArgs,
): Promise<{ operations: AgentOp[]; destructive: boolean; fallbackShards: number[] }> {
  const {
    systemPrompt,
    intent,
    ctx,
    executionSpec,
    referenceSection,
    requestedSlides,
    defaultSlideId,
    hasExistingSlide,
    tokenBudget,
    model,
    budget,
    direction,
    slidePlan,
    themeName,
    shardTimeoutMs = DEFAULT_SHARD_TIMEOUT_MS,
    onShardComplete,
    runTurn = runAgentTurn,
  } = args;

  if (requestedSlides < PARALLEL_THRESHOLD_SLIDES) {
    const { response } = await runTurn(
      systemPrompt,
      buildAgentUserPrompt(intent, ctx, executionSpec, referenceSection),
      undefined,
      AGENT_FIELD_GUIDE,
      tokenBudget,
      { model, timeoutMs: budget.timeoutMsFor(120_000), signal: budget.signal },
    );
    return {
      operations: response.operations,
      destructive: response.destructive,
      fallbackShards: [],
    };
  }

  const shards = planSlideShards(requestedSlides, DEFAULT_SHARD_SIZE);
  const completedShards: ShardGenerationResult[] = [];
  const fallbackShards: number[] = [];

  const shardResults = await Promise.all(
    shards.map(async (shard): Promise<ShardGenerationResult> => {
      const shardSlideCount = shard.endSlide - shard.startSlide + 1;
      const shardTokens = Math.min(10_500, 1800 + shardSlideCount * 2600);
      const shardPrompt = buildShardUserPrompt({
        intent,
        ctx,
        executionSpec,
        referenceSection,
        shard,
        totalSlides: requestedSlides,
        hasExistingSlide,
        defaultSlideId,
      });

      let shardResult: ShardGenerationResult;
      let usedFallback = false;

      try {
        const { response } = await runTurn(
          systemPrompt,
          shardPrompt,
          undefined,
          AGENT_FIELD_GUIDE,
          shardTokens,
          {
            model,
            timeoutMs: budget.timeoutMsFor(shardTimeoutMs),
            signal: budget.signal,
            noRetry: true,
            maxAttempts: 1,
            maxRetries: 0,
          },
        );
        if (!response?.operations || response.operations.length === 0) {
          throw new AgentError('bad_response', 'Shard returned empty operations');
        }
        shardResult = {
          ...shard,
          operations: response.operations,
          destructive: Boolean(response.destructive),
          usedFallback: false,
        };
      } catch (err) {
        if (isFatalDeckError(err, budget)) throw err;
        usedFallback = true;
        fallbackShards.push(shard.shardIndex);
        shardResult = {
          ...shard,
          operations: buildFallbackShardOperations({
            shard,
            totalSlides: requestedSlides,
            intent,
            slidePlan,
            direction,
            themeName,
            hasExistingSlide,
            defaultSlideId,
          }),
          destructive: false,
          usedFallback: true,
        };
      }

      completedShards.push(shardResult);
      const completedSlides = Math.min(
        requestedSlides,
        completedShards.reduce((sum, s) => sum + (s.endSlide - s.startSlide + 1), 0),
      );
      if (onShardComplete) {
        await onShardComplete({
          shard: shardResult,
          completedShards: [...completedShards],
          completedSlides,
          totalSlides: requestedSlides,
          usedFallback,
        });
      }
      return shardResult;
    }),
  );

  const merged = mergeShardOperations(shardResults, requestedSlides, hasExistingSlide, defaultSlideId);
  return {
    ...merged,
    fallbackShards: fallbackShards.sort((a, b) => a - b),
  };
}
