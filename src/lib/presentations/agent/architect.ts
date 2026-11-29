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
  pickAgencyThemeName,
  scrubCopy,
  type ArchetypeFamily,
  type BlueprintSlideInput,
} from './archetypes';
import type { CreativeDirection } from './creative-direction';
import { isMultiSlideDeckCreation, requestedSlideCount, VISUAL_DIRECTIONS } from './design';
import { clampIntent } from './intent-spec';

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
  tone: z.string().trim().min(1).max(160),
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

/**
 * Deterministic smart Presentation Blueprint built locally from user intent,
 * document theme, extracted file headings/tables, and verified uploaded images.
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
  const themeName =
    findTheme(args.requestedThemeName)?.name ??
    pickAgencyThemeName(safeIntent, args.doc?.theme?.name);
  const theme = findTheme(themeName);
  const tokens = theme?.tokens ?? {};
  const visualDirection = detectVisualDirection(safeIntent);
  const language = detectLanguage(safeIntent);
  const audience = detectAudience(safeIntent);
  const purpose = detectPurpose(safeIntent, hasFiles);

  const visualAssets: ResolvedUploadedAsset[] = bundle?.visualAssets ?? [];
  const tables = bundle?.tables ?? [];
  const sources = bundle?.sources ?? [];

  const slides: SlideBlueprint[] = [];
  for (let i = 0; i < count; i += 1) {
    const num = i + 1;
    let family: ArchetypeFamily;
    if (num === 1) family = 'hero';
    else if (count > 1 && num === count) family = 'close';
    else family = MIDDLE_ARCHETYPE_ROTATION[(num - 2) % MIDDLE_ARCHETYPE_ROTATION.length];

    let dataVisual: SlideBlueprint['dataVisual'];
    let imageAssetId: string | undefined;
    let imageAssetLabel: string | undefined;

    if (num > 1 && num < count) {
      const tableIdx = tables.findIndex((_, tIdx) => tIdx + 2 === num);
      if (tableIdx >= 0) {
        family = 'data-chart';
        dataVisual = tableToDataVisual(tables[tableIdx]);
      } else if (visualAssets.length > 0 && num === Math.min(count - 1, 2 + (tables.length > 0 ? 1 : 0))) {
        const asset = visualAssets[0];
        family = 'image-focus';
        imageAssetId = asset.assetId;
        imageAssetLabel = asset.fileName;
      }
    }

    const digest = num > 1 ? extractSourcePointsFromDigest(sources, num) : null;
    const title =
      num === 1
        ? subject
        : num === count
          ? 'Key Takeaways & Next Steps'
          : digest?.title ||
            (family === 'data-chart' && tables[0]
              ? `${tables[0].sheetName}: Quantitative Analysis`
              : `${subject}: Aspect ${num}`);

    const keyMessage =
      num === 1
        ? `Focused synthesis covering ${subject}${sources.length ? ` grounded in ${sources.length} source file(s)` : ''}.`
        : digest?.keyMessage || `Focused analysis of ${title}.`;

    const contentPoints =
      digest?.points ??
      (dataVisual
        ? dataVisual.items.map((it) => `${it.label}: ${it.value}`)
        : [`Core principle: ${title}`, `Evidence & structure grounded in request scope`, `Clear actionability for ${audience}`]);

    slides.push({
      slideNumber: num,
      title: scrubCopy(title, 120) || `Slide ${num}`,
      role: roleForFamily(family),
      layoutFamily: family,
      composition: compositionForFamily(family),
      keyMessage: scrubCopy(keyMessage, 220) || title,
      contentPoints: contentPoints.slice(0, 5),
      visualEvidence: imageAssetId
        ? `Uploaded image asset "${imageAssetLabel}" framed in .r1-media-frame alongside structured summary`
        : dataVisual
          ? `Bar chart panel rendering verified source figures from ${tables[0]?.fileName ?? 'data'}`
          : `${compositionForFamily(family)} composition with inline SVG visual anchors`,
      ...(dataVisual ? { dataVisual } : {}),
      ...(imageAssetId ? { imageAssetId, imageAssetLabel } : {}),
      sourceCitations: digest?.citations ?? (sources[0] ? [sources[0].fileName] : []),
      density: family === 'hero' || family === 'divider' || family === 'close' ? 'low' : 'medium',
    });
  }

  return {
    intentProfile: {
      topic: subject,
      audience,
      purpose,
      tone: visualDirection === 'academic' ? 'scholarly, precise, and accessible' : 'confident, editorial, and clear',
      language,
      desiredSlideCount: count,
      isDeckCreation: !EXPLICIT_SINGLE_SLIDE_RE.test(safeIntent),
      visualDirection,
      designDirectives: [themeName, `visual direction: ${visualDirection}`],
      contentConstraints: [],
      groundedInFiles: hasFiles,
    },
    deckTitle: subject,
    themeName,
    narrativeArc: `Open with the thesis of ${subject}, build supporting evidence across structured non-repeating slides, and close with concrete takeaways.`,
    designSystem: {
      paletteHint: `${tokens.bg ?? '#0B1120'} / ${tokens.surface ?? '#151F32'} / ${tokens.accent ?? '#38BDF8'} / ${tokens.text ?? '#F8FAFC'}`,
      typographyHierarchy: `Display 56-72px, subheading 20-24px, body 15-18px, eyebrow 13px tracked uppercase`,
      spacingDiscipline: `1280x720 stage with 64px top/bottom, 80px left/right margins and <=65 words per slide`,
      visualMotif: `R1 ${themeName} Agency UI Kit with inline SVG icons and clean hairline dividers`,
      motionPolicy: /\b(animat|motion|reveal)\b/i.test(safeIntent)
        ? 'finite entrance stagger settling with forwards'
        : 'static, clean readability',
    },
    slides: enforceLayoutDiversity(slides),
  };
}

const ARCHITECT_SYSTEM_PROMPT = `You are the R1 Presentation Architect. Plan a complete, coherent, designer-grade slide presentation blueprint BEFORE any HTML/CSS is written.

RULES:
1. Reply ONLY with one valid JSON object matching the schema below. No markdown fences or prose.
2. STRICTLY SEPARATE DESIGN INSTRUCTIONS (tone, styling, count, audience) from AUTHORITATIVE SOURCE MATERIAL (facts, figures, quotes, citations).
3. SOURCE INTEGRITY: Never invent statistics, dates, citations, names, or quantitative claims not supported by the prompt or attached files.
4. VARIETY: No two consecutive slides may share the same \`layoutFamily\`. Match \`layoutFamily\` honestly to content (cover->hero, chapter->divider, thesis->editorial/split, photo->image-focus, KPIs->metric, table/series->data-chart, steps->process, vs->comparison, dates->timeline, system->diagram, 2x2->infographic).
5. UPLOADED VISUAL ASSETS: Only reference an \`imageAssetId\` listed under VERIFIED UPLOADED VISUAL ASSETS. Never invent asset ids or URLs.
6. DENSITY: Keep each slide concise (2-4 contentPoints, <=12 words each) so everything fits comfortably in 1280x720.

Available R1 themes: R1 Editorial, R1 Ink, R1 Minimal, R1 Data, R1 Midnight Executive, R1 Swiss Neon, R1 Obsidian Keynote, R1 Parchment.

JSON shape:
{"intentProfile":{"topic":"...","audience":"...","purpose":"...","tone":"...","language":"","desiredSlideCount":6,"isDeckCreation":true,"visualDirection":"editorial","designDirectives":["..."],"contentConstraints":["..."],"groundedInFiles":false},"deckTitle":"...","themeName":"R1 Midnight Executive","narrativeArc":"...","designSystem":{"paletteHint":"...","typographyHierarchy":"...","spacingDiscipline":"...","visualMotif":"...","motionPolicy":"..."},"slides":[{"slideNumber":1,"title":"...","role":"cover","layoutFamily":"hero","composition":"asymmetric-hero","keyMessage":"...","contentPoints":["..."],"visualEvidence":"...","imageAssetId":"optional verified id","sourceCitations":["optional file p.N"],"density":"low"}]}`;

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
      args.sourceBundle?.promptSection ? args.sourceBundle.promptSection.slice(0, 8000) : '',
    ].filter(Boolean);

    const raw = await transport<unknown>({
      systemPrompt: ARCHITECT_SYSTEM_PROMPT,
      userPrompt: promptParts.join('\n\n'),
      apiKey,
      temperature: 0.35,
      maxTokens: 3000,
      timeoutMs: Math.min(18_000, args.timeoutMs ?? 15_000),
      ...(args.signal ? { signal: args.signal } : {}),
      ...(args.model ? { model: args.model } : {}),
    });

    const parsed = PresentationBlueprintSchema.safeParse(raw);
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

    return {
      blueprint: {
        ...parsed.data,
        themeName,
        intentProfile: {
          ...parsed.data.intentProfile,
          desiredSlideCount: count,
          groundedInFiles: (args.sourceBundle?.fileIds.length ?? 0) > 0,
        },
        slides,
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
    return [
      `  Slide ${s.slideNumber} [${s.layoutFamily} / ${s.role}]: "${s.title}"`,
      `    Message: ${s.keyMessage}`,
      `    Points: ${s.contentPoints.join(' · ')}`,
      `    Visual: ${s.visualEvidence}${assetNote}${dataNote}${citeNote}`,
    ].join('\n');
  });

  return [
    `PRESENTATION ARCHITECT BLUEPRINT (authoritative structure — implement every slide completely):`,
    `TOPIC: ${blueprint.intentProfile.topic} | AUDIENCE: ${blueprint.intentProfile.audience} | THEME: ${blueprint.themeName}`,
    `ARC: ${blueprint.narrativeArc}`,
    `TYPOGRAPHY & SPACE: ${blueprint.designSystem.typographyHierarchy} | ${blueprint.designSystem.spacingDiscipline}`,
    `MOTION POLICY: ${blueprint.designSystem.motionPolicy}`,
    `SLIDE SPECIFICATIONS (${chosenSlides.length} slide${chosenSlides.length === 1 ? '' : 's'} in this batch, ${blueprint.slides.length} total):`,
    ...slideLines,
  ].join('\n');
}

/** Convert a `PresentationBlueprint` to `CreativeDirection` for existing downstream helpers. */
export function blueprintToCreativeDirection(blueprint: PresentationBlueprint): CreativeDirection {
  const theme = findTheme(blueprint.themeName);
  const tokens = theme?.tokens ?? {};
  const palette = [
    tokens.bg ?? '#0B1120',
    tokens.surface ?? '#151F32',
    tokens.text ?? '#F8FAFC',
    tokens.accent ?? '#38BDF8',
  ];
  return {
    audience: blueprint.intentProfile.audience,
    purpose: blueprint.intentProfile.purpose,
    language: blueprint.intentProfile.language,
    narrative: blueprint.narrativeArc,
    tone: blueprint.intentProfile.tone,
    designLanguage: `${blueprint.designSystem.visualMotif}; ${blueprint.designSystem.spacingDiscipline}`,
    palette,
    typePairing: {
      display: theme?.fontPair?.display ?? 'Charter, Georgia, serif',
      body: theme?.fontPair?.body ?? 'Inter, system-ui, sans-serif',
    },
    shapeVocabulary: ['hairline rules', '.r1-card', '.r1-callout-box', 'inline SVG diagrams & charts', '.r1-media-frame'],
    imageStrategy: blueprint.intentProfile.groundedInFiles
      ? 'Use verified uploaded image assetIds where assigned, plus inline SVG charts and diagrams.'
      : 'Use crisp inline SVG charts, diagrams, icons, and structured UI Kit surfaces.',
    motionStrategy: blueprint.designSystem.motionPolicy,
    transitionStrategy: 'subtle fade or slide transitions between major sections',
    layoutVariety: 'Each slide follows its assigned Blueprint layoutFamily with zero consecutive repeats.',
    slides: blueprint.slides.map((s) => ({
      title: s.title,
      visualConcept: s.visualEvidence,
      composition: s.composition,
      layoutClass: s.layoutFamily,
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
  }));
}
