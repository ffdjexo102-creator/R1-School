// ─── R1 Presentation Agent: Presentation Architect (Phase 1) ────────────────
//
// Dedicated, strongly typed planning architecture standing upstream of slide
// generation:
//   1. Intent Understanding  (topic, audience, purpose, visual direction, count)
//   2. Content Architecture  (ordered narrative arc grounded in user + files)
//   3. Design Intelligence   (non-repeating layout family + visual device per slide)
//   4. Source Grounding      (cites files/tables/visualAssets; never invents facts)
//
// Runs one bounded LLM Architect call when creating a deck in production (with
// full schema validation + verification of assetIds), and falls back cleanly
// to a smart, source-aware deterministic blueprint on outage or in unit tests.

import { z } from 'zod';
import { generateJson } from '@/lib/lessons/llm';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import type { ReferenceContextBundle, ResolvedUploadedAsset, SourceFileDigest } from '@/lib/files/agent-bridge';
import type { Presentation } from '../schema';
import { findTheme } from '../themes';
import {
  MIDDLE_ARCHETYPE_ROTATION,
  deriveSubjectPhrase,
  scrubCopy,
  type ArchetypeFamily,
  type BlueprintSlideInput,
} from './archetypes';
import {
  transformSlideContent,
  type SlideVisualModel,
  type VisualTransformationKind,
} from './content-transformer';
import type { CreativeDirection } from './creative-direction';
import { isMultiSlideDeckCreation, requestedSlideCount, VISUAL_DIRECTIONS } from './design';
import {
  synthesizeDesignSystem,
  type ArtDirectedDesignSystem,
} from './design-system';
import { clampIntent } from './intent-spec';
import { describeSlideChoreography } from './motion-choreographer';
import { normalizeStoryTone, STORY_TONE_MAX } from './ops-schema';
import {
  sequenceDeckCompositions,
  type CompositionBlueprintId,
} from './slide-composer';

export const SLIDE_ROLES = [
  'cover',
  'section-divider',
  'editorial',
  'split-screen',
  'image-focus',
  'comparison',
  'timeline',
  'process',
  'data-chart',
  'infographic',
  'kpi-metrics',
  'quote-statement',
  'conclusion',
] as const;

export type SlideRole = (typeof SLIDE_ROLES)[number];

export const LAYOUT_FAMILIES: readonly ArchetypeFamily[] = [
  'hero',
  'editorial',
  'split',
  'image-focus',
  'metric',
  'data-chart',
  'process',
  'comparison',
  'timeline',
  'diagram',
  'infographic',
  'grid',
  'divider',
  'quote',
  'close',
] as const;

export const IntentProfileSchema = z.object({
  topic: z.string().trim().min(1).max(240),
  audience: z.string().trim().min(1).max(200),
  purpose: z.string().trim().min(1).max(240),
  tone: z.string().trim().min(1).max(STORY_TONE_MAX),
  language: z.string().trim().max(80).default(''),
  desiredSlideCount: z.number().int().min(1).max(20),
  isDeckCreation: z.boolean(),
  visualDirection: z.string().trim().min(1).max(120),
  designDirectives: z.array(z.string().trim().max(240)).max(12).default([]),
  contentConstraints: z.array(z.string().trim().max(300)).max(24).default([]),
  groundedInFiles: z.boolean().default(false),
});
export type IntentProfile = z.infer<typeof IntentProfileSchema>;

export const SlideBlueprintSchema = z.object({
  slideNumber: z.number().int().min(1).max(30),
  title: z.string().trim().min(1).max(160),
  role: z.enum(SLIDE_ROLES),
  layoutFamily: z.enum(LAYOUT_FAMILIES as unknown as [ArchetypeFamily, ...ArchetypeFamily[]]),
  composition: z.string().trim().min(1).max(120),
  keyMessage: z.string().trim().min(1).max(260),
  contentPoints: z.array(z.string().trim().min(1).max(240)).min(1).max(6),
  visualEvidence: z.string().trim().min(1).max(280),
  dataVisual: z
    .object({
      kind: z.enum(['bar', 'line', 'donut', 'kpi', 'table']),
      items: z
        .array(
          z.object({
            label: z.string().trim().min(1).max(80),
            value: z.string().trim().min(1).max(40),
            numericValue: z.number().finite().optional(),
          }),
        )
        .min(1)
        .max(8),
    })
    .optional(),
  imageAssetId: z.string().trim().max(120).optional(),
  imageAssetLabel: z.string().trim().max(120).optional(),
  sourceCitations: z.array(z.string().trim().max(140)).max(6).default([]),
  density: z.enum(['low', 'medium', 'high']).default('medium'),
  compositionBlueprint: z.string().trim().max(80).optional(),
  transformationKind: z.string().trim().max(80).optional(),
  motionProfile: z.string().trim().max(80).optional(),
  transitionKind: z.string().trim().max(40).optional(),
});
export type SlideBlueprint = z.infer<typeof SlideBlueprintSchema>;

export const PresentationBlueprintSchema = z.object({
  intentProfile: IntentProfileSchema,
  deckTitle: z.string().trim().min(1).max(200),
  themeName: z.string().trim().min(1).max(120),
  narrativeArc: z.string().trim().min(1).max(600),
  designSystem: z.object({
    paletteHint: z.string().trim().min(1).max(240),
    typographyHierarchy: z.string().trim().min(1).max(240),
    spacingDiscipline: z.string().trim().min(1).max(240),
    visualMotif: z.string().trim().min(1).max(240),
    motionPolicy: z.string().trim().min(1).max(240),
    artDirectionName: z.string().trim().max(120).optional(),
    paletteColors: z.array(z.string().trim().max(40)).max(6).optional(),
    tokens: z.record(z.string().trim().max(160)).optional(),
    fontPair: z.object({
      display: z.string().trim().max(140).optional(),
      body: z.string().trim().max(140).optional(),
    }).optional(),
    chartPalette: z.array(z.string().trim().max(40)).max(6).optional(),
  }),
  slides: z.array(SlideBlueprintSchema).min(1).max(20),
});
export type PresentationBlueprint = z.infer<typeof PresentationBlueprintSchema>;

export interface PlanBlueprintResult {
  blueprint: PresentationBlueprint;
  source: 'llm' | 'deterministic';
}

const STRUCTURAL_BLANK_ADD_RE =
  /^\s*(?:please\s+)?add\s+(?:\d+|a|an|one|two|three|four|five|six|seven|eight|nine|ten)\s+(?:blank\s+)?slides?(?:\s+named\b|$)/i;

const EXPLICIT_SINGLE_SLIDE_RE =
  /\b(this slide|current slide|one slide|1 slide|single slide|a slide|title slide|cover slide|hero slide|closing slide|timeline slide|comparison slide|redesign this|restyle this|beautify this)\b/i;

/**
 * Distinguish full deck creation requests (with OR without explicit counts)
 * from single-slide edits or structural blank-slide commands.
 */
export function isDeckCreationRequest(
  intent: string,
  existingSlideCount: number,
  hasReferenceFiles: boolean,
): boolean {
  const text = intent.trim();
  if (!text) return false;
  if (STRUCTURAL_BLANK_ADD_RE.test(text)) return false;
  return isMultiSlideDeckCreation(text, { existingSlideCount, hasReferenceFiles });
}

/**
 * Determine target slide count. Respects explicit user counts verbatim; infers
 * a purposeful 6–8 slide structure when the user asks to create a deck without
 * stating a number; returns 0 for targeted edit requests.
 */
export function inferDesiredSlideCount(
  intent: string,
  sourceBundle?: Pick<ReferenceContextBundle, 'sources' | 'tables' | 'visualAssets' | 'fileIds'>,
  existingSlideCount = 1,
): number {
  const explicit = Math.min(20, requestedSlideCount(intent));
  if (explicit >= 1) return explicit;
  const hasFiles = (sourceBundle?.fileIds.length ?? 0) > 0;
  if (!isDeckCreationRequest(intent, existingSlideCount, hasFiles)) return 0;

  if (sourceBundle && sourceBundle.fileIds.length > 0) {
    const headingCount = sourceBundle.sources.reduce((n, s) => n + s.headings.length, 0);
    const signalCount =
      headingCount +
      sourceBundle.tables.length * 2 +
      sourceBundle.visualAssets.length;
    if (signalCount >= 6) return 8;
    if (signalCount >= 3) return 7;
  }
  return 6;
}

function detectAudience(intent: string): string {
  const m = /\b(?:for|to)\s+((?:[a-z0-9-]+\s+){0,4}(?:students?|learners?|pupils?|teachers?|faculty|researchers?|clients?|executives?|investors?|managers?|board|audience|cohort|beginners?|developers?|engineers?|clinicians?))\b/i.exec(
    intent,
  );
  return m ? m[1].trim() : 'general professional audience';
}

function detectLanguage(intent: string): string {
  const m =
    /\b(?:in|into)\s+(arabic|french|spanish|german|dutch|english|portuguese|italian|chinese|japanese|korean|turkish|urdu|hindi|russian)\b/i.exec(
      intent,
    );
  return m ? m[1][0].toUpperCase() + m[1].slice(1).toLowerCase() : '';
}

function detectVisualDirection(intent: string): string {
  const low = intent.toLowerCase();
  for (const d of VISUAL_DIRECTIONS) {
    if (low.includes(d.id) || low.includes(d.label.toLowerCase())) return d.id;
  }
  if (/\b(academic|lecture|university|research|paper|course|study)\b/i.test(intent)) return 'academic';
  if (/\b(data|analytics|benchmark|csv|xlsx|quarter|metric|financial)\b/i.test(intent)) return 'data-heavy';
  if (/\b(investor|pitch|saas|startup|product)\b/i.test(intent)) return 'saas';
  if (/\b(editorial|history|essay|culture|humanities)\b/i.test(intent)) return 'editorial';
  if (/\b(minimal|clean|apple)\b/i.test(intent)) return 'apple-minimal';
  return 'editorial';
}

function detectPurpose(intent: string, hasFiles: boolean): string {
  if (/\b(teach|lecture|course|explain|learn|study)\b/i.test(intent)) {
    return 'teach core concepts with clear visual structure and academic rigor';
  }
  if (/\b(pitch|investor|raise|fund|proposal)\b/i.test(intent)) {
    return 'present a persuasive, evidence-backed case';
  }
  if (/\b(report|quarterly|review|audit|results|findings)\b/i.test(intent)) {
    return 'communicate findings and quantitative evidence cleanly';
  }
  if (hasFiles) {
    return 'distill uploaded source materials into an accurate visual presentation';
  }
  return 'present the core thesis clearly with intentional visual hierarchy';
}

function roleForFamily(family: ArchetypeFamily): SlideRole {
  switch (family) {
    case 'hero':
      return 'cover';
    case 'editorial':
      return 'editorial';
    case 'split':
      return 'split-screen';
    case 'image-focus':
      return 'image-focus';
    case 'metric':
      return 'kpi-metrics';
    case 'data-chart':
      return 'data-chart';
    case 'process':
      return 'process';
    case 'comparison':
      return 'comparison';
    case 'timeline':
      return 'timeline';
    case 'diagram':
      return 'process';
    case 'infographic':
      return 'infographic';
    case 'grid':
      return 'editorial';
    case 'divider':
      return 'section-divider';
    case 'quote':
      return 'quote-statement';
    case 'close':
      return 'conclusion';
  }
}

function compositionForFamily(family: ArchetypeFamily): string {
  switch (family) {
    case 'hero':
      return 'asymmetric-hero';
    case 'editorial':
      return 'editorial-grid';
    case 'split':
      return 'split-stage';
    case 'image-focus':
      return 'media-stage';
    case 'metric':
      return 'metric-stage';
    case 'data-chart':
      return 'data-panel';
    case 'process':
      return 'flow';
    case 'comparison':
      return 'comparison-grid';
    case 'timeline':
      return 'timeline';
    case 'diagram':
      return 'diagram';
    case 'infographic':
      return 'infographic-grid';
    case 'grid':
      return 'grouped-set';
    case 'divider':
      return 'section-break';
    case 'quote':
      return 'editorial-quote';
    case 'close':
      return 'editorial-quote';
  }
}

function extractSourcePointsFromDigest(sources: SourceFileDigest[], idx: number): {
  title: string;
  keyMessage: string;
  points: string[];
  citations: string[];
} | null {
  if (sources.length === 0) return null;
  const allHeadings: { fileName: string; heading: string; excerpt: string }[] = [];
  for (const s of sources) {
    if (s.headings.length > 0) {
      for (const h of s.headings) {
        allHeadings.push({ fileName: s.fileName, heading: h, excerpt: s.summaryExcerpt });
      }
    } else if (s.summaryExcerpt) {
      allHeadings.push({ fileName: s.fileName, heading: s.fileName.replace(/\.[^.]+$/, ''), excerpt: s.summaryExcerpt });
    }
  }
  if (allHeadings.length === 0) return null;
  const picked = allHeadings[(idx - 1) % allHeadings.length];
  const sentences = picked.excerpt
    .split(/(?<=[.!?])\s+/)
    .map((s) => scrubCopy(s, 84))
    .filter((s) => s.length >= 12);
  return {
    title: scrubCopy(picked.heading, 64) || `Source Overview (${picked.fileName})`,
    keyMessage: sentences[0] || `Grounded summary from ${picked.fileName}`,
    points: sentences.length >= 2 ? sentences.slice(0, 4) : [`From ${picked.fileName}: ${scrubCopy(picked.heading, 56)}`],
    citations: [picked.fileName],
  };
}

function tableToDataVisual(table: ReferenceContextBundle['tables'][number]): SlideBlueprint['dataVisual'] | undefined {
  if (
    !table ||
    !Array.isArray(table.headers) ||
    !Array.isArray(table.sampleRows) ||
    table.headers.length < 2 ||
    table.sampleRows.length === 0
  ) {
    return undefined;
  }
  const numericCol = table.columnTypes.findIndex((t, idx) => idx > 0 && t === 'number');
  const valCol = numericCol >= 0 ? numericCol : 1;
  const items = table.sampleRows
    .slice(0, 5)
    .map((row) => {
      const label = scrubCopy(String(row[0] ?? 'Item'), 28) || 'Item';
      const rawVal = row[valCol];
      const num = typeof rawVal === 'number' ? rawVal : Number(String(rawVal ?? '').replace(/[^0-9.-]/g, ''));
      const valueStr = rawVal == null ? '—' : String(rawVal);
      return {
        label,
        value: scrubCopy(valueStr, 24) || '—',
        ...(Number.isFinite(num) ? { numericValue: num } : {}),
      };
    })
    .filter((item) => item.label.length > 0);
  if (items.length === 0) return undefined;
  return { kind: 'bar', items };
}

/** Enforce strictly different layout families on adjacent slides. */
function enforceLayoutDiversity(slides: SlideBlueprint[]): SlideBlueprint[] {
  const pool = MIDDLE_ARCHETYPE_ROTATION;
  return slides.map((slide, idx) => {
    if (idx === 0) return { ...slide, slideNumber: 1 };
    const prev = slides[idx - 1];
    let nextFamily = slide.layoutFamily;
    if (nextFamily === prev.layoutFamily) {
      const candidate =
        pool.find((f) => f !== prev.layoutFamily && f !== slides[idx + 1]?.layoutFamily) ?? 'editorial';
      nextFamily = candidate;
    }
    return {
      ...slide,
      slideNumber: idx + 1,
      layoutFamily: nextFamily,
      role: slide.layoutFamily === nextFamily ? slide.role : roleForFamily(nextFamily),
      composition: compositionForFamily(nextFamily),
    };
  });
}

interface DerivedBeat {
  title: string;
  keyMessage: string;
  points: string[];
  preferredFamily?: ArchetypeFamily;
}

function extractIntentClauses(intent: string, subject: string): string[] {
  const cleaned = intent
    .replace(/^(please\s+)?(create|build|make|generate|design|produce|draft|write|prepare)\s+(a|an|me)?\s*(?:\d+|one|two|three|four|five|six|seven|eight|nine|ten)\s*[- ]?slides?\s*(deck|presentation|keynote|briefing)?\s*(about|on|for|covering)?\s*/i, '')
    .trim();
  const rawSegments = cleaned
    .split(/(?:[,;\n]|(?:\s+(?:&|and)\s+))+/i)
    .map((s) => s.replace(/[.:;,\s]+$/, '').trim())
    .map((s) => scrubCopy(s, 78))
    .filter((s) => s.length >= 6 && s.toLowerCase() !== subject.toLowerCase());
  const deduped: string[] = [];
  const seen = new Set<string>();
  for (const seg of rawSegments) {
    const key = seg.toLowerCase();
    if (seen.has(key)) continue;
    seen.add(key);
    deduped.push(seg);
  }
  return deduped;
}

const STAT_TOKEN_RE = /\d+(?:\.\d+)?\s*(?:%|(?:K|M|B)\b|(?:ms|months?|yrs?)\b)/;

function deriveDomainBeats(
  intent: string,
  subject: string,
  audience: string,
  ds: ArtDirectedDesignSystem,
): DerivedBeat[] {
  const clauses = extractIntentClauses(intent, subject);
  const hasExplicitStats = STAT_TOKEN_RE.test(intent);

  const focalClause = (idx: number, fallback: string) => clauses[idx] || fallback;

  const isHistorical = /ancient|history|heritage|was[hi]|editorial|art/i.test(ds.domain);
  const isTechnical = /artificial|software|systems|quantum|physics|architect/i.test(ds.domain);
  const isBusiness = /business|finance|executive/i.test(ds.domain);
  const isNatural = /environment|earth|medical|clinical/i.test(ds.domain);

  const angleTemplates: Array<{
    suffix: string;
    family: ArchetypeFamily;
    buildPoints: (topicSlice: string, allClauses: string[]) => string[];
  }> = isHistorical
    ? [
        {
          suffix: 'Origins & Rise',
          family: 'timeline',
          buildPoints: (c, all) => [
            `Founding Era: ${c}`,
            all[1] ? `Expansion: ${all[1]}` : `Turning Point: Formative institutions shaping ${subject}`,
            all[2] ? `Consolidation: ${all[2]}` : `Continuity: Long-term cultural anchor`,
          ],
        },
        {
          suffix: 'Institutional Structure',
          family: 'diagram',
          buildPoints: (c, all) => [
            `Governance Layer: ${c}`,
            all[1] ? `Social Fabric: ${all[1]}` : `Key Mechanism: How order operated across ${subject}`,
            all[2] ? `Administration: ${all[2]}` : `Legacy: Administrative practices transmitted forward`,
          ],
        },
        {
          suffix: 'Cultural & Material Bloom',
          family: 'split',
          buildPoints: (c, all) => [
            `Hallmark Expression: ${c}`,
            all[1] ? `Patronage: ${all[1]}` : `Craft & Knowledge: Defining achievements in ${subject}`,
            all[2] ? `Exchange: ${all[2]}` : `Synthesis: Shared traditions for ${audience}`,
          ],
        },
        {
          suffix: 'Shifts & Pressures',
          family: 'comparison',
          buildPoints: (c, all) => [
            `Early Paradigm vs Later Shift: ${c}`,
            all[1] ? `Tension: ${all[1]}` : `External Forces: Trade, diplomacy, and transformation`,
            all[2] ? `Adaptation: ${all[2]}` : `Resilience: Structural reform under change`,
          ],
        },
        {
          suffix: 'Enduring Legacy',
          family: 'editorial',
          buildPoints: (c, all) => [
            `Modern Relevance: ${c}`,
            all[1] ? `Memory: ${all[1]}` : `Influence: Echoes of ${subject} today`,
            all[2] ? `Synthesis: ${all[2]}` : `Perspective: Primary takeaway for ${audience}`,
          ],
        },
      ]
    : isBusiness
      ? [
          {
            suffix: hasExplicitStats ? 'Verified Performance' : 'Market Context',
            family: hasExplicitStats ? 'data-chart' : 'metric',
            buildPoints: (c, all) =>
              hasExplicitStats
                ? [`Key Metric: ${c}`, ...all.filter((x) => /\d/.test(x)).slice(0, 3)].slice(0, 4)
                : [
                    `Opportunity: ${c}`,
                    all[1] ? `Demand Signal: ${all[1]}` : `Buyer Reality: Priorities for ${audience}`,
                    all[2] ? `Timing: ${all[2]}` : `Strategic Angle: Why ${subject} matters now`,
                  ],
          },
          {
            suffix: 'Operating Model',
            family: 'process',
            buildPoints: (c, all) => [
              `Acquisition: ${c}`,
              all[1] ? `Activation: ${all[1]}` : `Delivery: Core workflow behind ${subject}`,
              all[2] ? `Retention: ${all[2]}` : `Compounding Value: Sustaining measurable impact`,
            ],
          },
          {
            suffix: 'Competitive Landscape',
            family: 'comparison',
            buildPoints: (c, all) => [
              `Baseline vs Differentiated: ${c}`,
              all[1] ? `Execution Speed: ${all[1]}` : `Efficiency: Clear advantage around ${subject}`,
              all[2] ? `Risk Reduction: ${all[2]}` : `Confidence: Built for ${audience}`,
            ],
          },
          {
            suffix: 'Growth Pillars',
            family: 'infographic',
            buildPoints: (c, all) => [
              `Primary Lever: ${c}`,
              all[1] ? `Ecosystem Fit: ${all[1]}` : `Scale Path: Expanding ${subject}`,
              all[2] ? `Accountability: ${all[2]}` : `Outcomes: Tangible milestones ahead`,
            ],
          },
          {
            suffix: 'Roadmap & Execution',
            family: 'timeline',
            buildPoints: (c, all) => [
              `Immediate Step: ${c}`,
              all[1] ? `Next Phase: ${all[1]}` : `Validation: Tracking adoption cleanly`,
              all[2] ? `Maturity: ${all[2]}` : `Horizon: Sustained strategic posture`,
            ],
          },
        ]
      : isTechnical || isNatural
        ? [
            {
              suffix: 'System Architecture',
              family: 'diagram',
              buildPoints: (c, all) => [
                `Core Layer: ${c}`,
                all[1] ? `Coupling: ${all[1]}` : `Structure: Essential components of ${subject}`,
                all[2] ? `Output: ${all[2]}` : `Behavior: Observable behavior across the system`,
              ],
            },
            {
              suffix: hasExplicitStats ? 'Quantitative Profile' : 'Mechanism Flow',
              family: hasExplicitStats ? 'data-chart' : 'process',
              buildPoints: (c, all) =>
                hasExplicitStats
                  ? [`Signal: ${c}`, ...all.filter((x) => /\d/.test(x)).slice(0, 3)].slice(0, 4)
                  : [
                      `Input Stage: ${c}`,
                      all[1] ? `Processing: ${all[1]}` : `Interaction: Primary transformation in ${subject}`,
                      all[2] ? `Equilibrium: ${all[2]}` : `Regulation: Feedback & stability`,
                    ],
            },
            {
              suffix: 'Comparative Regimes',
              family: 'comparison',
              buildPoints: (c, all) => [
                `Baseline vs Optimized: ${c}`,
                all[1] ? `Trade-off: ${all[1]}` : `Constraint: Operating boundary for ${subject}`,
                all[2] ? `Gain: ${all[2]}` : `Reliability: Verified characteristics`,
              ],
            },
            {
              suffix: 'Key Principles',
              family: 'infographic',
              buildPoints: (c, all) => [
                `Principle 1: ${c}`,
                all[1] ? `Principle 2: ${all[1]}` : `Principle 2: Coherence across scales`,
                all[2] ? `Principle 3: ${all[2]}` : `Principle 3: Practical application for ${audience}`,
              ],
            },
            {
              suffix: 'Real-World Application',
              family: 'split',
              buildPoints: (c, all) => [
                `Practice: ${c}`,
                all[1] ? `Context: ${all[1]}` : `Evidence: Direct relevance of ${subject}`,
                all[2] ? `Takeaway: ${all[2]}` : `Summary: Core insights to retain`,
              ],
            },
          ]
        : [
            {
              suffix: 'Core Framework',
              family: 'diagram',
              buildPoints: (c, all) => [
                `Foundation: ${c}`,
                all[1] ? `Supporting Layer: ${all[1]}` : `Context: Essential pillars shaping ${subject}`,
                all[2] ? `Applied Focus: ${all[2]}` : `Practice: Connecting principles with outcomes`,
              ],
            },
            {
              suffix: hasExplicitStats ? 'Measured Outcomes' : 'Evolution & Milestones',
              family: hasExplicitStats ? 'data-chart' : 'timeline',
              buildPoints: (c, all) =>
                hasExplicitStats
                  ? [`Headline Metric: ${c}`, ...all.filter((x) => /\d/.test(x)).slice(0, 3)].slice(0, 4)
                  : [
                      `Origins: How ${c} established the baseline`,
                      all[1] ? `Shift: ${all[1]}` : `Turning Point: Major developments in ${subject}`,
                      all[2] ? `Today: ${all[2]}` : `Current Horizon: Contemporary state of ${subject}`,
                    ],
            },
            {
              suffix: 'Workflow & Mechanics',
              family: 'process',
              buildPoints: (c, all) => [
                `Discover: Clarify the core challenge around ${c}`,
                all[1] ? `Design: ${all[1]}` : `Build: Structure the core approach for ${subject}`,
                all[2] ? `Deliver: ${all[2]}` : `Deliver: Measure outcomes cleanly with ${audience}`,
              ],
            },
            {
              suffix: 'Key Contrasts',
              family: 'comparison',
              buildPoints: (c, all) => [
                `Scope: Comparing baseline vs. target around ${c}`,
                all[1] ? `Impact: ${all[1]}` : `Reliability: Structured approach over ad-hoc steps`,
                all[2] ? `Clarity: ${all[2]}` : `Clarity: Tailored directly for ${audience}`,
              ],
            },
            {
              suffix: 'Essential Dimensions',
              family: 'infographic',
              buildPoints: (c, all) => [
                `Dimension One: ${c}`,
                all[1] ? `Dimension Two: ${all[1]}` : `Dimension Two: Coherence across ${subject}`,
                all[2] ? `Dimension Three: ${all[2]}` : `Dimension Three: Concrete practical outcomes`,
              ],
            },
          ];

  // Put any clause containing explicit prompt numbers on an analytical chart/metric beat
  const numericClauses = clauses.filter((c) => STAT_TOKEN_RE.test(c));

  return angleTemplates.map((tpl, idx) => {
    const clause =
      tpl.family === 'data-chart' && numericClauses.length > 0
        ? numericClauses.join(', ')
        : focalClause(idx, subject);
    const seg = clauses[idx];
    const usableClauseTitle =
      Boolean(seg) &&
      seg.length >= 8 &&
      seg.length <= 52 &&
      !/^\d/.test(seg) &&
      /[A-Za-z]{3,}.*\s+[A-Za-z]{3,}/.test(seg);
    const titleBase = usableClauseTitle
      ? seg
      : `${ds.domain === 'environmental-science' && idx === 4 ? 'Global Circulation & Biomes' : `${subject}: ${tpl.suffix}`}`;
    const cleanTitle = scrubCopy(titleBase, 64);
    return {
      title: cleanTitle,
      keyMessage: scrubCopy(
        clause !== subject
          ? `${cleanTitle} — grounded in ${clause}.`
          : `Overview of ${cleanTitle} for ${audience}.`,
        150,
      ),
      points: tpl.buildPoints(clause, clauses),
      preferredFamily: tpl.family,
    };
  });
}

function visualModelToBlueprintFamily(kind: VisualTransformationKind, fallback: ArchetypeFamily): ArchetypeFamily {
  switch (kind) {
    case 'hero-thesis':
      return 'hero';
    case 'chronological-timeline':
      return 'timeline';
    case 'comparative-matrix':
      return 'comparison';
    case 'quantitative-chart':
      return 'data-chart';
    case 'process-pipeline':
      return 'process';
    case 'system-architecture':
    case 'network-topology':
      return 'diagram';
    case 'spatial-map':
    case 'proportional-infographic':
      return 'infographic';
    case 'conceptual-metaphor':
      return 'split';
    case 'typographic-statement':
      return 'quote';
    case 'editorial-showcase':
      return 'image-focus';
    case 'chapter-divider':
      return 'divider';
    case 'synthesis-close':
      return 'close';
    default:
      return fallback;
  }
}

/**
 * Deterministic smart Presentation Blueprint built locally from user intent,
 * domain Art Direction, content-to-visual transformation, and source grounding.
 */
export function buildDeterministicBlueprint(args: {
  intent: string;
  doc: Presentation | null;
  sourceBundle?: ReferenceContextBundle;
  requestedThemeName?: string;
  desiredSlideCount?: number;
}): PresentationBlueprint {
  const safeIntent = clampIntent(args.intent || '').trim() || 'Presentation overview';
  const bundle = args.sourceBundle;
  const hasFiles = (bundle?.fileIds.length ?? 0) > 0;
  const subject = deriveSubjectPhrase(
    safeIntent,
    bundle?.sources[0]?.headings[0] || args.doc?.title,
  );
  const count = Math.max(
    1,
    Math.min(
      20,
      args.desiredSlideCount ||
        inferDesiredSlideCount(safeIntent, bundle, args.doc?.slides.length ?? 1) ||
        Math.max(1, args.doc?.slides.length ?? 1),
    ),
  );
  const visualDirection = detectVisualDirection(safeIntent);
  const language = detectLanguage(safeIntent);
  const audience = detectAudience(safeIntent);
  const purpose = detectPurpose(safeIntent, hasFiles);
  const preserveExistingDeckTheme =
    count === 1 && (args.doc?.slides.length ?? 0) > 1
      ? findTheme(args.doc?.theme?.name)?.name
      : undefined;
  const ds = synthesizeDesignSystem({
    intent: safeIntent,
    audience,
    tone: visualDirection,
    deckSeed: args.doc?.id,
    requestedThemeName: args.requestedThemeName ?? preserveExistingDeckTheme,
  });
  const themeName = findTheme(args.requestedThemeName)?.name ?? ds.baseThemeName;

  const visualAssets: ResolvedUploadedAsset[] = bundle?.visualAssets ?? [];
  const tables = bundle?.tables ?? [];
  const sources = bundle?.sources ?? [];
  const topicBeats = deriveDomainBeats(safeIntent, subject, audience, ds);
  const wantsStatic = /\b(static only|no motion|no animation|disable motion)\b/i.test(safeIntent);

  const slides: SlideBlueprint[] = [];
  // Build distribution slots for ALL user-uploaded images across cover, showcase slides, and close
  const imageSlotMap = new Map<number, ResolvedUploadedAsset>();
  if (visualAssets.length > 0) {
    const middleStart = Math.min(count - 1, 2 + (tables.length > 0 ? 1 : 0));
    const slotOrder: number[] = [];
    if (count > 2) slotOrder.push(middleStart);
    if (visualAssets.length > 1) slotOrder.push(1); // Hero cover photo when >=2 photos
    for (let sNum = 2; sNum < count; sNum += 1) {
      if (!slotOrder.includes(sNum) && tables.findIndex((_, tIdx) => tIdx + 2 === sNum) < 0) {
        slotOrder.push(sNum);
      }
    }
    if (count > 1 && !slotOrder.includes(count)) slotOrder.push(count);
    visualAssets.forEach((asset, idx) => {
      const targetSlide = slotOrder[idx];
      if (targetSlide !== undefined) {
        imageSlotMap.set(targetSlide, asset);
      }
    });
  }

  for (let i = 0; i < count; i += 1) {
    const num = i + 1;
    let family: ArchetypeFamily;
    if (num === 1) family = 'hero';
    else if (count > 1 && num === count) family = 'close';
    else family = MIDDLE_ARCHETYPE_ROTATION[(num - 2) % MIDDLE_ARCHETYPE_ROTATION.length];

    let dataVisual: SlideBlueprint['dataVisual'];
    let imageAssetId: string | undefined;
    let imageAssetLabel: string | undefined;

    const mappedAsset = imageSlotMap.get(num);
    if (mappedAsset) {
      imageAssetId = mappedAsset.assetId;
      imageAssetLabel = mappedAsset.fileName;
      if (num > 1 && num < count) {
        family = 'image-focus';
      }
    }

    if (num > 1 && num < count) {
      const tableIdx = tables.findIndex((_, tIdx) => tIdx + 2 === num);
      if (tableIdx >= 0) {
        family = 'data-chart';
        dataVisual = tableToDataVisual(tables[tableIdx]);
      }
    }

    const digest = num > 1 ? extractSourcePointsFromDigest(sources, num) : null;
    const beat = num > 1 && num < count ? topicBeats[(num - 2) % topicBeats.length] : undefined;
    if (!dataVisual && !imageAssetId && beat?.preferredFamily) {
      family = beat.preferredFamily;
    }

    const title =
      num === 1
        ? subject
        : num === count
          ? `${subject}: Strategic Takeaways`
          : digest?.title ||
            (family === 'data-chart' && tables[0]
              ? `${tables[0].sheetName}: Quantitative Analysis`
              : beat?.title || `${subject}: Analytical Dimension ${num}`);

    const cleanSubject = subject.replace(/[,;:\s]+$/, '').trim() || subject;
    const keyMessage =
      num === 1
        ? `An art-directed visual exploration of ${cleanSubject}${sources.length ? ` grounded in ${sources.length} source file(s)` : /[….!?]$/.test(cleanSubject) ? '' : '.'}`
        : digest?.keyMessage || beat?.keyMessage || `Focused analysis of ${title}.`;

    const contentPoints =
      digest?.points ??
      (dataVisual
        ? dataVisual.items.map((it) => `${it.label}: ${it.value}`)
        : num === 1
          ? extractIntentClauses(safeIntent, subject).slice(0, 3)
          : num === count
            ? [
                `Core Thesis: Synthesizing ${subject} across systems`,
                `Design Lens: Tailored for ${audience}`,
                `Next Horizon: Applying structured insights directly`,
              ]
            : beat?.points ?? [`Core mechanism: ${title}`, `Key drivers shaping ${subject}`]);

    const transformed: SlideVisualModel = transformSlideContent({
      slideNumber: num,
      totalSlides: count,
      title: scrubCopy(title, 120) || `Slide ${num}`,
      subtitle: scrubCopy(keyMessage, 220) || title,
      role: roleForFamily(family),
      layoutFamily: family,
      contentPoints: contentPoints.length > 0 ? contentPoints.slice(0, 5) : [subject],
      subject,
      domain: ds.domain,
      intent: safeIntent,
      imageAssetId,
      sourceCitations: digest?.citations ?? (sources[0] ? [sources[0].fileName] : []),
      ...(dataVisual
        ? {
            dataVisual: {
              kind: dataVisual.kind === 'table' ? 'bar' : dataVisual.kind,
              seriesName: tables[0]?.sheetName || title,
              labels: dataVisual.items.map((it) => it.label),
              values: dataVisual.items.map((it) => it.numericValue ?? 0),
            },
          }
        : {}),
    });

    const mappedFamily =
      num === 1
        ? 'hero'
        : count > 1 && num === count
          ? 'close'
          : imageAssetId
            ? 'image-focus'
            : dataVisual
              ? 'data-chart'
              : visualModelToBlueprintFamily(transformed.kind, family);

    slides.push({
      slideNumber: num,
      title: scrubCopy(title, 120) || `Slide ${num}`,
      role: roleForFamily(mappedFamily),
      layoutFamily: mappedFamily,
      composition: compositionForFamily(mappedFamily),
      keyMessage: scrubCopy(keyMessage, 220) || title,
      contentPoints: (contentPoints.length > 0 ? contentPoints : [keyMessage]).slice(0, 5),
      visualEvidence: imageAssetId
        ? `Uploaded asset "${imageAssetLabel}" framed alongside editorial analysis`
        : dataVisual || transformed.chart
          ? `Calibrated SVG data visualization (${transformed.chart?.chartKind ?? dataVisual?.kind ?? 'bar'})`
          : `${transformed.kind} visual structure synthesized from slide content`,
      ...(dataVisual
        ? { dataVisual }
        : transformed.chart
          ? {
              dataVisual: {
                kind: transformed.chart.chartKind === 'line-area' ? 'line' : transformed.chart.chartKind === 'donut' ? 'donut' : 'bar',
                items: transformed.chart.labels.map((lbl, idx) => ({
                  label: lbl,
                  value: transformed.chart!.displayValues[idx] ?? String(transformed.chart!.values[idx]),
                  numericValue: transformed.chart!.values[idx],
                })),
              },
            }
          : {}),
      ...(imageAssetId ? { imageAssetId, imageAssetLabel } : {}),
      sourceCitations: digest?.citations ?? (sources[0] ? [sources[0].fileName] : []),
      density: mappedFamily === 'hero' || mappedFamily === 'divider' || mappedFamily === 'close' ? 'low' : 'medium',
      transformationKind: transformed.kind,
    });
  }

  const normalizedSlides = enforceLayoutDiversity(slides);
  const compSequence = sequenceDeckCompositions(
    normalizedSlides.map((s) => ({
      slideNumber: s.slideNumber,
      totalSlides: count,
      role: s.role,
      layoutFamily: s.layoutFamily,
      transformationKind: (s.transformationKind as VisualTransformationKind) || 'system-architecture',
      hasChart: Boolean(s.dataVisual),
      hasImageAsset: Boolean(s.imageAssetId),
    })),
    ds,
  );

  const enrichedSlides = normalizedSlides.map((s, idx) => {
    const comp = compSequence[idx];
    const choreo = describeSlideChoreography(
      comp.id,
      (s.transformationKind as VisualTransformationKind) || 'system-architecture',
      s.slideNumber,
      count,
      s.role,
    );
    return {
      ...s,
      compositionBlueprint: comp.id as CompositionBlueprintId,
      motionProfile: choreo.profile,
      transitionKind: choreo.transitionKind,
    };
  });

  return {
    intentProfile: {
      topic: subject,
      audience,
      purpose,
      tone: normalizeStoryTone(ds.tone),
      language,
      desiredSlideCount: count,
      isDeckCreation: !EXPLICIT_SINGLE_SLIDE_RE.test(safeIntent),
      visualDirection,
      designDirectives: [ds.artDirectionName, `visual motif: ${ds.visualMotif}`],
      contentConstraints: [],
      groundedInFiles: hasFiles,
    },
    deckTitle: subject,
    themeName,
    narrativeArc: `Open on ${subject}'s central thesis, transform underlying concepts into varied visual structures (architecture, process, chronology, spatial maps, comparisons, grounded metrics), and converge on decisive strategic takeaways.`,
    designSystem: {
      artDirectionName: ds.artDirectionName,
      paletteHint: `${ds.tokens.bg} / ${ds.tokens.surface} / ${ds.tokens.accent} / ${ds.tokens.accentSecondary} / ${ds.tokens.text}`,
      paletteColors: [ds.tokens.bg, ds.tokens.surface, ds.tokens.accent, ds.tokens.accentSecondary, ds.tokens.text],
      tokens: { ...ds.tokens },
      fontPair: { display: ds.fontPair.display, body: ds.fontPair.body },
      chartPalette: [...ds.chartPalette],
      typographyHierarchy: `${ds.fontPair.display} display (${ds.typeScale.coverTitlePx}px cover / ${ds.typeScale.slideTitlePx}px slides) paired with ${ds.fontPair.body} body (${ds.typeScale.bodyPx}px, ${ds.typeScale.measureCh}ch measure)`,
      spacingDiscipline: `1280x720 precision stage with varied asymmetric/full-span compositions and <=60 words per slide`,
      visualMotif: `${ds.artDirectionName} (${ds.visualMotif})`,
      motionPolicy: wantsStatic
        ? 'static, clean readability'
        : 'Purposeful finite choreography (<=1.2s): masked headline rise, SVG stroke drawing, staggered node entry, settling 1x both',
    },
    slides: enrichedSlides,
  };
}

const ARCHITECT_SYSTEM_PROMPT = `You are the R1 Presentation Creative Director, Information Designer & Architect. Plan a coherent, bespoke, art-directed presentation blueprint BEFORE any HTML/CSS/SVG is written.

RULES:
1. Reply ONLY with one valid JSON object matching the schema below. No markdown fences or prose.
2. CREATIVE DIRECTION: Analyze topic, audience, objective, and emotional tone to invent an authentic palette (\`designSystem.paletteColors\`: 4-5 hex colors with bg, surface, accent, secondaryAccent, text passing WCAG contrast) and bespoke font pairing (\`designSystem.fontPair\`) tailored to the subject — NEVER force unrelated subjects into the same generic ivory or navy look.
3. VISUAL TRANSFORMATION: Transform prose concepts into concrete visual structures (processes -> process/flow, comparisons -> comparison matrix, chronology -> timeline, statistics -> data-chart, relationships -> diagram/network, spatial/geographic -> spatial map, key claim -> quote statement).
4. SOURCE INTEGRITY: Never invent statistics, dates, citations, names, or quantitative claims not supported by the prompt or attached files.
5. VARIETY: No two consecutive slides may share the same \`layoutFamily\`. Mix asymmetric splits, full-span SVG visualizations, timelines, comparison lanes, and editorial compositions.
6. UPLOADED VISUAL ASSETS: Actively assign EVERY verified \`imageAssetId\` listed under VERIFIED USER UPLOADED IMAGES across Cover, Showcase, and Closing slides — never ignore uploaded user images or invent external URLs.
7. MOTION: Plan purposeful, finite-settling entrance choreography (\`designSystem.motionPolicy\`, e.g. staggered headline reveal + SVG path drawing + staggered nodes, settling 1x both).
8. DENSITY: Keep each slide concise (2-4 contentPoints, <=12 words each) so everything fits comfortably in 1280x720.

Available R1 base themes (fallback anchors): R1 Editorial, R1 Ink, R1 Minimal, R1 Data, R1 Midnight Executive, R1 Swiss Neon, R1 Obsidian Keynote, R1 Parchment.
Allowed slide roles: cover | section-divider | editorial | split-screen | image-focus | comparison | timeline | process | data-chart | infographic | kpi-metrics | quote-statement | conclusion.
Allowed layoutFamily values: hero | editorial | split | image-focus | metric | data-chart | process | comparison | timeline | diagram | infographic | grid | divider | quote | close.
Allowed dataVisual.kind values: bar | line | donut | kpi | table.
Keep intentProfile.tone as a concise 2-6 word tonal descriptor (<=120 chars).

JSON shape:
{"intentProfile":{"topic":"...","audience":"...","purpose":"...","tone":"concise 2-6 words (<=120 chars)","language":"","desiredSlideCount":6,"isDeckCreation":true,"visualDirection":"editorial","designDirectives":["..."],"contentConstraints":["..."],"groundedInFiles":false},"deckTitle":"...","themeName":"R1 Midnight Executive","narrativeArc":"...","designSystem":{"artDirectionName":"...","paletteHint":"...","paletteColors":["#090E1A","#11192C","#38BDF8","#A78BFA","#F4F7FB"],"fontPair":{"display":"font stack","body":"font stack"},"typographyHierarchy":"...","spacingDiscipline":"...","visualMotif":"...","motionPolicy":"Purposeful finite stagger settling 1x both"},"slides":[{"slideNumber":1,"title":"...","role":"cover","layoutFamily":"hero","composition":"asymmetric-hero","compositionBlueprint":"cinematic-asymmetric-hero","transformationKind":"hero-thesis","motionProfile":"cinematic-statement","transitionKind":"fade","keyMessage":"...","contentPoints":["..."],"visualEvidence":"...","imageAssetId":"optional verified id","sourceCitations":["optional file p.N"],"density":"low"}]}`;

const ROLE_ALIASES: Record<string, SlideRole> = {
  title: 'cover',
  hero: 'cover',
  closing: 'conclusion',
  close: 'conclusion',
  summary: 'conclusion',
  takeaways: 'conclusion',
  divider: 'section-divider',
  section: 'section-divider',
  chart: 'data-chart',
  data: 'data-chart',
  metrics: 'kpi-metrics',
  kpi: 'kpi-metrics',
  split: 'split-screen',
  quote: 'quote-statement',
  diagram: 'infographic',
  architecture: 'infographic',
};

const LAYOUT_FAMILY_ALIASES: Record<string, ArchetypeFamily> = {
  cover: 'hero',
  title: 'hero',
  conclusion: 'close',
  closing: 'close',
  architecture: 'diagram',
  network: 'diagram',
  chart: 'data-chart',
  data: 'data-chart',
  kpi: 'metric',
  metrics: 'metric',
  'split-screen': 'split',
  'section-divider': 'divider',
  section: 'divider',
  'quote-statement': 'quote',
};

function normalizeRawArchitectBlueprint(raw: unknown): unknown {
  if (!raw || typeof raw !== 'object' || Array.isArray(raw)) return raw;
  const copy = { ...(raw as Record<string, unknown>) };
  if (copy.intentProfile && typeof copy.intentProfile === 'object' && !Array.isArray(copy.intentProfile)) {
    const ip = { ...(copy.intentProfile as Record<string, unknown>) };
    if (typeof ip.tone === 'string') {
      ip.tone = normalizeStoryTone(ip.tone);
    }
    copy.intentProfile = ip;
  }
  if (Array.isArray(copy.slides)) {
    copy.slides = copy.slides.map((s) => {
      if (!s || typeof s !== 'object' || Array.isArray(s)) return s;
      const sc = { ...(s as Record<string, unknown>) };
      if (typeof sc.role === 'string') {
        const key = sc.role.trim().toLowerCase().replace(/[\s_]+/g, '-');
        sc.role = (SLIDE_ROLES as readonly string[]).includes(key) ? key : (ROLE_ALIASES[key] ?? sc.role);
      }
      if (typeof sc.layoutFamily === 'string') {
        const key = sc.layoutFamily.trim().toLowerCase().replace(/[\s_]+/g, '-');
        sc.layoutFamily = (LAYOUT_FAMILIES as readonly string[]).includes(key)
          ? key
          : (LAYOUT_FAMILY_ALIASES[key] ?? sc.layoutFamily);
      }
      return sc;
    });
  }
  return copy;
}

/**
 * Plan a Presentation Blueprint using the LLM Architect when creating a deck
 * (with bounded timeout and strict schema + asset validation), degrading cleanly
 * to the source-aware deterministic blueprint on failure or in test runs.
 */
export async function planPresentationBlueprint(args: {
  intent: string;
  doc: Presentation | null;
  sourceBundle?: ReferenceContextBundle;
  requestedThemeName?: string;
  desiredSlideCount?: number;
  model?: string;
  signal?: AbortSignal;
  timeoutMs?: number;
  studio4ThemePrompt?: string;
  runArchitect?: typeof generateJson;
}): Promise<PlanBlueprintResult> {
  const fallbackBlueprint = buildDeterministicBlueprint(args);
  const count = fallbackBlueprint.intentProfile.desiredSlideCount;

  // Preserve single-mock unit test predictability unless caller explicitly injects an architect runner.
  if (!args.runArchitect && process.env.NODE_ENV === 'test') {
    return { blueprint: fallbackBlueprint, source: 'deterministic' };
  }
  if (!fallbackBlueprint.intentProfile.isDeckCreation || count < 2) {
    return { blueprint: fallbackBlueprint, source: 'deterministic' };
  }
  if (args.signal?.aborted) {
    return { blueprint: fallbackBlueprint, source: 'deterministic' };
  }

  const transport = args.runArchitect ?? generateJson;
  try {
    const apiKey = args.runArchitect ? 'injected' : await resolveAiKey();
    if (!apiKey) return { blueprint: fallbackBlueprint, source: 'deterministic' };

    const promptParts = [
      `DESIGN & PRESENTATION REQUEST (target exactly ${count} slides):\n${clampIntent(args.intent).slice(0, 6000)}`,
      args.requestedThemeName ? `LOCKED R1 THEME: ${args.requestedThemeName}` : '',
      args.studio4ThemePrompt ? args.studio4ThemePrompt.slice(0, 2400) : '',
      args.sourceBundle?.promptSection ? args.sourceBundle.promptSection.slice(0, 8000) : '',
    ].filter(Boolean);

    const raw = await transport<unknown>({
      systemPrompt: ARCHITECT_SYSTEM_PROMPT,
      userPrompt: promptParts.join('\n\n'),
      apiKey,
      temperature: 0.35,
      maxTokens: 5500,
      timeoutMs: Math.min(35_000, args.timeoutMs ?? 35_000),
      ...(args.signal ? { signal: args.signal } : {}),
      ...(args.model ? { model: args.model } : {}),
    });

    const parsed = PresentationBlueprintSchema.safeParse(normalizeRawArchitectBlueprint(raw));
    if (!parsed.success) {
      return { blueprint: fallbackBlueprint, source: 'deterministic' };
    }

    const allowedAssets = new Set((args.sourceBundle?.visualAssets ?? []).map((a) => a.assetId));
    const assetNameById = new Map((args.sourceBundle?.visualAssets ?? []).map((a) => [a.assetId, a.fileName]));

    let slides: SlideBlueprint[] = parsed.data.slides.slice(0, count).map((s) => {
      const validAsset = s.imageAssetId && allowedAssets.has(s.imageAssetId) ? s.imageAssetId : undefined;
      return {
        ...s,
        ...(validAsset ? { imageAssetId: validAsset, imageAssetLabel: assetNameById.get(validAsset) } : { imageAssetId: undefined, imageAssetLabel: undefined }),
      };
    });
    while (slides.length < count) {
      const fill = fallbackBlueprint.slides[slides.length] ?? fallbackBlueprint.slides[fallbackBlueprint.slides.length - 1];
      slides.push({ ...fill, slideNumber: slides.length + 1 });
    }
    slides = enforceLayoutDiversity(slides);

    const themeName =
      findTheme(args.requestedThemeName)?.name ??
      findTheme(parsed.data.themeName)?.name ??
      fallbackBlueprint.themeName;

    // Synthesize / verify custom LLM Art Direction palette & typography when provided
    const synthesizedDs = synthesizeDesignSystem({
      intent: fallbackBlueprint.intentProfile.topic || args.intent,
      audience: parsed.data.intentProfile.audience,
      tone: parsed.data.intentProfile.tone,
      deckSeed: args.doc?.id,
      requestedThemeName: args.requestedThemeName,
      llmPalette: parsed.data.designSystem.paletteColors,
      llmTypePairing: parsed.data.designSystem.fontPair,
      llmVisualMotif: parsed.data.designSystem.visualMotif,
    });
    const compSequence = sequenceDeckCompositions(
      slides.map((s) => ({
        slideNumber: s.slideNumber,
        totalSlides: count,
        role: s.role,
        layoutFamily: s.layoutFamily,
        transformationKind: (s.transformationKind as VisualTransformationKind) || 'system-architecture',
        hasChart: Boolean(s.dataVisual),
        hasImageAsset: Boolean(s.imageAssetId),
      })),
      synthesizedDs,
    );
    const enrichedLlmSlides = slides.map((s, idx) => ({
      ...s,
      compositionBlueprint: s.compositionBlueprint || compSequence[idx].id,
      motionProfile:
        s.motionProfile ||
        describeSlideChoreography(
          compSequence[idx].id,
          (s.transformationKind as VisualTransformationKind) || 'system-architecture',
          s.slideNumber,
          count,
          s.role,
        ).profile,
    }));

    return {
      blueprint: {
        ...parsed.data,
        themeName: args.requestedThemeName ? themeName : synthesizedDs.baseThemeName,
        designSystem: {
          ...parsed.data.designSystem,
          artDirectionName: parsed.data.designSystem.artDirectionName || synthesizedDs.artDirectionName,
          tokens: parsed.data.designSystem.tokens ?? { ...synthesizedDs.tokens },
          fontPair: {
            display: synthesizedDs.fontPair.display,
            body: synthesizedDs.fontPair.body,
          },
          chartPalette: [...synthesizedDs.chartPalette],
        },
        intentProfile: {
          ...parsed.data.intentProfile,
          desiredSlideCount: count,
          groundedInFiles: (args.sourceBundle?.fileIds.length ?? 0) > 0,
        },
        slides: enrichedLlmSlides,
      },
      source: 'llm',
    };
  } catch {
    return { blueprint: fallbackBlueprint, source: 'deterministic' };
  }
}

/**
 * Render the authoritative blueprint (or a parallel shard slice of it) for the
 * downstream slide-generation LLM turns.
 */
export function renderBlueprintForPrompt(
  blueprint: PresentationBlueprint,
  slice?: { startSlide: number; endSlide: number },
): string {
  const chosenSlides = slice
    ? blueprint.slides.filter((s) => s.slideNumber >= slice.startSlide && s.slideNumber <= slice.endSlide)
    : blueprint.slides;

  const slideLines = chosenSlides.map((s) => {
    const assetNote = s.imageAssetId ? ` | USE VERIFIED ASSET assetId="${s.imageAssetId}" (${s.imageAssetLabel ?? 'image'})` : '';
    const dataNote = s.dataVisual
      ? ` | DATA (${s.dataVisual.kind}): ${s.dataVisual.items.map((it) => `${it.label}=${it.value}`).join(', ')}`
      : '';
    const citeNote = s.sourceCitations.length > 0 ? ` | CITE: ${s.sourceCitations.join(', ')}` : '';
    const compNote = s.compositionBlueprint ? ` · ${s.compositionBlueprint}` : '';
    const motionNote = s.motionProfile ? ` | MOTION: ${s.motionProfile}` : '';
    return [
      `  Slide ${s.slideNumber} [${s.layoutFamily} / ${s.role}${compNote}]: "${s.title}"`,
      `    Message: ${s.keyMessage}`,
      `    Points: ${s.contentPoints.join(' · ')}`,
      `    Visual: ${s.visualEvidence}${assetNote}${dataNote}${citeNote}${motionNote}`,
    ].join('\n');
  });

  const dsTokens = blueprint.designSystem.tokens;
  const paletteLine = dsTokens
    ? `ART DIRECTION: ${blueprint.designSystem.artDirectionName ?? blueprint.themeName} | TOKENS: bg=${dsTokens.bg}, surface=${dsTokens.surface}, accent=${dsTokens.accent}, accent2=${dsTokens.accentSecondary ?? dsTokens.accent}, text=${dsTokens.text}, muted=${dsTokens.muted}`
    : `ART DIRECTION: ${blueprint.designSystem.paletteHint}`;

  return [
    `PRESENTATION ARCHITECT BLUEPRINT (authoritative art direction & structure — implement every slide completely):`,
    `TOPIC: ${blueprint.intentProfile.topic} | AUDIENCE: ${blueprint.intentProfile.audience} | BASE THEME: ${blueprint.themeName}`,
    paletteLine,
    `ARC: ${blueprint.narrativeArc}`,
    `TYPOGRAPHY & SPACE: ${blueprint.designSystem.typographyHierarchy} | ${blueprint.designSystem.spacingDiscipline}`,
    `MOTION POLICY: ${blueprint.designSystem.motionPolicy}`,
    `SLIDE SPECIFICATIONS (${chosenSlides.length} slide${chosenSlides.length === 1 ? '' : 's'} in this batch, ${blueprint.slides.length} total):`,
    ...slideLines,
  ].join('\n');
}

/** Convert a `PresentationBlueprint` to `CreativeDirection` keeping custom Art Direction tokens. */
export function blueprintToCreativeDirection(blueprint: PresentationBlueprint): CreativeDirection {
  const theme = findTheme(blueprint.themeName);
  const tokens = blueprint.designSystem.tokens ?? theme?.tokens ?? {};
  const palette = [
    tokens.bg ?? '#0B1120',
    tokens.surface ?? '#151F32',
    tokens.text ?? '#F8FAFC',
    tokens.accent ?? '#38BDF8',
    ...(tokens.accentSecondary ? [tokens.accentSecondary] : []),
  ];
  return {
    audience: blueprint.intentProfile.audience,
    purpose: blueprint.intentProfile.purpose,
    language: blueprint.intentProfile.language,
    narrative: blueprint.narrativeArc,
    tone: normalizeStoryTone(blueprint.intentProfile.tone),
    designLanguage: `${blueprint.designSystem.artDirectionName ?? blueprint.designSystem.visualMotif}; ${blueprint.designSystem.spacingDiscipline}`,
    artDirectionName: blueprint.designSystem.artDirectionName,
    visualMetaphor: blueprint.designSystem.visualMotif,
    designTokens: Object.keys(tokens).length > 0 ? { ...tokens } : undefined,
    palette,
    typePairing: {
      display: blueprint.designSystem.fontPair?.display ?? theme?.fontPair?.display ?? 'Charter, Georgia, serif',
      body: blueprint.designSystem.fontPair?.body ?? theme?.fontPair?.body ?? 'Inter, system-ui, sans-serif',
    },
    shapeVocabulary: ['bespoke domain SVG illustrations', 'hairline rules', 'multi-tier architecture stacks', 'process flow paths', 'comparison matrices'],
    imageStrategy: blueprint.intentProfile.groundedInFiles
      ? 'Use verified uploaded image assetIds where assigned, plus bespoke inline SVG diagrams, spatial maps, and quantitative charts.'
      : 'Synthesize domain-specific SVG diagrams, cartographic/spatial maps, conceptual metaphors, and strictly source-grounded quantitative charts.',
    motionStrategy: blueprint.designSystem.motionPolicy,
    transitionStrategy: 'Coordinated fade, morph, push, split, and reveal transitions between slides',
    layoutVariety: 'Each slide renders a distinct spatial composition matched to its content transformation with zero consecutive repeats.',
    slides: blueprint.slides.map((s) => ({
      title: s.title,
      visualConcept: s.visualEvidence,
      composition: s.compositionBlueprint || s.composition,
      layoutClass: s.layoutFamily,
      ...(s.transformationKind ? { transformationKind: s.transformationKind } : {}),
      ...(s.motionProfile ? { motionProfile: s.motionProfile } : {}),
      ...(s.transitionKind ? { transitionKind: s.transitionKind } : {}),
    })),
    enrichment: blueprint.intentProfile.contentConstraints.slice(0, 8),
  };
}

export function blueprintSlidesAsInputs(blueprint: PresentationBlueprint): BlueprintSlideInput[] {
  return blueprint.slides.map((s) => ({
    slideNumber: s.slideNumber,
    title: s.title,
    role: s.role,
    layoutFamily: s.layoutFamily,
    keyMessage: s.keyMessage,
    contentPoints: s.contentPoints,
    visualEvidence: s.visualEvidence,
    ...(s.dataVisual ? { dataVisual: s.dataVisual } : {}),
    ...(s.imageAssetId ? { imageAssetId: s.imageAssetId, imageAssetLabel: s.imageAssetLabel } : {}),
    sourceCitations: s.sourceCitations,
    ...(s.compositionBlueprint ? { compositionBlueprint: s.compositionBlueprint } : {}),
    ...(s.transformationKind ? { transformationKind: s.transformationKind } : {}),
    ...(s.motionProfile ? { motionProfile: s.motionProfile } : {}),
    ...(s.transitionKind ? { transitionKind: s.transitionKind } : {}),
  }));
}
