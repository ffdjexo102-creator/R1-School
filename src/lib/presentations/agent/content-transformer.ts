/**
 * R1 Presentation Design Engine — Content Analysis & Visual Transformation Engine.
 *
 * Converts raw prose / blueprint notes into domain-authentic visual structures
 * (process pipelines, relational networks, layered architectures, chronological
 * timelines, spatial maps, comparison matrices, conceptual metaphors, and
 * strictly source-grounded quantitative charts).
 *
 * Hard Factual Guard: NEVER fabricates statistics, percentages, years, or
 * citations. Quantitative charts are generated ONLY when explicit numeric values
 * exist in supplied blueprint data or prompt/reference text.
 */

export type VisualTransformationKind =
  | 'hero-thesis'
  | 'process-pipeline'
  | 'chronological-timeline'
  | 'comparative-matrix'
  | 'quantitative-chart'
  | 'proportional-infographic'
  | 'system-architecture'
  | 'network-topology'
  | 'spatial-map'
  | 'conceptual-metaphor'
  | 'typographic-statement'
  | 'editorial-showcase'
  | 'chapter-divider'
  | 'synthesis-close';

export type ConceptualMetaphorKind =
  | 'neural-attention'
  | 'stratigraphic-temple'
  | 'wave-optics'
  | 'strategic-flywheel'
  | 'planetary-cycle'
  | 'isometric-planes'
  | 'equilibrium-prism';

export interface VisualNodeItem {
  id: string;
  label: string;
  detail: string;
  badge: string;
  metric?: string;
}

export interface VisualEdgeItem {
  from: string;
  to: string;
  label?: string;
}

export interface VisualComparisonModel {
  leftTitle: string;
  rightTitle: string;
  rows: Array<{
    dimension: string;
    left: string;
    right: string;
  }>;
}

export interface VisualTimelineEvent {
  era: string;
  title: string;
  detail: string;
}

export interface VisualChartModel {
  chartKind: 'bar' | 'lollipop' | 'line-area' | 'donut';
  seriesName: string;
  unit: string;
  labels: string[];
  values: number[];
  displayValues: string[];
  headlineMetric?: string;
}

export interface VisualSpatialZone {
  region: string;
  role: string;
  detail: string;
  xPct: number;
  yPct: number;
}

export interface SlideVisualModel {
  kind: VisualTransformationKind;
  eyebrow: string;
  headline: string;
  thesis: string;
  nodes: VisualNodeItem[];
  edges: VisualEdgeItem[];
  comparison?: VisualComparisonModel;
  timeline?: VisualTimelineEvent[];
  chart?: VisualChartModel;
  spatialZones?: VisualSpatialZone[];
  metaphorKind: ConceptualMetaphorKind;
  callout?: string;
  sourceCitation?: string;
  wordCount: number;
}

export interface TransformSlideContentArgs {
  slideNumber: number;
  totalSlides: number;
  title: string;
  subtitle?: string;
  role?: string;
  layoutFamily?: string;
  contentPoints?: string[];
  visualEvidence?: string;
  subject: string;
  domain: string;
  intent: string;
  imageAssetId?: string;
  sourceCitations?: string[];
  dataVisual?: {
    kind: 'bar' | 'line' | 'pie' | 'donut' | 'kpi';
    seriesName: string;
    labels: string[];
    values: number[];
    displayValues?: string[];
    unit?: string;
  };
}

function clampChars(text: string, max: number): string {
  const clean = String(text ?? '').replace(/\s+/g, ' ').trim();
  if (clean.length <= max) return clean;
  const sliced = clean.slice(0, max - 1);
  const lastSpace = sliced.lastIndexOf(' ');
  const cut = lastSpace > max * 0.55 ? sliced.slice(0, lastSpace) : sliced;
  const trimmed = cut.replace(/[,:;.\-\s]+$/, '');
  return trimmed ? `${trimmed}…` : clean.slice(0, max);
}

function splitLabelAndDetail(raw: string, fallbackIndex: number): { label: string; detail: string } {
  const cleaned = String(raw ?? '').replace(/\s+/g, ' ').trim();
  if (!cleaned) {
    return { label: `Focus ${fallbackIndex}`, detail: 'Structured visual breakdown.' };
  }
  const sep = /^([^:—–-]{3,44})\s*[:—–-]\s+(.+)$/.exec(cleaned);
  if (sep) {
    return {
      label: clampChars(sep[1].trim(), 36),
      detail: clampChars(sep[2].trim(), 86),
    };
  }
  const words = cleaned.split(' ');
  if (words.length <= 4) {
    return {
      label: clampChars(cleaned, 36),
      detail: clampChars(cleaned, 86),
    };
  }
  return {
    label: clampChars(words.slice(0, 3).join(' '), 34),
    detail: clampChars(cleaned, 88),
  };
}

function inferMetaphorKind(domain: string, hay: string): ConceptualMetaphorKind {
  if (domain === 'artificial-intelligence' || /\b(attention|transformer|neural|token|embedding|agent)\b/i.test(hay)) {
    return 'neural-attention';
  }
  if (domain === 'ancient-history' || /\b(ancient|bronze|temple|civilization|dynasty|strata|archaeolog)\b/i.test(hay)) {
    return 'stratigraphic-temple';
  }
  if (domain === 'physics' || /\b(quantum|wave|photon|electrodynamic|interference|optics|field|particle)\b/i.test(hay)) {
    return 'wave-optics';
  }
  if (domain === 'business-strategy' || /\b(flywheel|moat|gtm|retention|strategy|growth|saas)\b/i.test(hay)) {
    return 'strategic-flywheel';
  }
  if (domain === 'environmental-science' || /\b(carbon|ocean|biosphere|climate|cycle|forest|earth|thermohaline)\b/i.test(hay)) {
    return 'planetary-cycle';
  }
  if (domain === 'architecture' || /\b(layer|stack|architect|module|tier|structural)\b/i.test(hay)) {
    return 'isometric-planes';
  }
  return 'equilibrium-prism';
}

/**
 * Extract explicit quantitative values from user/blueprint copy without EVER
 * synthesizing fake numbers. Returns undefined when fewer than 2 grounded
 * numeric measurements share a coherent visualizable structure.
 */
export function extractGroundedChart(args: TransformSlideContentArgs): VisualChartModel | undefined {
  if (args.dataVisual && args.dataVisual.labels.length >= 2 && args.dataVisual.values.length >= 2) {
    const count = Math.min(6, args.dataVisual.labels.length, args.dataVisual.values.length);
    const labels = args.dataVisual.labels.slice(0, count).map((l) => clampChars(l, 18));
    const values = args.dataVisual.values.slice(0, count).map((v) => (Number.isFinite(v) ? v : 0));
    const unit = args.dataVisual.unit ?? '';
    if (values.some((v) => v !== 0)) {
      const displayValues = values.map((v, idx) =>
        args.dataVisual?.displayValues?.[idx] ??
        `${Number.isInteger(v) ? v : Number(v.toFixed(1))}${unit}`,
      );
      const kindMap: Record<string, VisualChartModel['chartKind']> = {
        line: 'line-area',
        pie: 'donut',
        donut: 'donut',
        kpi: 'lollipop',
        bar: 'bar',
      };
      return {
        chartKind: kindMap[args.dataVisual.kind] ?? 'bar',
        seriesName: clampChars(args.dataVisual.seriesName || args.title, 34),
        unit,
        labels,
        values,
        displayValues,
        headlineMetric: displayValues[values.length - 1],
      };
    }
  }

  // Only inspect text belonging to this slide when slide is data/chart-oriented.
  const combinedPoints = (args.contentPoints ?? []).join(' ; ');
  const chartSourceCorpus = `${args.title} ; ${combinedPoints}`;
  const corpus = `${args.title}. ${args.subtitle ?? ''}. ${combinedPoints}`;
  const isDataSlide =
    args.layoutFamily === 'data' ||
    args.layoutFamily === 'metric' ||
    args.layoutFamily === 'infographic' ||
    /\b(metric|benchmark|retention|margin|payback|growth|scaling|rate|share|statistics|cohort)\b/i.test(corpus);

  if (!isDataSlide) return undefined;

  // Match explicit labelled numbers such as "NRR: 128%", "Gross margin 81%", "Legacy 64%"
  const pairRe = /([A-Za-z][A-Za-z0-9 /&+-]{1,26}?)\s*(?::|at|of|=|reached|is|was)?\s*(\d+(?:\.\d+)?)\s*(%|(?:ms|s|x|months?|yrs?|years?|K|M|B|GW|Mt|Gt)\b)?/gi;
  const extracted: Array<{ label: string; value: number; display: string; unit: string }> = [];
  const seenLabels = new Set<string>();
  const seenUnitVal = new Set<string>();

  for (const m of chartSourceCorpus.matchAll(pairRe)) {
    let rawLabel = m[1].trim();
    rawLabel = rawLabel
      .replace(/^(?:(?:from|to|vs\.?|versus|and|with|at|of|in|on|for|by|benchmarks?|context|scaling|examining|synthesis|indicator|measured)\b[:\s-]*)+/i, '')
      .trim();
    const words = rawLabel.split(/\s+/).filter(Boolean);
    if (words.length > 3) {
      rawLabel = words.slice(-2).join(' ');
    }
    const num = Number(m[2]);
    const unit = m[3] ?? '';
    if (!Number.isFinite(num) || num <= 0) continue;
    // Skip structural ordinals like "Slide 3", "Part 2", "Stage 1", "Phase 2"
    if (/^(slide|part|phase|stage|step|tier|section|epoch|chapter|figure|era|dimension)$/i.test(rawLabel)) continue;
    if (/\b(examining|synthesis|focused view|indicator|measured)\b/i.test(rawLabel)) continue;
    // Skip calendar years unless paired with a distinct measurement elsewhere
    if (!unit && num >= 1500 && num <= 2100 && /\b(year|era|bce|ce|circa|in)\b/i.test(corpus)) continue;
    const key = rawLabel.toLowerCase();
    if (seenLabels.has(key) || rawLabel.length < 2) continue;

    let normalized = num;
    if (unit === 'M') normalized = num * 1000;
    else if (unit === 'B') normalized = num * 1_000_000;

    const uvKey = `${unit.toLowerCase()}:${normalized}`;
    if (seenUnitVal.has(uvKey) && extracted.some((e) => e.value === normalized && (e.label.toLowerCase().includes(key) || key.includes(e.label.toLowerCase())))) {
      continue;
    }

    seenLabels.add(key);
    seenUnitVal.add(uvKey);

    extracted.push({
      label: clampChars(rawLabel, 18),
      value: normalized,
      display: `${num}${unit ? (unit.length > 2 ? ` ${unit}` : unit) : ''}`,
      unit,
    });
    if (extracted.length >= 5) break;
  }

  // Group by compatible unit family so incomparable units (e.g. % vs months) are never plotted on one axis.
  const unitGroup = (u: string): string => {
    const low = u.toLowerCase();
    if (low === '%') return 'pct';
    if (u === 'K' || u === 'M' || u === 'B') return 'scale';
    if (low === 'ms' || low === 's') return 'time-ms';
    if (low.startsWith('month') || low.startsWith('yr') || low.startsWith('year')) return 'duration';
    return low || 'count';
  };
  const groupCounts = new Map<string, typeof extracted>();
  for (const item of extracted) {
    const g = unitGroup(item.unit);
    const list = groupCounts.get(g) ?? [];
    list.push(item);
    groupCounts.set(g, list);
  }
  const bestGroup = [...groupCounts.values()].sort((a, b) => b.length - a.length)[0] ?? [];

  if (bestGroup.length < 2) {
    // Also detect explicit progression scales like "4K, 128K, 1M" only when stats are grounded in this slide
    const hasSlideStats = /\d+(?:\.\d+)?\s*(?:%|(?:K|M|B)\b)/.test(chartSourceCorpus);
    const seqCorpus = hasSlideStats ? `${args.intent} ; ${chartSourceCorpus}` : '';
    const seqMatches = seqCorpus ? [...seqCorpus.matchAll(/(\d+(?:\.\d+)?)\s*(K|M|B|%)\b/g)] : [];
    const uniqueSeq: Array<{ label: string; value: number; display: string; unit: string }> = [];
    const seenDisplays = new Set<string>();
    for (const sm of seqMatches) {
      const val = Number(sm[1]);
      const u = sm[2];
      const display = `${val}${u}`;
      if (seenDisplays.has(display)) continue;
      seenDisplays.add(display);
      const scaled = u === 'M' ? val * 1000 : u === 'B' ? val * 1_000_000 : val;
      uniqueSeq.push({
        label: `Tier 0${uniqueSeq.length + 1}`,
        value: scaled,
        display,
        unit: u,
      });
      if (uniqueSeq.length >= 5) break;
    }
    if (uniqueSeq.length >= 2) {
      return {
        chartKind: 'lollipop',
        seriesName: clampChars(args.title, 34),
        unit: '',
        labels: uniqueSeq.map((i) => i.label),
        values: uniqueSeq.map((i) => i.value),
        displayValues: uniqueSeq.map((i) => i.display),
        headlineMetric: uniqueSeq[uniqueSeq.length - 1].display,
      };
    }
    return undefined;
  }

  return {
    chartKind: bestGroup.every((e) => e.unit === '%') && bestGroup.length <= 4 ? 'bar' : 'lollipop',
    seriesName: clampChars(args.title, 34),
    unit: bestGroup[0]?.unit ?? '',
    labels: bestGroup.map((e) => e.label),
    values: bestGroup.map((e) => e.value),
    displayValues: bestGroup.map((e) => e.display),
    headlineMetric: bestGroup[0]?.display,
  };
}

function extractTimelineEvents(args: TransformSlideContentArgs): VisualTimelineEvent[] {
  const pts = args.contentPoints && args.contentPoints.length > 0
    ? args.contentPoints
    : [args.subtitle || args.title];

  const dateSource = `${args.intent} ${args.title} ${pts.join(' ')}`;
  const datePattern = /\b(\d{3,4}\s*(?:BCE|CE|BC|AD)|(?:1[0-9]|20)\d{2}|Q[1-4](?:\s*\d{4})?)\b/gi;
  const allDates: string[] = [];
  const seenDates = new Set<string>();
  for (const dm of dateSource.matchAll(datePattern)) {
    const val = dm[1].trim();
    const key = val.toLowerCase();
    if (!seenDates.has(key)) {
      seenDates.add(key);
      allDates.push(val);
    }
  }
  const hasExplicitDatesInInput = allDates.length > 0;

  const ordinalEras = ['Phase I', 'Phase II', 'Phase III', 'Phase IV', 'Phase V'];
  return pts.slice(0, 4).map((raw, idx) => {
    const clean = raw.replace(/\s+/g, ' ').trim();
    const dateMatch = hasExplicitDatesInInput
      ? /\b(\d{3,4}\s*(?:BCE|CE|BC|AD)|(?:1[0-9]|20)\d{2}|Q[1-4](?:\s*\d{4})?)\b/i.exec(clean)
      : null;
    const remainder = clean
      .replace(dateMatch?.[0] ?? '', '')
      .replace(/^[:—–.,\s-]+|[.,\s]+$/g, '')
      .trim();
    const era = dateMatch ? dateMatch[1].trim() : allDates[idx] || ordinalEras[idx % ordinalEras.length];
    if (remainder.replace(/[^A-Za-z0-9]/g, '').length < 4) {
      return {
        era,
        title: clampChars(`Milestone 0${idx + 1}`, 28),
        detail: clampChars(`Key structural transition in ${args.subject}`, 76),
      };
    }
    const { label, detail } = splitLabelAndDetail(remainder, idx + 1);
    return {
      era,
      title: clampChars(label, 28),
      detail: clampChars(detail, 76),
    };
  });
}

function extractComparison(args: TransformSlideContentArgs): VisualComparisonModel {
  const hay = `${args.title} ${args.subtitle ?? ''} ${(args.contentPoints ?? []).join(' ')}`;
  const vsMatch = /([A-Za-z0-9 /-]{3,28})\s+(?:vs\.?|versus|over|compared to)\s+([A-Za-z0-9 /-]{3,28})/i.exec(hay);

  const leftTitle = clampChars(vsMatch ? vsMatch[1].trim() : 'Primary Paradigm', 26);
  const rightTitle = clampChars(vsMatch ? vsMatch[2].trim() : 'Contrasting Pole', 26);

  const pts = (args.contentPoints ?? []).slice(0, 4);
  const rows = pts.map((pt, idx) => {
    const splitVs = pt.split(/\s+(?:vs\.?|versus|over|compared to)\s+/i);
    if (splitVs.length >= 2) {
      return {
        dimension: `Dimension 0${idx + 1}`,
        left: clampChars(splitVs[0], 52),
        right: clampChars(splitVs[1], 52),
      };
    }
    const { label, detail } = splitLabelAndDetail(pt, idx + 1);
    return {
      dimension: clampChars(label, 22),
      left: idx % 2 === 0 ? clampChars(detail, 72) : `Conventional ${clampChars(args.subject, 24)} approach`,
      right: idx % 2 === 1 ? clampChars(detail, 72) : `Integrated ${clampChars(args.subject, 24)} model`,
    };
  });

  if (rows.length < 2) {
    rows.push(
      {
        dimension: 'Primary Focus',
        left: clampChars(args.subtitle || `Standard ${args.subject} baseline`, 72),
        right: clampChars(args.visualEvidence || `Refined ${args.subject} framework`, 72),
      },
      {
        dimension: 'Key Impact',
        left: clampChars(args.contentPoints?.[0] || `Focused single-stage scope`, 72),
        right: clampChars(args.contentPoints?.[1] || `Cross-functional outcomes across ${args.subject}`, 72),
      },
    );
  }

  return { leftTitle, rightTitle, rows: rows.slice(0, 4) };
}

function extractSpatialZones(args: TransformSlideContentArgs): VisualSpatialZone[] {
  const pts = (args.contentPoints ?? []).slice(0, 4);
  const anchors = [
    { xPct: 22, yPct: 34 },
    { xPct: 72, yPct: 28 },
    { xPct: 32, yPct: 72 },
    { xPct: 76, yPct: 70 },
  ];
  const fallbackNames = ['Northern Locus', 'Central Hub', 'Eastern Corridor', 'Southern Basin'];
  const items = pts.length >= 2 ? pts : [args.subtitle || args.title, args.visualEvidence || 'Connected Domain Zone'];
  return items.slice(0, 4).map((pt, idx) => {
    const kv = splitLabelAndDetail(pt, idx + 1);
    return {
      region: clampChars(kv.label || fallbackNames[idx], 26),
      role: `Zone 0${idx + 1}`,
      detail: clampChars(kv.detail, 64),
      xPct: anchors[idx % anchors.length].xPct,
      yPct: anchors[idx % anchors.length].yPct,
    };
  });
}

function selectTransformationKind(args: TransformSlideContentArgs, chart?: VisualChartModel): VisualTransformationKind {
  if (args.slideNumber === 1 || args.role === 'cover' || args.layoutFamily === 'hero') {
    return 'hero-thesis';
  }
  if (args.role === 'conclusion' || args.layoutFamily === 'close' || args.slideNumber === args.totalSlides) {
    return 'synthesis-close';
  }
  if (args.imageAssetId) {
    return 'editorial-showcase';
  }
  if (chart) {
    return 'quantitative-chart';
  }

  const hay = `${args.title} ${args.subtitle ?? ''} ${args.visualEvidence ?? ''} ${(args.contentPoints ?? []).join(' ')}`;

  if (args.layoutFamily === 'divider' || args.role === 'section') {
    return 'chapter-divider';
  }
  if (args.layoutFamily === 'quote') {
    return 'typographic-statement';
  }
  if (args.layoutFamily === 'timeline' || /\b(timeline|chronolog|collapse|dynasty|era|century|period|history|evolution)\b/i.test(hay)) {
    return 'chronological-timeline';
  }
  if (args.layoutFamily === 'comparison' || /\b(compare|comparison|versus|\bvs\.?\b|trade-?offs?|contrast|legacy vs)\b/i.test(hay)) {
    return 'comparative-matrix';
  }
  if (/\b(map|geographic|mediterranean|trade network|route|region|circulation|ocean|biome|boreal|global|spatial|corridor)\b/i.test(hay)) {
    return 'spatial-map';
  }
  if (/\b(architecture|stack|layers?|hierarchy|tier|transformer|system design|strata)\b/i.test(hay)) {
    return 'system-architecture';
  }
  if (args.layoutFamily === 'process' || /\b(process|pipeline|workflow|step|loop|mechanism|cycle|flux|payback|gtm)\b/i.test(hay)) {
    return 'process-pipeline';
  }
  if (args.layoutFamily === 'diagram' || /\b(network|agent|graph|topology|interact|ecosystem|feedback|moat|flywheel)\b/i.test(hay)) {
    return 'network-topology';
  }
  if (args.layoutFamily === 'infographic' || args.layoutFamily === 'metric' || args.layoutFamily === 'data') {
    return 'proportional-infographic';
  }
  if (/\b(duality|relativity|electrodynamic|metaphor|concept|principle|theory|tipping point)\b/i.test(hay)) {
    return 'conceptual-metaphor';
  }
  if (args.layoutFamily === 'grid') {
    return 'proportional-infographic';
  }
  return 'system-architecture';
}

/**
 * Transform raw slide text & blueprint specs into a structured SlideVisualModel
 * with disciplined copy density and zero fabricated facts.
 */
export function transformSlideContent(args: TransformSlideContentArgs): SlideVisualModel {
  const headline = clampChars(args.title || `${args.subject} · Slide ${args.slideNumber}`, 72);
  const thesis = clampChars(args.subtitle || `Strategic view on ${args.subject}.`, 175);
  const rawPoints = (args.contentPoints ?? []).filter((p) => p.trim().length > 0);
  const points = rawPoints.length > 0
    ? rawPoints.slice(0, 4)
    : [thesis, clampChars(args.visualEvidence || `Core pillar for ${headline}`, 108)];

  const nodes: VisualNodeItem[] = points.map((pt, idx) => {
    const kv = splitLabelAndDetail(pt, idx + 1);
    const numMatch = /\b(\d+(?:\.\d+)?%|\d+(?:\.\d+)?[xKMB]|100\+)/.exec(pt);
    return {
      id: `n${idx + 1}`,
      label: kv.label,
      detail: kv.detail,
      badge: String(idx + 1).padStart(2, '0'),
      ...(numMatch ? { metric: numMatch[1] } : {}),
    };
  });

  const edges: VisualEdgeItem[] = nodes.slice(0, -1).map((node, idx) => ({
    from: node.id,
    to: nodes[idx + 1].id,
  }));

  const chart = extractGroundedChart(args);
  const kind = selectTransformationKind(args, chart);
  const metaphorKind = inferMetaphorKind(
    args.domain,
    `${args.intent} ${args.title} ${args.subtitle ?? ''} ${points.join(' ')}`,
  );

  const eyebrowLabelMap: Record<VisualTransformationKind, string> = {
    'hero-thesis': 'Presentation Brief',
    'process-pipeline': 'Process & Mechanism',
    'chronological-timeline': 'Chronological Arc',
    'comparative-matrix': 'Comparative Structure',
    'quantitative-chart': 'Measured Telemetry',
    'proportional-infographic': 'Structural Breakdown',
    'system-architecture': 'Layered Architecture',
    'network-topology': 'System Topology',
    'spatial-map': 'Spatial Geography',
    'conceptual-metaphor': 'Conceptual Model',
    'typographic-statement': 'Core Thesis',
    'editorial-showcase': 'Visual Evidence',
    'chapter-divider': `Section ${String(args.slideNumber).padStart(2, '0')}`,
    'synthesis-close': 'Strategic Synthesis',
  };

  const wordSample = `${headline} ${thesis} ${nodes.map((n) => `${n.label} ${n.detail}`).join(' ')}`;
  const wordCount = wordSample.split(/\s+/).filter(Boolean).length;

  return {
    kind,
    eyebrow: `${eyebrowLabelMap[kind]} · ${String(args.slideNumber).padStart(2, '0')}/${String(args.totalSlides).padStart(2, '0')}`,
    headline,
    thesis,
    nodes,
    edges,
    ...(kind === 'comparative-matrix' ? { comparison: extractComparison(args) } : {}),
    ...(kind === 'chronological-timeline' ? { timeline: extractTimelineEvents(args) } : {}),
    ...(chart ? { chart } : {}),
    ...(kind === 'spatial-map' ? { spatialZones: extractSpatialZones(args) } : {}),
    metaphorKind,
    ...(args.visualEvidence ? { callout: clampChars(args.visualEvidence, 110) } : {}),
    ...(args.sourceCitations && args.sourceCitations.length > 0
      ? { sourceCitation: clampChars(args.sourceCitations.join(' · '), 80) }
      : {}),
    wordCount,
  };
}
