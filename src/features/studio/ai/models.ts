/**
 * R1 Studio — Gemini model registry and AUTO router (5 + 1 slots).
 *
 * CONFIGURATION-DRIVEN: no model identity is ever hardcoded into feature
 * code — features reference slots/capabilities, never a specific vendor
 * model. The "experimental" slot is expected to rotate over time; point it
 * at any Gemini model id via STUDIO_EXPERIMENTAL_MODEL_ID (server env)
 * or by editing EXPERIMENTAL_MODEL below.
 *
 * The same module is imported by:
 *   - client UI (selector, AUTO routing before the request)
 *   - server route /api/studio/ai/chat (allowlist derivation)
 * It is pure data + pure functions so both sides stay in sync.
 */

export type ModelSlot = 'general' | 'coding' | 'reasoning' | 'vision' | 'fast' | 'experimental';

export type ModelCapability = 'text' | 'code' | 'reasoning' | 'vision' | 'tool_use';

export interface StudioModel {
  /** Gemini model id — the ONLY identifier used in requests. */
  id: string;
  slot: ModelSlot;
  name: string;
  provider: string;
  capabilities: ModelCapability[];
  contextWindow: number;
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

export const EXPERIMENTAL_MODEL: StudioModel = {
  id: 'gemini-3.7-flash',
  slot: 'experimental',
  name: 'R1 Heavy',
  provider: 'Google Gemini',
  capabilities: ['text', 'code', 'reasoning'],
  contextWindow: 1048576,
  speed: 1,
  costTier: 'high',
  blurb: 'Heavy / maximum-quality fallback for genuinely difficult reasoning and agentic tasks.',
};

export const STUDIO_MODELS: StudioModel[] = [
  {
    id: 'gemini-3.5-flash-lite',
    slot: 'general',
    name: 'R1 Flash Lite',
    provider: 'Google Gemini',
    capabilities: ['text', 'code', 'reasoning', 'vision'],
    contextWindow: 1048576,
    speed: 3,
    costTier: 'low',
    blurb: 'Primary low-cost model for tutoring, summaries, document parsing, PDF processing, and high-volume requests.',
  },
  {
    id: 'gemini-3.6-flash',
    slot: 'coding',
    name: 'R1 Flash',
    provider: 'Google Gemini',
    capabilities: ['text', 'code'],
    contextWindow: 1048576,
    speed: 2,
    costTier: 'medium',
    blurb: 'Stronger coding and complex agentic execution.',
  },
  {
    id: 'gemini-3.1-pro',
    slot: 'reasoning',
    name: 'R1 Pro',
    provider: 'Google Gemini',
    capabilities: ['text', 'code', 'reasoning'],
    contextWindow: 2097152,
    speed: 1,
    costTier: 'medium',
    blurb: 'Step-by-step reasoning. Best for hard debugging and architecture.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    slot: 'vision',
    name: 'R1 Vision',
    provider: 'Google Gemini',
    capabilities: ['text', 'code', 'vision'],
    contextWindow: 1048576,
    speed: 3,
    costTier: 'low',
    blurb: 'Multimodal Gemini — analyzes screenshots, design mockups, and PDF input.',
  },
  {
    id: 'gemini-3.1-flash-lite',
    slot: 'fast',
    name: 'R1 Fast Lite',
    provider: 'Google Gemini',
    capabilities: ['text', 'code'],
    contextWindow: 1048576,
    speed: 3,
    costTier: 'low',
    blurb: 'Quick edits and small changes with minimal latency.',
  },
  EXPERIMENTAL_MODEL,
];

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

export function resolveModelId(selection: string, signals: RoutingSignals): string {
  if (selection === AUTO_MODEL_ID) return resolveAutoModel(signals).id;
  return findModel(selection)?.id ?? resolveAutoModel(signals).id;
}

// ─── Server allowlist ────────────────────────────────────────────────────────

export function studioAllowedModelIds(): Set<string> {
  const ids = new Set(STUDIO_MODELS.map((m) => m.id));
  const override = typeof process !== 'undefined' ? process.env.STUDIO_EXPERIMENTAL_MODEL_ID : undefined;
  if (override && override.trim()) ids.add(override.trim());
  // Also allow env-configured Gemini primary/fallback
  const geminiModel = typeof process !== 'undefined' ? process.env.GEMINI_MODEL : undefined;
  if (geminiModel && geminiModel.trim()) ids.add(geminiModel.trim());
  const fallback = typeof process !== 'undefined' ? process.env.GEMINI_FALLBACK_MODEL : undefined;
  if (fallback && fallback.trim()) ids.add(fallback.trim());
  return ids;
}

export function fallbackChainFor(requestedId: string): string[] {
  const chain = [
    requestedId,
    ...STUDIO_MODELS.filter((m) => m.slot === 'general' || m.slot === 'fast' || m.slot === 'coding').map((m) => m.id),
  ];
  return [...new Set(chain)];
}
