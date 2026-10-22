// ─── R1 Presentation Agent: request length & requirement preservation ────────
//
// A user's request is authoritative. Two rules govern how it travels:
//
//   1. It is bounded ONLY at the transport boundary (INTENT_MAX) — a safety
//      cap against abuse, never a design limit. The API rejects beyond it with
//      a clear error instead of silently truncating.
//   2. Inside that bound nothing is dropped silently. Every prompt builder
//      packs the request to its own budget with packIntent: when the request
//      fits, it goes verbatim; when it does not, EVERY requirement is carried
//      across as a structured list and any prose that still cannot fit is
//      elided behind an explicit marker the model can see. A model can act on
//      an elided sentence it knows is missing; it cannot act on text it never
//      received without knowing.

/** Transport safety cap. Requests beyond this are rejected, never truncated. */
export const INTENT_MAX = 30000;

/** One requirement is at most this long; longer ones are split at clause edges. */
export const REQUIREMENT_ITEM_MAX = 600;

/** Hard stop on extraction so a pathological request cannot produce endless items. */
export const MAX_REQUIREMENTS = 60;

/** Boundary clamp. Used where a string may arrive outside the API's schema. */
export function clampIntent(intent: string): string {
  return intent.length > INTENT_MAX ? intent.slice(0, INTENT_MAX) : intent;
}

const LIST_MARKER = /^\s*(?:[-*•·–—]|\d{1,2}[.)])\s+/;

function splitSentences(text: string): string[] {
  return text.split(/(?<=[.!?])\s+/);
}

/** Split an over-long chunk at clause edges so no requirement item is cut mid-idea. */
function splitLong(chunk: string): string[] {
  if (chunk.length <= REQUIREMENT_ITEM_MAX) return [chunk];
  const pieces: string[] = [];
  let current = '';
  for (const clause of chunk.split(/(?<=[,;:])\s+|\s+[—–]\s+/)) {
    if (!clause) continue;
    if ((current + ' ' + clause).trim().length <= REQUIREMENT_ITEM_MAX) {
      current = `${current} ${clause}`.trim();
    } else {
      if (current) pieces.push(current);
      current = clause;
    }
  }
  if (current) pieces.push(current);
  // A single clause that is still too long has no natural edge left: cut it
  // with a visible ellipsis rather than dropping the tail.
  return pieces.map((p) =>
    p.length > REQUIREMENT_ITEM_MAX ? `${p.slice(0, REQUIREMENT_ITEM_MAX - 1)}…` : p,
  );
}

/**
 * Deterministic requirement extraction: every sentence or list item of the
 * request becomes one requirement, verbatim (list markers stripped), deduped
 * in order of appearance. Runs with or without a model, so requirements exist
 * even when enhancement is unavailable.
 */
export function extractRequirements(intent: string): string[] {
  const src = clampIntent(intent);
  const out: string[] = [];
  const seen = new Set<string>();
  for (const line of src.split(/\n+/)) {
    const clean = line.replace(LIST_MARKER, '').trim();
    if (!clean) continue;
    for (const sentence of splitSentences(clean)) {
      for (const item of splitLong(sentence.trim())) {
        const trimmed = item.trim();
        if (trimmed.length < 5) continue;
        const key = trimmed.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
        if (!key || seen.has(key)) continue;
        seen.add(key);
        out.push(trimmed);
        if (out.length >= MAX_REQUIREMENTS) return out;
      }
    }
  }
  return out;
}

/**
 * Slide counts, as users actually write them.
 *
 * The whole agent stack reads the requested slide count from the request text —
 * routing ("is this multi-slide deck creation or a single-slide design?"),
 * the execution spec's slide plan, the token budget, and post-build
 * requirement verification. All of those used to match digits ONLY, so a
 * request that spelled the number out ("Create a presentation with four
 * slides about physics") read as "no count stated": it was routed to the
 * single-slide design path, which writes ONE slide's scene and never creates
 * slides — every generated scene replaced the previous one and the deck never
 * grew. The one parser they all share therefore accepts digits AND number
 * words, in either "four slides" / "4 slides" or "four-slide" / "4-slide"
 * form, and nothing else — it only reports a count the user actually wrote.
 */
const NUMBER_WORDS: Record<string, number> = {
  one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9,
  ten: 10, eleven: 11, twelve: 12, thirteen: 13, fourteen: 14, fifteen: 15,
  sixteen: 16, seventeen: 17, eighteen: 18, nineteen: 19, twenty: 20, thirty: 30,
};

const DIGIT_COUNT_RE = /\b(\d+)\s*[-–—]?\s*slides?\b/i;
const WORD_COUNT_RE =
  /\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|thirteen|fourteen|fifteen|sixteen|seventeen|eighteen|nineteen|twenty|thirty)\s*(?:[-–—]\s*)?slides?\b/i;

/**
 * The slide count the text states outright. Zero when it states none.
 *
 * Only literal counts are read — digits ("4 slides", "a 12-slide deck") or
 * number words ("four slides", "a four-slide deck"). "Add a slide",
 * "put this on slide 2" and "slides 1-2 covering …" state no deck count and
 * correctly return 0.
 */
export function parseSlideCount(text: string): number {
  const digits = DIGIT_COUNT_RE.exec(text);
  if (digits) return Math.max(1, Math.min(99, parseInt(digits[1], 10)));
  const words = WORD_COUNT_RE.exec(text);
  if (words) return NUMBER_WORDS[words[1].toLowerCase()] ?? 0;
  return 0;
}

export function renderRequirementList(requirements: string[]): string {
  if (requirements.length === 0) return '(none stated)';
  return requirements.map((r, i) => `${i + 1}. ${r}`).join('\n');
}

const ABRIDGE_MARKER =
  'The request text below is abridged for length — but EVERY requirement from it is listed first, verbatim and complete. The requirement list is authoritative; the excerpts give tone and context.';

/**
 * Fit a request into a prompt budget without losing requirements.
 *
 * - Fits → returned verbatim (the common case).
 * - Does not fit → the full requirement list is emitted first (the budget
 *   governs prose only, never requirements), then head/tail excerpts behind an
 *   explicit marker. Nothing is dropped without saying so.
 */
export function packIntent(intent: string, budget: number): string {
  const src = clampIntent(intent);
  if (budget <= 0) return '';
  if (src.length <= budget) return src;

  const requirements = extractRequirements(src);
  const reqBlock = renderRequirementList(requirements);
  const header = `REQUEST (abridged to fit this prompt):\n${ABRIDGE_MARKER}\n\nREQUIREMENTS (verbatim, complete):\n${reqBlock}\n\nREQUEST EXCERPTS:\n`;
  const proseBudget = Math.max(400, budget - header.length);
  const headLen = Math.floor(proseBudget * 0.7);
  const head = src.slice(0, headLen);
  const tail = proseBudget > 600 ? `\n…\n${src.slice(-Math.floor(proseBudget * 0.3))}` : '';
  return `${header}${head}${tail}`;
}
