import type { ModelCapability } from '@r1/contracts';

export interface ModelCapabilityConfig {
  readonly id: string;
  readonly provider: 'gemini';
  readonly capabilities: readonly ModelCapability[];
  readonly maxOutputTokens: number;
  /** Lower number = higher selection priority. */
  readonly priority: number;
}

/**
 * Static Typed Model Capability Registry (Spec §4.1).
 * A model is NEVER assumed to support a capability unless explicitly listed here.
 */
export const DEFAULT_MODEL_REGISTRY: readonly ModelCapabilityConfig[] = Object.freeze([
  {
    id: 'gemini-4-hydrogen',
    provider: 'gemini',
    capabilities: ['structured_json', 'vision', 'fast_repair'],
    maxOutputTokens: 32768,
    priority: 1,
  },
  {
    id: 'gemini-3.8-flash',
    provider: 'gemini',
    capabilities: ['structured_json', 'vision', 'fast_repair'],
    maxOutputTokens: 16384,
    priority: 2,
  },
  {
    id: 'gemini-3.5-flash-lite',
    provider: 'gemini',
    capabilities: ['structured_json', 'fast_repair'],
    maxOutputTokens: 8192,
    priority: 3,
  },
]);

/**
 * Returns only models explicitly declaring `capability`, sorted by priority ascending.
 */
export function selectCapableModels(
  registry: readonly ModelCapabilityConfig[],
  capability: ModelCapability,
): ModelCapabilityConfig[] {
  return registry
    .filter((entry) => entry.capabilities.includes(capability))
    .sort((a, b) => a.priority - b.priority);
}

/**
 * Checks whether a model explicitly supports the requested capability.
 */
export function modelSupportsCapability(
  registry: readonly ModelCapabilityConfig[],
  modelId: string,
  capability: ModelCapability,
): boolean {
  const entry = registry.find((m) => m.id === modelId);
  return entry ? entry.capabilities.includes(capability) : false;
}
