// ─── Provider presets — the built-in providers Settings can add ────────────
//
// Presets are UI metadata only: the protocol, auth scheme and base URL of a
// built-in provider always come from the server registry (GET /api/ai/providers),
// so a preset never configures infrastructure. A user adds a provider by
// supplying an API key and, optionally, three model IDs — never a base URL.
//
// Extensibility: adding a built-in provider means adding a definition to
// src/lib/ai/providers/builtin.ts. Settings then offers it automatically with
// empty model slots; an entry here only enriches it with default slot values
// and a blurb. Nothing in Settings, the API routes or model resolution needs to
// change.

import type { MessageKey } from '@/lib/i18n/provider';
import { MODEL_SLOT_COUNT } from '@/lib/ai/model-slots';

export const GEMINI_PRESET_ID = 'gemini';

/** The Gemini defaults that ship with the product — still user-editable. */
export const GEMINI_DEFAULT_MODEL_IDS = [
  'gemini-4-hydrogen',
  'gemini-3.8-flash',
  'gemini-3.5-flash-lite',
] as const;

export interface ProviderPreset {
  id: string;
  defaultModelIds: readonly string[];
  blurbKey: MessageKey;
}

export const PROVIDER_PRESETS: readonly ProviderPreset[] = [
  {
    id: GEMINI_PRESET_ID,
    defaultModelIds: GEMINI_DEFAULT_MODEL_IDS,
    blurbKey: 'settings.providerBlurbGemini',
  },
  { id: 'openrouter', defaultModelIds: [], blurbKey: 'settings.providerBlurbOpenRouter' },
  { id: 'nvidia', defaultModelIds: [], blurbKey: 'settings.providerBlurbNvidia' },
  { id: 'groq', defaultModelIds: [], blurbKey: 'settings.providerBlurbGroq' },
];

export function presetFor(providerId: string): ProviderPreset | null {
  return PROVIDER_PRESETS.find((preset) => preset.id === providerId) ?? null;
}

export function providerBlurbKey(providerId: string): MessageKey {
  return presetFor(providerId)?.blurbKey ?? 'settings.providerBlurbGeneric';
}

/** Presentation order: curated presets first, then anything else the registry added. */
export function presetRank(providerId: string): number {
  const index = PROVIDER_PRESETS.findIndex((preset) => preset.id === providerId);
  return index === -1 ? PROVIDER_PRESETS.length : index;
}

/** Initial values for the three model-ID inputs of a provider. */
export function defaultSlotValues(providerId: string): string[] {
  const defaults = presetFor(providerId)?.defaultModelIds ?? [];
  return Array.from({ length: MODEL_SLOT_COUNT }, (_, index) => defaults[index] ?? '');
}
