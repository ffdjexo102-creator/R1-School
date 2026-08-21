/**
 * R1 Studio — model registry and AUTO router (5 + 1 slots).
 *
 * CONFIGURATION-DRIVEN: no model identity is ever hardcoded into feature
 * code — features reference slots/capabilities, never a specific vendor
 * model. The "experimental" slot is expected to rotate over time; point it
 * at any OpenRouter model id via STUDIO_EXPERIMENTAL_MODEL_ID (server env)
 * or by editing EXPERIMENTAL_MODEL below.
 *
 * The same module is imported by:
 *   - client UI (selector, AUTO routing before the request)
 *   - server route /api/studio/ai/chat (allowlist derivation)
 * It is pure data + pure functions so both sides stay in sync.
 */

// ─── Types ───────────────────────────────────────────────────────────────────

export type ModelSlot = 'general' | 'coding' | 'reasoning' | 'vision' | 'fast' | 'experimental';

export type ModelCapability = 'text' | 'code' | 'reasoning' | 'vision' | 'tool_use';

export interface StudioModel {
  /** OpenRouter model id — the ONLY identifier used in requests. */
  id: string;
  slot: ModelSlot;
  /** Display name inside R1 Studio. */
  name: string;
  provider: string;
  capabilities: ModelCapability[];
  contextWindow: number;
  /** Relative latency class: 3 = fastest. */
  speed: 1 | 2 | 3;
  costTier: 'free' | 'low' | 'medium' | 'high';
  blurb: string;
}

export type TaskKind = 'build' | 'edit' | 'debug' | 'explain' | 'experimental';

export interface RoutingSignals {
  task?: TaskKind;
  hasImages?: boolean;
}

// ─── Registry ────────────────────────────────────────────────────────────────

/**
 * The experimental slot rotates over time. Default below is a placeholder
 * free-tier model; deployments may override it server-side with
 * STUDIO_EXPERIMENTAL_MODEL_ID without touching this file's other entries.
 */
export const EXPERIMENTAL_MODEL: StudioModel = {
  id: 'mistralai/mistral-small-3.1-24b-instruct:free',
  slot: 'experimental',
  name: 'R1 Experimental',
  provider: 'OpenRouter',
  capabilities: ['text', 'code'],
  contextWindow: 128000,
  speed: 2,
  costTier: 'free',
  blurb: 'Rotating experimental slot — try new models here. May change or disappear.',
};

export const STUDIO_MODELS: StudioModel[] = [
  {
    id: 'google/gemma-4-26b-a4b-it:free',
    slot: 'general',
    name: 'R1 General',
    provider: 'OpenRouter',
    capabilities: ['text', 'code', 'reasoning', 'vision'],
    contextWindow: 262144,
    speed: 2,
    costTier: 'free',
    blurb: 'High-quality all-rounder. Solid default for most tasks.',
  },
  {
    id: 'qwen/qwen-2.5-coder-32b-instruct:free',
    slot: 'coding',
    name: 'R1 Code',
    provider: 'OpenRouter',
    capabilities: ['text', 'code'],
    contextWindow: 32768,
    speed: 2,
    costTier: 'free',
    blurb: 'Specialized coding model for larger implementations and refactors.',
  },
  {
    id: 'deepseek/deepseek-r1:free',
    slot: 'reasoning',
    name: 'R1 Reasoning',
    provider: 'OpenRouter',
    capabilities: ['text', 'code', 'reasoning'],
    contextWindow: 64000,
    speed: 1,
    costTier: 'free',
    blurb: 'Thinks step-by-step. Best for hard debugging and architecture.',
  },
  {
    id: 'google/gemini-2.0-flash-exp:free',
    slot: 'vision',
    name: 'R1 Vision',
    provider: 'OpenRouter',
    capabilities: ['text', 'code', 'vision'],
    contextWindow: 1048576,
    speed: 3,
    costTier: 'free',
    blurb: 'Multimodal model — analyzes screenshots and design mockups.',
  },
  {
    id: 'meta-llama/llama-3.3-70b-instruct:free',
    slot: 'fast',
    name: 'R1 Fast',
    provider: 'OpenRouter',
    capabilities: ['text', 'code'],
    contextWindow: 65536,
    speed: 3,
    costTier: 'free',
    blurb: 'Quick edits and small changes with minimal latency.',
  },
  EXPERIMENTAL_MODEL,
];

/** Sentinel id for the AUTO/Recommended router. */
export const AUTO_MODEL_ID = 'auto';

const SLOT_ORDER: ModelSlot[] = ['general', 'coding', 'reasoning', 'vision', 'fast', 'experimental'];

export function modelsBySlot(): Array<{ slot: ModelSlot; label: string; models: StudioModel[] }> {
  const labels: Record<ModelSlot, string> = {
    general: 'General',
    coding: 'Advanced Coding',
    reasoning: 'Reasoning',
    vision: 'Multimodal / Vision',
    fast: 'Fast',
    experimental: 'Experimental',
  };
  return SLOT_ORDER.map((slot) => ({
    slot,
    label: labels[slot],
    models: STUDIO_MODELS.filter((m) => m.slot === slot),
  }));
}

export function findModel(id: string): StudioModel | null {
  return STUDIO_MODELS.find((m) => m.id === id) ?? null;
}

export function defaultModelId(): string {
  return STUDIO_MODELS[0].id;
}

// ─── AUTO router ─────────────────────────────────────────────────────────────

/**
 * Pick a concrete model from task signals. Pure and deterministic.
 * Priority: images → vision; debug → reasoning; build → coding; edit → fast;
 * explain → general; explicit experimental request → experimental slot.
 * Unknown/absent signals fall back to the general slot.
 */
export function resolveAutoModel(signals: RoutingSignals): StudioModel {
  if (signals.hasImages) {
    const vision = STUDIO_MODELS.find((m) => m.capabilities.includes('vision'));
    if (vision) return vision;
  }
  switch (signals.task) {
    case 'debug': {
      const reasoning = STUDIO_MODELS.find((m) => m.capabilities.includes('reasoning'));
      if (reasoning) return reasoning;
      break;
    }
    case 'build':
    case 'experimental': {
      const target =
        signals.task === 'experimental'
          ? STUDIO_MODELS.find((m) => m.slot === 'experimental')
          : STUDIO_MODELS.find((m) => m.slot === 'coding');
      if (target) return target;
      break;
    }
    case 'edit': {
      const fast = STUDIO_MODELS.find((m) => m.slot === 'fast');
      if (fast) return fast;
      break;
    }
    default:
      break;
  }
  return STUDIO_MODELS[0];
}

/**
 * Resolve a user selection to a concrete model id.
 * 'auto' routes by signals; anything else must exist in the registry
 * (unknown ids fall back to auto-routing rather than failing).
 */
export function resolveModelId(selection: string, signals: RoutingSignals): string {
  if (selection === AUTO_MODEL_ID) return resolveAutoModel(signals).id;
  return findModel(selection)?.id ?? resolveAutoModel(signals).id;
}

// ─── Server allowlist ────────────────────────────────────────────────────────

/**
 * Server-side allowlist for /api/studio/ai/chat. Client-supplied model ids
 * are NEVER trusted; only ids present here (plus the optional env override
 * for the rotating experimental slot) may reach OpenRouter.
 */
export function studioAllowedModelIds(): Set<string> {
  const ids = new Set(STUDIO_MODELS.map((m) => m.id));
  const override = typeof process !== 'undefined' ? process.env.STUDIO_EXPERIMENTAL_MODEL_ID : undefined;
  if (override && override.trim()) ids.add(override.trim());
  return ids;
}

/**
 * Fallback chain when the requested model is unavailable (429/5xx/404):
 * requested → general → fast → coding. All members are allowlisted ids.
 */
export function fallbackChainFor(requestedId: string): string[] {
  const chain = [
    requestedId,
    ...STUDIO_MODELS.filter((m) => m.slot === 'general' || m.slot === 'fast' || m.slot === 'coding').map((m) => m.id),
  ];
  return [...new Set(chain)];
}
