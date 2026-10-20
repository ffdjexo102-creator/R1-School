// ─── R1 Presentation Generator (phone): the brief is a pure function ─────────
// Everything the creation flow decides BEFORE it touches the network lives
// here, so it can be reasoned about and tested without a browser:
//
//   · what counts as a usable topic (the server only requires ≥1 character, so
//     a two-character "hi" would otherwise cost a full generation round-trip);
//   · the deck title derived from that topic, so the reader is not asked for a
//     second, redundant answer;
//   · the ONE intent string sent to `/api/presentations/agent`.
//
// The intent is a machine instruction, not UI copy, so its connective tissue is
// fixed English while the reader's own words — topic, audience, purpose — are
// passed through verbatim in whatever language they wrote them.
//
// Two facts about the server are load-bearing and deliberately relied on here:
//
//   1. `slides` in the intent is how the route sizes its generation token
//      budget (`/(\d+)\s*-?\s*slides?/i` → up to 32k tokens for long decks), so
//      the slide count is always stated explicitly rather than left to chance.
//   2. `set_deck_story` is the op that records topic/audience/goal/tone, so the
//      optional fields are named the way the deck's own metadata wants them.

/** Server-side ceiling on the topic field, chosen to fit a phone keyboard. */
export const TOPIC_MAX = 600;
/** Below this a "topic" cannot describe a deck; refuse it before the request. */
export const TOPIC_MIN = 8;
/** Deck title ceiling (matches the create route's own 300-char slice, shorter
 *  here because a title longer than this is not a title). */
export const TITLE_MAX = 90;

/** The route clamps a requested slide count to 1..20. */
export const SLIDE_COUNT_MIN = 1;
export const SLIDE_COUNT_MAX = 20;
/** Offered as a segmented control — four choices, not a free numeric field. */
export const SLIDE_COUNT_OPTIONS = [4, 6, 8, 12] as const;
export const DEFAULT_SLIDE_COUNT = 8;

export const BRIEF_STYLES = [
  'academic',
  'executive',
  'storytelling',
  'technical',
  'pitch',
] as const;
export type BriefStyle = (typeof BRIEF_STYLES)[number];

/**
 * How each style is expressed TO THE MODEL. Deliberately not the UI label: the
 * picker says "Executive", the instruction says what that actually means.
 */
export const STYLE_DIRECTIVES: Record<BriefStyle, string> = {
  academic: 'scholarly and precise — specific claims, named sources, no marketing language',
  executive: 'executive — lead with the decision, one idea per slide, evidence over narrative',
  storytelling: 'narrative — a clear arc with a beginning, a turn and a close',
  technical: 'technical — architecture, trade-offs and concrete numbers',
  pitch: 'persuasive — a problem, a proposed answer and the evidence for it',
};

export interface PresentationBrief {
  topic: string;
  /** Empty means "derive it from the topic" (see deriveTitle). */
  title: string;
  audience: string;
  purpose: string;
  /** Endonym of the language the DECK should be written in. */
  language: string;
  style: BriefStyle;
  slideCount: number;
}

export type TopicProblem = 'empty' | 'tooShort' | 'tooLong' | null;

/** Collapse a textarea value to the single line the brief actually means. */
export function oneLine(value: string): string {
  return String(value ?? '').replace(/\s+/g, ' ').trim();
}

/**
 * Validate a topic before spending a generation on it.
 * Returns the first problem, or `null` when the brief can be sent.
 */
export function topicProblem(raw: string): TopicProblem {
  const value = oneLine(raw);
  if (value.length === 0) return 'empty';
  if (value.length < TOPIC_MIN) return 'tooShort';
  if (value.length > TOPIC_MAX) return 'tooLong';
  return null;
}

export function isTopicValid(raw: string): boolean {
  return topicProblem(raw) === null;
}

export function clampSlideCount(value: number): number {
  if (!Number.isFinite(value)) return DEFAULT_SLIDE_COUNT;
  return Math.min(SLIDE_COUNT_MAX, Math.max(SLIDE_COUNT_MIN, Math.round(value)));
}

/**
 * Turn a topic into a deck title. Keeps the writer's own capitalisation —
 * academic topics are usually written in Title Case and flattening them to
 * sentence case would make the deck list look machine-written.
 */
export function deriveTitle(topic: string): string {
  const value = oneLine(topic);
  if (!value) return '';
  // First sentence only: a topic that runs to three lines is not a title.
  const first = value.match(/^[^.!?]+/)?.[0] ?? value;
  const trimmed = first.replace(/[\s,;:—-]+$/, '').trim();
  if (trimmed.length <= TITLE_MAX) return trimmed;
  const cut = trimmed.slice(0, TITLE_MAX - 1);
  const lastSpace = cut.lastIndexOf(' ');
  // Only honour the word boundary when it keeps most of the title; otherwise
  // a single very long word would be truncated to nothing useful.
  const body = lastSpace > TITLE_MAX * 0.5 ? cut.slice(0, lastSpace) : cut;
  return `${body.trim()}…`;
}

/**
 * The single request body the generation step sends.
 *
 * Optional fields are omitted rather than sent empty so the model is not asked
 * to honour an empty constraint. The slide count is always stated.
 */
export function composeIntent(brief: PresentationBrief): string {
  const topic = oneLine(brief.topic).slice(0, TOPIC_MAX);
  const slides = clampSlideCount(brief.slideCount);
  const audience = oneLine(brief.audience).slice(0, 240);
  const purpose = oneLine(brief.purpose).slice(0, 240);
  const language = oneLine(brief.language).slice(0, 60);

  const lines: string[] = [`Create a complete ${slides}-slide presentation about: ${topic}`];
  if (audience) lines.push(`Audience: ${audience}.`);
  if (purpose) lines.push(`Goal: ${purpose}.`);
  if (language) lines.push(`Write every slide in ${language}.`);
  lines.push(`Style: ${STYLE_DIRECTIVES[brief.style]}.`);
  lines.push(
    `The deck is empty — create all ${slides} slides from scratch, give each one a distinct job, ` +
      'and record the deck story with set_deck_story.',
  );
  return lines.join('\n');
}

/** The brief the flow opens with: nothing configured except the slide count. */
export function emptyBrief(language: string): PresentationBrief {
  return {
    topic: '',
    title: '',
    audience: '',
    purpose: '',
    language,
    style: 'academic',
    slideCount: DEFAULT_SLIDE_COUNT,
  };
}

// ── Real pipeline results, read back without inventing anything ─────────────

export interface PipelineCounts {
  created: number;
  modified: number;
  deleted: number;
}

type Summary = Record<string, unknown> | null | undefined;

function num(summary: Summary | undefined, key: string): number {
  const value = Number(summary?.[key] ?? 0);
  return Number.isFinite(value) ? value : 0;
}

/**
 * The server's own human-readable lines when it sent any, else the same
 * fallback the desktop agent panel builds from the operation counters.
 */
export function summaryLines(summary: Summary | undefined): string[] {
  if (!summary) return [];
  if (Array.isArray(summary.lines) && summary.lines.length > 0) {
    return (summary.lines as string[]).slice(0, 6).filter((l) => typeof l === 'string');
  }
  const out: string[] = [];
  // Verb, then the noun in BOTH numbers. Deriving the singular by trimming an
  // "s" off the verb (the shape the desktop panel uses) produces "Modify 1
  // Modify" for a one-element edit, which is exactly the kind of small lie a
  // results card should never print.
  const add = (n: number, verb: string, one: string, many: string) => {
    if (n > 0) out.push(`${verb} ${n} ${n === 1 ? one : many}`);
  };
  add(num(summary, 'createdSlides'), 'Create', 'slide', 'slides');
  add(num(summary, 'createdElements'), 'Add', 'element', 'elements');
  add(num(summary, 'modifiedElements'), 'Modify', 'element', 'elements');
  add(num(summary, 'deletedElements'), 'Delete', 'element', 'elements');
  add(num(summary, 'deletedSlides'), 'Delete', 'slide', 'slides');
  return out;
}

export function summaryCounts(summary: Summary | undefined): PipelineCounts {
  return {
    created: num(summary, 'createdSlides') + num(summary, 'createdElements'),
    modified: num(summary, 'modifiedElements'),
    deleted: num(summary, 'deletedElements') + num(summary, 'deletedSlides'),
  };
}

/** "+3  ~2  −1" — the same compact ledger the desktop panel prints. */
export function countsLine(counts: PipelineCounts): string {
  return [
    counts.created > 0 ? `+${counts.created}` : '',
    counts.modified > 0 ? `~${counts.modified}` : '',
    counts.deleted > 0 ? `−${counts.deleted}` : '',
  ]
    .filter(Boolean)
    .join('  ');
}

export interface QualityReport {
  inspected: number;
  passes: number;
  resolved: number;
  remaining: number;
  notes: string[];
  requirements?: { checked: number; unmet: string[] };
}

/** Narrow the route's `quality` payload, tolerating an absent/garbled value. */
export function readQuality(value: unknown): QualityReport | null {
  if (!value || typeof value !== 'object') return null;
  const q = value as Record<string, unknown>;
  const req = (q.requirements ?? null) as Record<string, unknown> | null;
  const unmet = Array.isArray(req?.unmet) ? (req?.unmet as unknown[]).slice(0, 3).map(String) : [];
  return {
    inspected: num(q, 'inspected'),
    passes: num(q, 'passes'),
    resolved: num(q, 'resolved'),
    remaining: num(q, 'remaining'),
    notes: Array.isArray(q.notes) ? (q.notes as unknown[]).slice(0, 2).map(String) : [],
    ...(unmet.length > 0 ? { requirements: { checked: num(req, 'checked'), unmet } } : {}),
  };
}

/** Pull the server's own error messages out of an agent response body. */
export function errorMessages(data: unknown, status: number, fallback: string): string[] {
  const d = data as { errors?: { message?: string }[]; error?: string } | null;
  if (d && Array.isArray(d.errors) && d.errors.length > 0) {
    return d.errors.slice(0, 3).map((e) => e?.message || fallback);
  }
  if (d && typeof d.error === 'string' && d.error) return [d.error];
  return [`${fallback} (${status}).`];
}

/** `m:ss` — a real elapsed reading, used only while a request is in flight. */
export function formatElapsed(ms: number): string {
  const total = Math.max(0, Math.floor(ms / 1000));
  const minutes = Math.floor(total / 60);
  const seconds = total % 60;
  return `${minutes}:${String(seconds).padStart(2, '0')}`;
}