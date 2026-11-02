// ─── Realistic generated deck: the Phase 7 end-to-end regression input ───────
// The user's latest failed presentation was not available in this repository
// (no stored deck artifact, no saved agent transcript), so this is NOT a replay
// of that failure. It is a representative request of the kind the agent
// receives, built by the REAL pipeline (`runPipeline` → validate → translate →
// apply) with the ops a generated deck contains: title, agenda, context,
// metrics, a chart, a timeline, an image slot, a quote, a risk table and a
// closing.
//
// The deck is deliberately *clean*: the browser regression first proves it is
// fully verified, and only then does it apply real revisions (real ops through
// the same pipeline) to exercise stale detection, targeted repair and honest
// failure. That ordering matters — a defect injected before the first pass
// would prove nothing about detection.

import {
  createPresentation,
  textToPlain,
  type Presentation,
  type TextContent,
} from '@/lib/presentations/schema';
import type { AgentOp } from '@/lib/presentations/agent/ops-schema';
import { runPipeline } from '@/lib/presentations/agent/pipeline';

export { VisionLedger } from '@/lib/presentations/agent/vision-ledger';
export { runVisionRepairLoop } from '@/lib/presentations/agent/vision-repair';
export { analyzeVisualQuality } from '@/lib/presentations/agent/visual-quality';
export { resolveVisualCritic } from '@/lib/presentations/agent/visual-critic';
export { buildRenderVerification, renderVerificationViolations } from '@/lib/presentations/render-verification';

/** The brief this deck answers, verbatim. */
export const REAL_REQUEST =
  'Create a 10-slide deck for the R1 School fall-term readiness review for the leadership team: '
  + 'title, agenda, where we are, the numbers, weekly active students chart, term timeline, '
  + 'classroom pilot, a quote from the Head of Curriculum, open risks, and next steps.';

export interface RealSlide {
  key: string;
  name: string;
  note: string;
}

export const REAL_SLIDES: RealSlide[] = [
  { key: 'title', name: 'Title', note: 'dark cover, heading + subtitle' },
  { key: 'agenda', name: 'Agenda', note: 'heading + four-item list' },
  { key: 'context', name: 'Where we are', note: 'heading, paragraph, accent rule' },
  { key: 'metrics', name: 'The numbers', note: 'heading + three stat cards' },
  { key: 'chart', name: 'Weekly active students', note: 'heading + bar chart' },
  { key: 'timeline', name: 'Term timeline', note: 'heading + four-event timeline' },
  { key: 'pilot', name: 'Classroom pilot', note: 'heading, image slot, caption' },
  { key: 'quote', name: 'Quote', note: 'dark slide, quote + attribution' },
  { key: 'risks', name: 'Open risks', note: 'heading + risk table + note' },
  { key: 'closing', name: 'Next steps', note: 'dark closing, heading + list' },
];

const INK = '#0f172a';
const MUTED = '#334155';
const LIGHT = '#f8fafc';
const DARK = '#0b1220';
const DARK_MUTED = '#cbd5e1';
const ACCENT = '#0f766e';

function richText(
  lines: string[],
  options: { size: number; color: string; bold?: boolean; lineHeight?: number; spaceAfter?: number },
): TextContent {
  return {
    paragraphs: lines.map((line) => ({
      id: '',
      runs: [{
        text: line,
        fontFamily: 'Inter',
        fontSize: options.size,
        weight: options.bold ? 'bold' : 'normal',
        italic: false,
        underline: false,
        color: options.color,
      }],
      ...(options.spaceAfter === undefined ? {} : { spaceAfter: options.spaceAfter }),
    })),
    alignment: 'start',
    lineHeight: options.lineHeight ?? 1.25,
    letterSpacing: 0,
    overflow: 'visible',
    autoFit: false,
  };
}

/** The ops a generated deck is made of — all geometry on the 8 px grid. */
export const REAL_OPS: AgentOp[] = [
  // 1 — cover
  { op: 'create_slide', ref: 'title', name: 'Title' },
  { op: 'set_slide_background', slideId: 'title', fill: DARK },
  {
    op: 'add_element', slideRef: 'title', kind: 'heading', ref: 'title-head',
    x: 96, y: 192, w: 1000, h: 144,
    props: { text: richText(['Fall term readiness'], { size: 64, color: '#ffffff', bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'title', kind: 'paragraph', ref: 'title-sub',
    x: 96, y: 352, w: 800, h: 48,
    props: { text: richText(['Leadership review · September 2026'], { size: 28, color: DARK_MUTED }) },
  },

  // 2 — agenda
  { op: 'create_slide', ref: 'agenda', name: 'Agenda' },
  {
    op: 'add_element', slideRef: 'agenda', kind: 'heading', ref: 'agenda-head',
    x: 96, y: 80, w: 880, h: 96,
    props: { text: richText(['What we will cover'], { size: 48, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'agenda', kind: 'list', ref: 'agenda-list',
    x: 96, y: 208, w: 800, h: 320,
    props: {
      text: richText(
        ['Where the term stands', 'The numbers behind the plan', 'What the pilot taught us', 'Risks and next steps'],
        { size: 24, color: MUTED, spaceAfter: 20 },
      ),
    },
  },

  // 3 — context
  { op: 'create_slide', ref: 'context', name: 'Where we are' },
  {
    op: 'add_element', slideRef: 'context', kind: 'heading', ref: 'context-head',
    x: 96, y: 80, w: 880, h: 96,
    props: { text: richText(['Where we are'], { size: 48, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'context', kind: 'paragraph', ref: 'context-body',
    x: 96, y: 208, w: 1088, h: 176,
    props: {
      text: richText(
        [
          'Enrolment is ahead of plan and every programme is staffed.',
          'The open question is consistency: lesson quality still depends on who teaches it.',
        ],
        { size: 24, color: MUTED },
      ),
    },
  },
  {
    op: 'add_element', slideRef: 'context', kind: 'rounded-rect', ref: 'context-rule',
    x: 96, y: 424, w: 160, h: 8,
    props: { appearance: { fill: ACCENT } },
  },

  // 4 — metrics
  { op: 'create_slide', ref: 'metrics', name: 'The numbers' },
  { op: 'set_slide_background', slideId: 'metrics', fill: LIGHT },
  {
    op: 'add_element', slideRef: 'metrics', kind: 'heading', ref: 'metrics-head',
    x: 96, y: 64, w: 880, h: 88,
    props: { text: richText(['The numbers'], { size: 44, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'metrics', kind: 'stat-card', ref: 'metric-a',
    x: 96, y: 208, w: 320, h: 192,
    props: { text: richText(['94%', 'assignment completion'], { size: 24, color: INK }) },
  },
  {
    op: 'add_element', slideRef: 'metrics', kind: 'stat-card', ref: 'metric-b',
    x: 480, y: 208, w: 320, h: 192,
    props: { text: richText(['12', 'new courses published'], { size: 24, color: INK }) },
  },
  {
    op: 'add_element', slideRef: 'metrics', kind: 'stat-card', ref: 'metric-c',
    x: 864, y: 208, w: 320, h: 192,
    props: { text: richText(['3', 'open risks this term'], { size: 24, color: INK }) },
  },

  // 5 — chart
  { op: 'create_slide', ref: 'chart', name: 'Weekly active students' },
  {
    op: 'add_element', slideRef: 'chart', kind: 'heading', ref: 'chart-head',
    x: 96, y: 64, w: 880, h: 88,
    props: { text: richText(['Weekly active students'], { size: 44, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'chart', kind: 'bar-chart', ref: 'chart-bars',
    // The chart SVG is 560×320 with no intrinsic CSS size, so the browser lays
    // it out at the box width and derives height (864 × 320/560 ≈ 494). The box
    // must therefore be at least that tall, or the axis labels are clipped by
    // the stage — a real defect the inspector correctly reports.
    x: 208, y: 176, w: 864, h: 512,
    props: {
      chartData: {
        labels: ['W1', 'W2', 'W3', 'W4', 'W5', 'W6'],
        series: [
          { name: 'This term', values: [820, 910, 1040, 1180, 1260, 1310], color: ACCENT },
          { name: 'Last term', values: [780, 800, 860, 900, 940, 960], color: '#94a3b8' },
        ],
      },
    },
  },

  // 6 — timeline
  { op: 'create_slide', ref: 'timeline', name: 'Term timeline' },
  {
    op: 'add_element', slideRef: 'timeline', kind: 'heading', ref: 'timeline-head',
    x: 96, y: 64, w: 880, h: 88,
    props: { text: richText(['Term timeline'], { size: 44, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'timeline', kind: 'timeline', ref: 'timeline-body',
    x: 96, y: 184, w: 1088, h: 416,
    props: {
      timelineData: {
        title: '',
        events: [
          { id: 'e1', label: 'Term starts', date: 'Sep 1', description: 'All programmes live' },
          { id: 'e2', label: 'Pilot review', date: 'Oct 6', description: 'Classroom findings' },
          { id: 'e3', label: 'Mid-term check', date: 'Nov 3', description: 'Progress against plan' },
          { id: 'e4', label: 'Term close', date: 'Dec 19', description: 'Outcomes report' },
        ],
      },
    },
  },

  // 7 — pilot
  { op: 'create_slide', ref: 'pilot', name: 'Classroom pilot' },
  {
    op: 'add_element', slideRef: 'pilot', kind: 'heading', ref: 'pilot-head',
    x: 96, y: 64, w: 880, h: 88,
    props: { text: richText(['Classroom pilot'], { size: 44, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'pilot', kind: 'image-slot', ref: 'pilot-image',
    x: 96, y: 176, w: 640, h: 360,
    props: { imageSlot: { subject: 'Students collaborating in a pilot classroom', aspect: '16:9' } },
  },
  {
    op: 'add_element', slideRef: 'pilot', kind: 'paragraph', ref: 'pilot-body',
    x: 768, y: 192, w: 416, h: 240,
    props: {
      text: richText(
        ['Two classrooms piloted the new lesson format in August.', 'Observation notes are in the appendix.'],
        { size: 24, color: MUTED },
      ),
    },
  },

  // 8 — quote
  { op: 'create_slide', ref: 'quote', name: 'Quote' },
  { op: 'set_slide_background', slideId: 'quote', fill: INK },
  {
    op: 'add_element', slideRef: 'quote', kind: 'quote', ref: 'quote-body',
    x: 96, y: 224, w: 960, h: 200,
    props: { text: richText(['“The pilot cut lesson prep time by a third.”'], { size: 32, color: '#ffffff' }) },
  },
  {
    op: 'add_element', slideRef: 'quote', kind: 'caption', ref: 'quote-by',
    x: 96, y: 448, w: 640, h: 48,
    props: { text: richText(['— Head of Curriculum'], { size: 20, color: '#94a3b8' }) },
  },

  // 9 — risks
  { op: 'create_slide', ref: 'risks', name: 'Open risks' },
  {
    op: 'add_element', slideRef: 'risks', kind: 'heading', ref: 'risks-head',
    x: 96, y: 64, w: 880, h: 88,
    props: { text: richText(['Open risks'], { size: 44, color: INK, bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'risks', kind: 'table', ref: 'risks-table',
    x: 96, y: 176, w: 1088, h: 248,
    props: {
      tableData: {
        headers: ['Risk', 'Impact', 'Owner'],
        rows: [
          ['Tutor capacity', 'Medium', 'Programme office'],
          ['Content QA', 'High', 'Curriculum'],
          ['Device rollout', 'Low', 'IT'],
        ],
        style: { fontSize: 20 },
        cells: {},
      },
    },
  },
  {
    op: 'add_element', slideRef: 'risks', kind: 'paragraph', ref: 'risks-note',
    x: 96, y: 464, w: 1088, h: 64,
    props: {
      text: richText(['Review cadence: fortnightly with the programme office.'], { size: 24, color: MUTED }),
    },
  },

  // 10 — closing
  { op: 'create_slide', ref: 'closing', name: 'Next steps' },
  { op: 'set_slide_background', slideId: 'closing', fill: DARK },
  {
    op: 'add_element', slideRef: 'closing', kind: 'heading', ref: 'closing-head',
    x: 96, y: 160, w: 880, h: 104,
    props: { text: richText(['Next steps'], { size: 56, color: '#ffffff', bold: true }) },
  },
  {
    op: 'add_element', slideRef: 'closing', kind: 'list', ref: 'closing-list',
    x: 96, y: 304, w: 880, h: 240,
    props: {
      text: richText(
        ['Confirm tutor assignments by Friday', 'Publish the QA checklist', 'Share the pilot appendix'],
        { size: 24, color: '#e2e8f0', spaceAfter: 20 },
      ),
    },
  },
];

export interface BuiltRealisticDeck {
  deck: Presentation;
  /** Slide key → generated slide id. */
  slideIds: Record<string, string>;
  /** Slide key → element ids in slide order. */
  elementIds: Record<string, string[]>;
  order: string[];
}

function applyOps(deck: Presentation, ops: AgentOp[]): Presentation {
  const result = runPipeline(deck, ops, '');
  if (!result.ok) throw new Error(`realistic deck build failed: ${JSON.stringify(result.errors)}`);
  return result.document;
}

/** Build the representative deck through the shipping pipeline. */
export function buildRealisticDeck(): BuiltRealisticDeck {
  const deck = applyOps(createPresentation('Fall term readiness'), REAL_OPS);
  const slideIds: Record<string, string> = {};
  const elementIds: Record<string, string[]> = {};
  for (const slide of REAL_SLIDES) {
    const built = deck.slides.find((s) => s.name === slide.name);
    if (!built) throw new Error(`realistic slide "${slide.name}" was not created`);
    slideIds[slide.key] = built.id;
    elementIds[slide.key] = built.elements.map((el) => el.id);
  }
  if (deck.slides.length !== REAL_SLIDES.length) {
    throw new Error(`realistic deck has ${deck.slides.length} slides, expected ${REAL_SLIDES.length}`);
  }
  return { deck, slideIds, elementIds, order: deck.slides.map((s) => s.id) };
}

/** Apply a revision (real ops) to an existing deck. */
export function revise(deck: Presentation, ops: AgentOp[]): Presentation {
  return applyOps(deck, ops);
}

// ── the revisions the regression applies, each a plausible model edit ────────

/**
 * Nudge an element's origin. Applied to a *text* block with a wide line box,
 * this is the honest way to produce a real `content-outside-viewport`: the
 * inspector measures the glyph boxes, so the text itself must cross the edge.
 */
export function moveElementOps(slideId: string, elementId: string, x: number, y: number): AgentOp[] {
  return [{ op: 'move_element', slideId, moves: { [elementId]: { x, y } } }];
}

/**
 * A "repair" that never touches the geometry: the model renamed the slide and
 * declared victory. It bumps the version, so the loop must re-inspect — and it
 * must NOT be reported as repaired.
 */
export function renameOnlyOps(slideId: string, name: string): AgentOp[] {
  return [{ op: 'rename_slide', slideId, name }];
}

/** Readable one-line summary of a slide's text, used to ground evidence. */
export function slideOutline(deck: Presentation, slideId: string): string {
  const slide = deck.slides.find((s) => s.id === slideId);
  if (!slide) return '';
  return slide.elements
    .filter((el) => el.text)
    .map((el) => textToPlain(el.text!).replace(/\s+/g, ' ').trim())
    .filter((line) => line.length > 0)
    .join(' | ')
    .slice(0, 600);
}