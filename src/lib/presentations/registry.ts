// ─── R1 Presentation Studio: component + capability registry (M1) ────────────
// Closed registry: renderers, inspector, validator, and (in M3) the AI agent
// all consume this. AI prompts are *generated* from it — see
// buildCapabilityPrompt() — so the registry can evolve without prompt rewrites.

import type { ComponentKind, PresentationElement } from './schema';
import { newId, textFromString } from './schema';

export type Capability =
  | 'move'
  | 'resize'
  | 'rotate'
  | 'typography'
  | 'alignment'
  | 'color'
  | 'fill'
  | 'stroke'
  | 'layer'
  | 'crop'
  | 'chart-data'
  | 'table-data'
  | 'timeline-data'
  | 'diagram-data'
  | 'custom-code'
  | 'groupable';

export interface ComponentDef {
  kind: ComponentKind;
  label: string;
  category: 'text' | 'shape' | 'media' | 'data' | 'chrome' | 'diagram' | 'code';
  capabilities: Capability[];
  constraints: {
    minWidth?: number;
    minHeight?: number;
    maxWidth?: number;
    maxHeight?: number;
    aspectRatio?: number;
    fixedAspect?: boolean;
  };
  editableProperties: string[];
  compositionHints: string[];
  defaultSize: { w: number; h: number };
  defaultProps: () => Partial<PresentationElement>;
}

/**
 * M3 machine-readable agent metadata. Resolved by getters below so the
 * 37-literal registry stays the single source of truth: category defaults
 * with per-kind overrides. The agent prompt is generated from these —
 * never hand-duplicated.
 */
export type AllowedContext = 'slide' | 'group' | 'any';

const CONTENT_REQUIREMENTS_BY_CATEGORY: Record<ComponentDef['category'], string[]> = {
  text: ['editable text', 'typography', 'alignment', 'color', 'rich text runs'],
  shape: ['fill', 'stroke', 'geometry'],
  media: ['subject', 'crop', 'focal point', 'fit/fill'],
  data: ['structured data', 'labels', 'series'],
  chrome: ['short text', 'placement'],
  diagram: ['nodes', 'connectors', 'layout strategy'],
  code: ['semantic HTML', 'block-scoped CSS', 'optional JS for interaction'],
};

const CONTENT_REQUIREMENTS_OVERRIDE: Partial<Record<ComponentKind, string[]>> = {
  'image-slot': ['subject (required)', 'aspect hint', 'crop', 'focal point', 'fit/fill', 'never a URL'],
  image: ['source URL or pasted data (user-provided only)', 'crop', 'focal point', 'fit/fill'],
  'bar-chart': ['structured data', 'chart type: bar', 'labels', 'series values'],
  'line-chart': ['structured data', 'chart type: line', 'labels', 'series values'],
  'pie-chart': ['structured data', 'chart type: pie', 'labels', 'series values'],
  'donut-chart': ['structured data', 'chart type: donut', 'labels', 'series values'],
  'area-chart': ['structured data', 'chart type: area', 'labels', 'series values'],
  table: ['headers', 'rows of cells'],
  timeline: ['events', 'dates', 'orientation (auto from aspect)'],
  flowchart: ['nodes', 'edges referencing node ids', 'layered layout strategy'],
  'stat-card': ['headline value', 'supporting label'],
  metric: ['single value'],
  html: [
    'semantic HTML (text may be authored directly — the only kind where that is allowed)',
    'CSS is scoped to the block automatically: author plain selectors, never the app or :root',
    'JS runs in a sandboxed runtime (Present, export, "Run interactions") — never in the editor page',
    'no network calls, no external fonts/images/scripts: inline data and CSS/SVG visuals only',
  ],
};

export function getContentRequirements(kind: ComponentKind): string[] {
  return CONTENT_REQUIREMENTS_OVERRIDE[kind] ?? CONTENT_REQUIREMENTS_BY_CATEGORY[getComponentDef(kind).category];
}

export function getAllowedContexts(kind: ComponentKind): AllowedContext[] {
  // Diagram primitives compose inside flowchart/groups; chrome belongs on slides.
  if (kind === 'diagram-node' || kind === 'diagram-connector') return ['group', 'any'];
  return ['slide', 'any'];
}

/** Ink colour every new text run falls back to — slides are always light. */
export const DEFAULT_TEXT_COLOR = '#111111';

function textDefaults(
  content: string,
  fontSize: number,
  weight: 'normal' | 'bold',
  color = DEFAULT_TEXT_COLOR,
): Partial<PresentationElement> {
  const text = textFromString(content);
  text.paragraphs[0].runs[0].fontSize = fontSize;
  text.paragraphs[0].runs[0].weight = weight;
  text.paragraphs[0].runs[0].color = color;
  return { text };
}

const TEXT_CAPS: Capability[] = ['move', 'resize', 'rotate', 'typography', 'alignment', 'color', 'layer', 'groupable'];
const SHAPE_CAPS: Capability[] = ['move', 'resize', 'rotate', 'fill', 'stroke', 'color', 'layer', 'groupable'];

const REGISTRY: Record<ComponentKind, ComponentDef> = {
  heading: {
    kind: 'heading', label: 'Heading', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 80, minHeight: 32 },
    editableProperties: ['text', 'typography', 'alignment', 'color', 'lineHeight', 'letterSpacing'],
    compositionHints: ['suitable for hero slides', 'suitable for section titles'],
    defaultSize: { w: 640, h: 96 },
    defaultProps: () => textDefaults('Heading', 64, 'bold'),
  },
  subheading: {
    kind: 'subheading', label: 'Subheading', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 80, minHeight: 28 },
    editableProperties: ['text', 'typography', 'alignment', 'color'],
    compositionHints: ['suitable for hero slides', 'suitable for subtitles'],
    defaultSize: { w: 560, h: 56 },
    defaultProps: () => textDefaults('Subheading', 32, 'normal', '#374151'),
  },
  paragraph: {
    kind: 'paragraph', label: 'Paragraph', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 40 },
    editableProperties: ['text', 'typography', 'alignment', 'color', 'lineHeight'],
    compositionHints: ['suitable for body copy', 'suitable for two-column layouts'],
    defaultSize: { w: 560, h: 120 },
    defaultProps: () => textDefaults('Body text', 20, 'normal', '#1f2937'),
  },
  caption: {
    kind: 'caption', label: 'Caption', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 60, minHeight: 20 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for image captions', 'suitable for metadata'],
    defaultSize: { w: 320, h: 32 },
    defaultProps: () => textDefaults('Caption', 14, 'normal', '#6b7280'),
  },
  quote: {
    kind: 'quote', label: 'Quote', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 160, minHeight: 60 },
    editableProperties: ['text', 'typography', 'alignment', 'color'],
    compositionHints: ['suitable for quote layouts'],
    defaultSize: { w: 640, h: 140 },
    defaultProps: () => textDefaults('“Quote.”', 32, 'bold', '#111827'),
  },
  label: {
    kind: 'label', label: 'Label', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 40, minHeight: 20 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for eyebrows', 'suitable for kickers'],
    defaultSize: { w: 200, h: 28 },
    defaultProps: () => textDefaults('LABEL', 14, 'bold', '#1d4ed8'),
  },
  list: {
    kind: 'list', label: 'List', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 60 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for takeaways', 'suitable for agendas'],
    defaultSize: { w: 520, h: 160 },
    defaultProps: () => textDefaults('• First\n• Second\n• Third', 20, 'normal', '#1f2937'),
  },
  'numbered-list': {
    kind: 'numbered-list', label: 'Numbered list', category: 'text',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 60 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for steps', 'suitable for processes'],
    defaultSize: { w: 520, h: 160 },
    defaultProps: () => textDefaults('1. First\n2. Second\n3. Third', 20, 'normal', '#1f2937'),
  },
  rect: {
    kind: 'rect', label: 'Rectangle', category: 'shape',
    capabilities: SHAPE_CAPS, constraints: { minWidth: 8, minHeight: 8 },
    editableProperties: ['fill', 'stroke', 'strokeWidth', 'opacity', 'shadow'],
    compositionHints: ['suitable for backgrounds', 'suitable for cards'],
    defaultSize: { w: 240, h: 160 },
    defaultProps: () => ({ appearance: { fill: '#3b82f6', strokeWidth: 0, radius: 0, opacity: 1 } }),
  },
  'rounded-rect': {
    kind: 'rounded-rect', label: 'Rounded rectangle', category: 'shape',
    capabilities: SHAPE_CAPS, constraints: { minWidth: 8, minHeight: 8 },
    editableProperties: ['fill', 'stroke', 'strokeWidth', 'radius', 'opacity', 'shadow'],
    compositionHints: ['suitable for cards', 'suitable for callouts'],
    defaultSize: { w: 240, h: 160 },
    defaultProps: () => ({ appearance: { fill: '#3b82f6', strokeWidth: 0, radius: 16, opacity: 1 } }),
  },
  circle: {
    kind: 'circle', label: 'Circle', category: 'shape',
    capabilities: SHAPE_CAPS, constraints: { minWidth: 8, minHeight: 8, fixedAspect: true, aspectRatio: 1 },
    editableProperties: ['fill', 'stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for badges', 'suitable for diagram nodes'],
    defaultSize: { w: 160, h: 160 },
    // No pixel radius: circles render as a true 50% round, and the schema
    // caps radius at 400 (a 999 default failed validation, so inserts were
    // silently rejected by the store).
    defaultProps: () => ({ appearance: { fill: '#3b82f6', strokeWidth: 0, opacity: 1 } }),
  },
  ellipse: {
    kind: 'ellipse', label: 'Ellipse', category: 'shape',
    capabilities: SHAPE_CAPS, constraints: { minWidth: 8, minHeight: 8 },
    editableProperties: ['fill', 'stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for diagram nodes'],
    defaultSize: { w: 220, h: 140 },
    // No pixel radius: ellipses render as a true 50% round (see circle).
    defaultProps: () => ({ appearance: { fill: '#3b82f6', strokeWidth: 0, opacity: 1 } }),
  },
  line: {
    kind: 'line', label: 'Line', category: 'shape',
    capabilities: ['move', 'resize', 'rotate', 'stroke', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 8, minHeight: 2 },
    editableProperties: ['stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for dividers', 'suitable for connectors'],
    defaultSize: { w: 240, h: 4 },
    defaultProps: () => ({ appearance: { stroke: '#3b82f6', strokeWidth: 2, opacity: 1 } }),
  },
  arrow: {
    kind: 'arrow', label: 'Arrow', category: 'shape',
    capabilities: ['move', 'resize', 'rotate', 'stroke', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 16, minHeight: 8 },
    editableProperties: ['stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for flowcharts', 'suitable for diagrams'],
    defaultSize: { w: 200, h: 24 },
    defaultProps: () => ({ appearance: { stroke: '#3b82f6', strokeWidth: 3, opacity: 1 } }),
  },
  polygon: {
    kind: 'polygon', label: 'Polygon', category: 'shape',
    capabilities: SHAPE_CAPS, constraints: { minWidth: 16, minHeight: 16 },
    editableProperties: ['fill', 'stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for diagrams'],
    defaultSize: { w: 180, h: 160 },
    defaultProps: () => ({ appearance: { fill: '#3b82f6', stroke: '#1e40af', strokeWidth: 2, opacity: 1, sides: 6 } }),
  },
  divider: {
    kind: 'divider', label: 'Divider', category: 'shape',
    capabilities: ['move', 'resize', 'stroke', 'color', 'layer'],
    constraints: { minWidth: 24, minHeight: 2 },
    editableProperties: ['stroke', 'strokeWidth', 'opacity'],
    compositionHints: ['suitable for section breaks'],
    defaultSize: { w: 320, h: 4 },
    defaultProps: () => ({ appearance: { stroke: '#3b82f6', strokeWidth: 2, opacity: 1 } }),
  },
  image: {
    kind: 'image', label: 'Image', category: 'media',
    capabilities: ['move', 'resize', 'rotate', 'crop', 'layer', 'groupable'],
    constraints: { minWidth: 16, minHeight: 16 },
    editableProperties: ['imageUrl', 'fit', 'crop', 'opacity', 'radius'],
    compositionHints: ['suitable for hero slides', 'suitable for image-focus layouts'],
    defaultSize: { w: 480, h: 320 },
    defaultProps: () => ({}),
  },
  'image-slot': {
    kind: 'image-slot', label: 'Image slot', category: 'media',
    capabilities: ['move', 'resize', 'rotate', 'crop', 'layer', 'groupable'],
    constraints: { minWidth: 16, minHeight: 16 },
    editableProperties: ['subject', 'aspect', 'fit'],
    compositionHints: ['placeholder for user-provided imagery'],
    defaultSize: { w: 480, h: 270 },
    defaultProps: () => ({
      imageSlot: { subject: 'Image needed', aspect: '16:9', status: 'missing', fit: 'fill', focalX: 0.5, focalY: 0.5 },
    }),
  },
  'media-frame': {
    kind: 'media-frame', label: 'Media frame', category: 'media',
    capabilities: ['move', 'resize', 'rotate', 'fill', 'stroke', 'layer', 'groupable'],
    constraints: { minWidth: 16, minHeight: 16 },
    editableProperties: ['fill', 'stroke', 'radius', 'opacity'],
    compositionHints: ['suitable for framing images'],
    defaultSize: { w: 480, h: 320 },
    defaultProps: () => ({ appearance: { fill: '#dbeafe', stroke: '#3b82f6', strokeWidth: 2, radius: 12, opacity: 1 } }),
  },
  table: {
    kind: 'table', label: 'Table', category: 'data',
    capabilities: ['move', 'resize', 'table-data', 'layer', 'groupable'],
    constraints: { minWidth: 160, minHeight: 80 },
    editableProperties: ['tableData', 'typography'],
    compositionHints: ['suitable for data slides', 'suitable for comparisons'],
    defaultSize: { w: 560, h: 240 },
    defaultProps: () => ({
      tableData: { headers: ['A', 'B'], rows: [['1', '2']], style: {}, cells: {} },
    }),
  },
  'bar-chart': {
    kind: 'bar-chart', label: 'Bar chart', category: 'data',
    capabilities: ['move', 'resize', 'chart-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 200, minHeight: 140 },
    editableProperties: ['chartData'],
    compositionHints: ['suitable for data slides'],
    defaultSize: { w: 560, h: 320 },
    defaultProps: () => ({ chartData: { labels: ['A', 'B', 'C'], series: [{ name: 'Series', values: [4, 7, 5] }] } }),
  },
  'line-chart': {
    kind: 'line-chart', label: 'Line chart', category: 'data',
    capabilities: ['move', 'resize', 'chart-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 200, minHeight: 140 },
    editableProperties: ['chartData'],
    compositionHints: ['suitable for trends'],
    defaultSize: { w: 560, h: 320 },
    defaultProps: () => ({ chartData: { labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Series', values: [3, 6, 8] }] } }),
  },
  'pie-chart': {
    kind: 'pie-chart', label: 'Pie chart', category: 'data',
    capabilities: ['move', 'resize', 'chart-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 200, minHeight: 200 },
    editableProperties: ['chartData'],
    compositionHints: ['suitable for shares'],
    defaultSize: { w: 360, h: 360 },
    defaultProps: () => ({ chartData: { labels: ['A', 'B', 'C'], series: [{ name: 'Share', values: [40, 35, 25] }] } }),
  },
  'donut-chart': {
    kind: 'donut-chart', label: 'Donut chart', category: 'data',
    capabilities: ['move', 'resize', 'chart-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 200, minHeight: 200 },
    editableProperties: ['chartData'],
    compositionHints: ['suitable for shares'],
    defaultSize: { w: 360, h: 360 },
    defaultProps: () => ({ chartData: { labels: ['A', 'B'], series: [{ name: 'Share', values: [60, 40] }] } }),
  },
  'area-chart': {
    kind: 'area-chart', label: 'Area chart', category: 'data',
    capabilities: ['move', 'resize', 'chart-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 200, minHeight: 140 },
    editableProperties: ['chartData'],
    compositionHints: ['suitable for trends'],
    defaultSize: { w: 560, h: 320 },
    defaultProps: () => ({ chartData: { labels: ['Q1', 'Q2', 'Q3'], series: [{ name: 'Series', values: [2, 5, 9] }] } }),
  },
  'stat-card': {
    kind: 'stat-card', label: 'Statistics card', category: 'data',
    capabilities: ['move', 'resize', 'typography', 'fill', 'layer', 'groupable'],
    constraints: { minWidth: 120, minHeight: 80 },
    editableProperties: ['text', 'fill', 'typography'],
    compositionHints: ['suitable for KPI slides'],
    defaultSize: { w: 280, h: 160 },
    defaultProps: () => ({
      ...textDefaults('42%\nGrowth', 40, 'bold'),
      appearance: { fill: '#eff6ff', strokeWidth: 0, radius: 16, opacity: 1 },
    }),
  },
  metric: {
    kind: 'metric', label: 'Metric', category: 'data',
    capabilities: ['move', 'resize', 'typography', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 80, minHeight: 48 },
    editableProperties: ['text'],
    compositionHints: ['suitable for KPI slides'],
    defaultSize: { w: 200, h: 96 },
    defaultProps: () => textDefaults('1,024', 48, 'bold'),
  },
  timeline: {
    kind: 'timeline', label: 'Timeline', category: 'data',
    capabilities: ['move', 'resize', 'timeline-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 240, minHeight: 120 },
    editableProperties: ['timelineData'],
    compositionHints: ['suitable for history slides', 'suitable for roadmaps'],
    defaultSize: { w: 800, h: 240 },
    defaultProps: () => ({
      timelineData: {
        title: 'Timeline',
        events: [
          { id: 'e1', label: 'First event', date: '', description: '' },
          { id: 'e2', label: 'Second event', date: '', description: '' },
        ],
      },
    }),
  },
  'slide-title': {
    kind: 'slide-title', label: 'Slide title', category: 'chrome',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 40 },
    editableProperties: ['text', 'typography', 'alignment', 'color'],
    compositionHints: ['suitable for slide headers'],
    defaultSize: { w: 800, h: 80 },
    defaultProps: () => textDefaults('Slide title', 48, 'bold'),
  },
  header: {
    kind: 'header', label: 'Header', category: 'chrome',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 24 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for running headers'],
    defaultSize: { w: 800, h: 32 },
    defaultProps: () => textDefaults('Header', 16, 'normal', '#6b7280'),
  },
  footer: {
    kind: 'footer', label: 'Footer', category: 'chrome',
    capabilities: TEXT_CAPS, constraints: { minWidth: 120, minHeight: 24 },
    editableProperties: ['text', 'typography', 'color'],
    compositionHints: ['suitable for footers'],
    defaultSize: { w: 800, h: 32 },
    defaultProps: () => textDefaults('Footer', 14, 'normal', '#6b7280'),
  },
  'page-number': {
    kind: 'page-number', label: 'Page number', category: 'chrome',
    capabilities: ['move', 'typography', 'color', 'layer'],
    constraints: { minWidth: 24, minHeight: 20 },
    editableProperties: ['text', 'color'],
    compositionHints: ['suitable for footers'],
    defaultSize: { w: 48, h: 24 },
    defaultProps: () => textDefaults('1', 14, 'normal', '#6b7280'),
  },
  citation: {
    kind: 'citation', label: 'Citation', category: 'chrome',
    capabilities: TEXT_CAPS, constraints: { minWidth: 80, minHeight: 20 },
    editableProperties: ['text', 'color'],
    compositionHints: ['suitable for sources'],
    defaultSize: { w: 400, h: 28 },
    defaultProps: () => textDefaults('Source: —', 12, 'normal', '#6b7280'),
  },
  callout: {
    kind: 'callout', label: 'Callout', category: 'chrome',
    capabilities: [...TEXT_CAPS, 'fill', 'stroke'],
    constraints: { minWidth: 120, minHeight: 48 },
    editableProperties: ['text', 'fill', 'stroke', 'radius', 'typography'],
    compositionHints: ['suitable for emphasis'],
    defaultSize: { w: 360, h: 120 },
    defaultProps: () => ({
      ...textDefaults('Callout', 18, 'bold'),
      appearance: { fill: '#fef9c3', stroke: '#ca8a04', strokeWidth: 1, radius: 12, opacity: 1 },
    }),
  },
  'diagram-node': {
    kind: 'diagram-node', label: 'Diagram node', category: 'diagram',
    capabilities: ['move', 'resize', 'rotate', 'typography', 'fill', 'stroke', 'layer', 'groupable'],
    constraints: { minWidth: 60, minHeight: 32 },
    editableProperties: ['text', 'fill', 'stroke', 'radius'],
    compositionHints: ['suitable for flowcharts', 'suitable for diagrams'],
    defaultSize: { w: 200, h: 80 },
    defaultProps: () => ({
      ...textDefaults('Node', 18, 'bold'),
      appearance: { fill: '#ffffff', stroke: '#1d4ed8', strokeWidth: 2, radius: 12, opacity: 1 },
    }),
  },
  'diagram-connector': {
    kind: 'diagram-connector', label: 'Diagram connector', category: 'diagram',
    capabilities: ['move', 'resize', 'rotate', 'stroke', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 16, minHeight: 8 },
    editableProperties: ['stroke', 'strokeWidth'],
    compositionHints: ['suitable for flowcharts'],
    defaultSize: { w: 160, h: 16 },
    defaultProps: () => ({ appearance: { stroke: '#1d4ed8', strokeWidth: 2, opacity: 1 } }),
  },
  flowchart: {
    kind: 'flowchart', label: 'Flowchart', category: 'diagram',
    capabilities: ['move', 'resize', 'diagram-data', 'color', 'layer', 'groupable'],
    constraints: { minWidth: 240, minHeight: 160 },
    editableProperties: ['diagramData'],
    compositionHints: ['suitable for processes'],
    defaultSize: { w: 640, h: 360 },
    defaultProps: () => ({
      diagramData: {
        title: 'Process',
        nodes: [
          { id: 'n1', label: 'Start' },
          { id: 'n2', label: 'End' },
        ],
        edges: [{ id: 'e1', from: 'n1', to: 'n2', label: '' }],
      },
    }),
  },
  html: {
    kind: 'html', label: 'Custom HTML/CSS/JS', category: 'code',
    capabilities: ['move', 'resize', 'layer', 'custom-code', 'groupable'],
    constraints: { minWidth: 80, minHeight: 60 },
    editableProperties: ['code'],
    compositionHints: [
      'the extension mechanism: any visual, layout, animation, diagram, chart, simulation or UI the registry does not cover',
      'one block per visual region; size it to the region it owns',
      'scripts are inert until the deck is run (Present, export, or Run interactions)',
    ],
    defaultSize: { w: 1088, h: 460 },
    defaultProps: () => ({ code: { html: '<div class="r1cc-empty"></div>', css: '', js: '' } }),
  },
};

export function getComponentDef(kind: ComponentKind): ComponentDef {
  return REGISTRY[kind];
}

export function listComponentDefs(): ComponentDef[] {
  return Object.values(REGISTRY);
}

export function listKindsByCategory(category: ComponentDef['category']): ComponentKind[] {
  return Object.values(REGISTRY)
    .filter((d) => d.category === category)
    .map((d) => d.kind);
}

/** Instantiate a new element of a known kind at a position. */
export function createElement(
  kind: ComponentKind,
  overrides: Partial<PresentationElement> = {},
): PresentationElement {
  const def = getComponentDef(kind);
  // Strip undefined so explicit `w: undefined` never clobbers defaults.
  const clean: Partial<PresentationElement> = {};
  for (const [k, v] of Object.entries(overrides)) {
    if (v !== undefined) (clean as Record<string, unknown>)[k] = v;
  }
  const o = clean;
  const base: PresentationElement = {
    x: o.x ?? 96,
    y: o.y ?? 96,
    w: o.w ?? def.defaultSize.w,
    h: o.h ?? def.defaultSize.h,
    rotation: 0,
    layerIndex: o.layerIndex ?? 0,
    locked: false,
    hidden: false,
    constraints: {
      anchor: 'top-left',
      ...(def.constraints.minWidth ? { minWidth: def.constraints.minWidth } : {}),
      ...(def.constraints.minHeight ? { minHeight: def.constraints.minHeight } : {}),
      ...(def.constraints.maxWidth ? { maxWidth: def.constraints.maxWidth } : {}),
      ...(def.constraints.maxHeight ? { maxHeight: def.constraints.maxHeight } : {}),
      ...(def.constraints.aspectRatio ? { aspectRatio: def.constraints.aspectRatio } : {}),
    },
    appearance: { strokeWidth: 0, radius: 0, opacity: 1, ...(def.defaultProps().appearance ?? {}) },
    metadata: {},
    ...def.defaultProps(),
    ...o,
    id: (o.id as string) ?? newId('el'),
    kind,
  };
  return base;
}

// ─── AI capability prompt builder (Amendment 7) ──────────────────────────────
// Generates the compact registry summary injected into the agent system prompt
// in M3. Kept terse: one line per kind.

export function buildCapabilityPrompt(): string {
  const lines = listComponentDefs().map((d) => {
    const caps = d.capabilities.join(',');
    const hints = d.compositionHints.join('; ');
    const reqs = getContentRequirements(d.kind).join('; ');
    const ctx = getAllowedContexts(d.kind).join('/');
    return `- ${d.kind} [${d.category}]: caps=${caps} | needs: ${reqs} | ctx: ${ctx} | ${hints}`;
  });
  return `R1 component registry (one real component per listed kind — never invent a kind name; use kind "html" to build anything this list does not cover):
${lines.join('\n')}`;
}

// ─── AI preview threshold (confirmed) ────────────────────────────────────────

export interface AiOperationSummary {
  elementsAffected: number;
  elementsDeleted: number;
  slidesDeleted: number;
  themeChanged: boolean;
  layoutRestructured: boolean;
  explicitDestructive: boolean;
  /** M10: authored code is always reviewed before it lands, never auto-applied. */
  customCodeChanged?: boolean;
  /** Phase 2: a slide scene rewrite is always reviewed before it lands. */
  slideSourceChanged?: boolean;
}

/** Preview required when destructive or broad. Small ops execute immediately. */
export function requiresAiPreview(summary: AiOperationSummary): boolean {
  return (
    summary.elementsAffected > 3 ||
    summary.elementsDeleted > 0 ||
    summary.slidesDeleted > 0 ||
    summary.themeChanged ||
    summary.layoutRestructured ||
    summary.explicitDestructive ||
    summary.customCodeChanged === true ||
    summary.slideSourceChanged === true
  );
}
