// ─── Visual critic boundary: the only path to an image-based verdict ─────────
// Phase 7 may use a vision model, but only as a *critic over real pixels*, and
// only through the existing provider layer. This module defines that boundary
// so the integration can never be confused with the deterministic checks:
//
//   • availability is explicit — a provider/model that does not advertise
//     vision is `unavailable`, and the caller must then say "not assessed"
//     instead of relabelling DOM checks as visual judgement;
//   • cost is bounded — exactly one image, one user turn, a small token cap,
//     temperature 0, and a hard byte ceiling on the screenshot;
//   • the response is strictly parsed — observations and concrete concerns
//     only. Any numeric "score" or unknown field is rejected, so the model
//     cannot smuggle in a fabricated quality grade.
//
// This module performs no network call by itself. It is exercised in tests with
// an injected provider client. In this environment no vision-capable connection
// is configured, so the app reports visual evaluation as unavailable.

import type {
  CompletionMessage,
  CompletionRequest,
  CompletionResult,
  ProviderClient,
  ResolvedConnection,
} from '@/lib/ai/providers';

/** Maximum screenshot payload accepted (base64 data URL). */
export const MAX_VISUAL_PACKET_BYTES = 2 * 1024 * 1024;
/** Small, bounded critic response. */
export const VISUAL_CRITIC_MAX_TOKENS = 600;
/** One image call is cheap; two minutes is generous and bounded. */
export const VISUAL_CRITIC_TIMEOUT_MS = 120_000;

export interface VisualEvidencePacket {
  slideId: string;
  /** A `data:image/png;base64,...` URL of the rendered slide. */
  imageDataUrl: string;
  width: number;
  height: number;
  /** Text that was actually on the slide, for grounding the critique. */
  outline: string;
}

export interface VisualCritique {
  slideId: string;
  /** Free-form observations that are visibly true in the image. */
  observations: string[];
  /** Concrete problems, each tied to what is visible. */
  concerns: Array<{ kind: string; detail: string }>;
  model: string;
}

export type CriticAvailability =
  | { available: true; model: string }
  | { available: false; reason: string };

export interface CriticResolutionInput {
  client: ProviderClient | null;
  connection: ResolvedConnection | null;
  model: string | null;
  /** Model capability from the provider registry/curation layer. */
  modelSupportsVision: boolean;
}

/**
 * Resolve whether a genuine image-based critic can run. Anything missing is a
 * refusal with a reason, never a silent fallback to deterministic checks.
 */
export function resolveVisualCritic(input: CriticResolutionInput): CriticAvailability {
  if (!input.client) return { available: false, reason: 'no provider client is available' };
  if (!input.connection) return { available: false, reason: 'no provider connection is configured' };
  if (!input.model) return { available: false, reason: 'no vision model is selected' };
  if (!input.modelSupportsVision) {
    return { available: false, reason: `model ${input.model} does not advertise vision input` };
  }
  return { available: true, model: input.model };
}

export type PacketResult =
  | { ok: true; packet: VisualEvidencePacket }
  | { ok: false; reason: string };

/** Build a bounded critic packet from a rendered slide screenshot. */
export function buildVisualEvidencePacket(input: {
  slideId: string;
  imageDataUrl: string;
  width: number;
  height: number;
  outline: string;
}): PacketResult {
  if (!input.slideId) return { ok: false, reason: 'the screenshot has no slide id' };
  if (!/^data:image\/(png|jpeg|webp);base64,/.test(input.imageDataUrl)) {
    return { ok: false, reason: 'the screenshot is not a base64 image data URL' };
  }
  if (input.imageDataUrl.length > MAX_VISUAL_PACKET_BYTES) {
    return { ok: false, reason: `the screenshot exceeds the ${MAX_VISUAL_PACKET_BYTES} byte critic ceiling` };
  }
  if (!(input.width > 0) || !(input.height > 0)) {
    return { ok: false, reason: 'the screenshot has no usable dimensions' };
  }
  return {
    ok: true,
    packet: {
      slideId: input.slideId,
      imageDataUrl: input.imageDataUrl,
      width: input.width,
      height: input.height,
      outline: input.outline.slice(0, 4000),
    },
  };
}

const SYSTEM_PROMPT = [
  'You are a presentation design critic. You are given ONE rendered slide image and the text it contains.',
  'Report only what is visibly true in the image.',
  'Return strict JSON: {"observations": string[], "concerns": [{"kind": string, "detail": string}]}.',
  'Allowed concern kinds: hierarchy, layout, typography, contrast, spacing, density, coherence, imagery, chart.',
  'Do NOT return a numeric score, a rating, or a pass/fail verdict.',
  'If the image is illegible or you cannot judge, return empty arrays rather than guessing.',
].join('\n');

function userMessage(packet: VisualEvidencePacket): CompletionMessage {
  return {
    role: 'user',
    content: [
      {
        type: 'text',
        text: [
          `Slide ${packet.slideId} rendered at ${packet.width}x${packet.height}.`,
          'Text on the slide:',
          packet.outline || '(no text)',
        ].join('\n'),
      },
      { type: 'image', dataUrl: packet.imageDataUrl },
    ],
  };
}

/**
 * Parse a critic response. Strict by design: an unknown shape, a numeric score,
 * or an empty payload is `null` (no verdict), because a malformed answer is not
 * evidence.
 */
export function parseVisualCritique(text: string, slideId: string, model: string): VisualCritique | null {
  let raw: unknown;
  try {
    raw = JSON.parse(text.trim());
  } catch {
    return null;
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) return null;
  const record = raw as Record<string, unknown>;

  // Reject any attempt to smuggle a score or verdict into the payload.
  for (const forbidden of ['score', 'rating', 'grade', 'pass', 'verdict', 'quality']) {
    if (forbidden in record) return null;
  }

  const observations = Array.isArray(record.observations)
    ? record.observations.filter((v): v is string => typeof v === 'string' && v.trim().length > 0)
    : null;
  const concernsRaw = Array.isArray(record.concerns) ? record.concerns : null;
  if (!observations || !concernsRaw) return null;

  const concerns: VisualCritique['concerns'] = [];
  for (const entry of concernsRaw) {
    if (typeof entry !== 'object' || entry === null || Array.isArray(entry)) return null;
    const c = entry as Record<string, unknown>;
    if (typeof c.kind !== 'string' || typeof c.detail !== 'string') return null;
    if (c.kind.trim().length === 0 || c.detail.trim().length === 0) return null;
    concerns.push({ kind: c.kind.trim(), detail: c.detail.trim() });
  }

  return { slideId, observations, concerns, model };
}

/**
 * Ask the injected provider client for one bounded critique. Returns `null`
 * when the response cannot be parsed; callers must treat that as "not assessed"
 * rather than as approval.
 */
export async function critiqueVisualPacket(input: {
  client: ProviderClient;
  connection: ResolvedConnection;
  model: string;
  packet: VisualEvidencePacket;
  signal?: AbortSignal;
}): Promise<VisualCritique | null> {
  const request: CompletionRequest = {
    model: input.model,
    messages: [{ role: 'system', content: SYSTEM_PROMPT }, userMessage(input.packet)],
    temperature: 0,
    maxTokens: VISUAL_CRITIC_MAX_TOKENS,
    timeoutMs: VISUAL_CRITIC_TIMEOUT_MS,
    ...(input.signal ? { signal: input.signal } : {}),
  };

  let result: CompletionResult;
  try {
    result = await input.client.generate(input.connection, request);
  } catch {
    return null;
  }
  return parseVisualCritique(result.text, input.packet.slideId, input.model);
}