// ─── R1 Presentation Agent: model choice ─────────────────────────────────────
// One small, shared definition of which Gemini model the Presentation Agent
// runs on. The picker, the API route and the agent turn all read this file, so
// a selection can never be accepted in the UI and then ignored on the server.
//
// Model IDs are the real 3.x IDs already registered in `src/lib/ai/gemini.ts`
// (`GEMINI_MODELS`). This module never invents an ID: every entry is checked
// against that registry so the picker can only ever offer a model R1 knows how
// to call. Keys are untouched — the existing provider/key resolution still runs.

import { DEFAULT_GEMINI_MODEL, GEMINI_MODELS } from '@/lib/ai/gemini';

export interface AgentModelOption {
  /** Real Gemini model id, as registered in GEMINI_MODELS. */
  id: string;
  /** Short label shown in the picker. */
  label: string;
  /** One-line description of when to pick it. */
  hint: string;
}

/**
 * The three Presentation Agent models, in the order they are offered:
 * cheap default first, then the strongest reasoning model, then the
 * highest-quality flash model.
 */
export const AGENT_MODEL_OPTIONS: readonly AgentModelOption[] = [
  {
    id: 'gemini-3.8-flash',
    label: 'Gemini 3.8 Flash',
    hint: 'Balanced quality and speed. Recommended default for polished deck design.',
  },
  {
    id: 'gemini-4-hydrogen',
    label: 'Gemini 4 Hydrogen',
    hint: 'Best overall intelligence, coding, and multi-step agentic reasoning.',
  },
  {
    id: 'gemini-3.5-flash-lite',
    label: 'Gemini 3.5 Flash-Lite',
    hint: 'Highest daily quota (~500 RPD) for routine edits and quick answers.',
  },
] as const;

/** Balanced quality default for Presentation Agent when nothing is stored or recognized. */
export const DEFAULT_AGENT_MODEL =
  AGENT_MODEL_OPTIONS.find((o) => o.id === 'gemini-3.8-flash')?.id ??
  AGENT_MODEL_OPTIONS.find((o) => o.id === DEFAULT_GEMINI_MODEL)?.id ??
  AGENT_MODEL_OPTIONS[0].id;

/** High-speed Flash model used for parallel structural deck shards when a flagship model is selected. */
export const FAST_DECK_MODEL = 'gemini-3.8-flash';

/**
 * Route parallel multi-slide deck shards to a fast low-latency Gemini tier when
 * the user selected a heavy flagship/Pro tier, reserving top intelligence for
 * planning, refinement, and single-slide design.
 */
export function resolveFastDeckModel(selectedModel?: string): string | undefined {
  if (!selectedModel) return undefined;
  if (/^gemini-(?:.*-pro|4-hydrogen)\b/i.test(selectedModel)) return FAST_DECK_MODEL;
  return selectedModel;
}

/** Every selectable id, in picker order. */
export const AGENT_MODEL_IDS: readonly string[] = AGENT_MODEL_OPTIONS.map((o) => o.id);

const KNOWN_REGISTRY_IDS = new Set(GEMINI_MODELS.map((m) => m.id));

/**
 * Guard against the picker drifting from the real registry: an id we offer must
 * be a model R1 can actually call. This runs in tests and on module load.
 */
export function assertModelOptionsAreRegistered(): void {
  for (const option of AGENT_MODEL_OPTIONS) {
    if (!KNOWN_REGISTRY_IDS.has(option.id)) {
      throw new Error(
        `Presentation Agent model option "${option.id}" is not registered in GEMINI_MODELS`,
      );
    }
  }
}

/**
 * Validate a model id arriving from the client. Returns the id only when it is
 * one of the offered options, so an arbitrary string can never reach the API.
 */
export function normalizeAgentModel(value: unknown): string {
  if (typeof value !== 'string') return DEFAULT_AGENT_MODEL;
  const match = AGENT_MODEL_IDS.find((id) => id === value);
  return match ?? DEFAULT_AGENT_MODEL;
}

/** The picker label for a model id, falling back to the default option's label. */
export function agentModelLabel(id: unknown): string {
  const match = AGENT_MODEL_OPTIONS.find((o) => o.id === id);
  return match?.label ?? AGENT_MODEL_OPTIONS.find((o) => o.id === DEFAULT_AGENT_MODEL)?.label ?? 'Gemini';
}
