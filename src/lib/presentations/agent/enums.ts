// ─── R1 Presentation Agent: canonical operation enums (M10) ──────────────────
// One place where every closed enum the agent may emit is defined, aliased and
// normalized. Models reliably reach for the *other* word in a pair — "vertical"
// for a stack that wants "column", "row" for a distribute that wants
// "horizontal" — and previously a single wrong word failed the whole
// transaction with "Invalid enum value", losing every otherwise valid operation
// in the batch.
//
// The rule here: the canonical internal value never changes (row|column,
// horizontal|vertical, center-h|center-v, …). Aliases are accepted at the
// boundary and folded to the canonical value, so every downstream layer —
// translation, command payload, document state, prompt — only ever sees the
// canonical word. A word that is genuinely ambiguous is still rejected, with
// an error that names the valid options instead of failing vaguely.

import { z } from 'zod';

/** Fold a model word onto a canonical enum value. Returns null if unknown. */
export function normalizeEnum<T extends string>(
  raw: unknown,
  canonical: readonly T[],
  aliases: Record<string, T> = {},
): T | null {
  if (typeof raw !== 'string') return null;
  const key = raw.trim().toLowerCase().replace(/[\s_]+/g, '-');
  if ((canonical as readonly string[]).includes(key)) return key as T;
  return aliases[key] ?? null;
}

/** Zod enum that folds aliases and reports the canonical set on failure. */
function enumWithAliases<T extends string>(
  canonical: readonly T[],
  aliases: Record<string, T>,
  label: string,
): z.ZodType<T, z.ZodTypeDef, unknown> {
  return z.preprocess(
    (raw) => {
      const folded = normalizeEnum(raw, canonical, aliases);
      // On an unknown value, hand the ORIGINAL string to zod rather than null:
      // the correction prompt must name the word the model actually wrote
      // ("received 'sideways'"), not a lossy "received null".
      return folded ?? raw;
    },
    z.enum(canonical as unknown as [T, ...T[]]),
  ).describe(`${label}: ${canonical.join(' | ')}`);
}

// ─── stack / distribute axis ─────────────────────────────────────────────────
// stack.direction is canonically row|column, distribute.orientation is
// canonically horizontal|vertical — the pair is deliberately spelled
// differently, which is exactly why both accept each other's words.

export const STACK_DIRECTIONS = ['row', 'column'] as const;
const STACK_ALIASES: Record<string, 'row' | 'column'> = {
  horizontal: 'row',
  vertical: 'column',
  h: 'row',
  v: 'column',
  inline: 'row',
  stacked: 'column',
};
export const StackDirectionSchema = enumWithAliases(STACK_DIRECTIONS, STACK_ALIASES, 'stack direction');

export const DISTRIBUTE_ORIENTATIONS = ['horizontal', 'vertical'] as const;
const DISTRIBUTE_ALIASES: Record<string, 'horizontal' | 'vertical'> = {
  row: 'horizontal',
  column: 'vertical',
  h: 'horizontal',
  v: 'vertical',
  inline: 'horizontal',
  x: 'horizontal',
  y: 'vertical',
};
export const DistributeOrientationSchema = enumWithAliases(
  DISTRIBUTE_ORIENTATIONS,
  DISTRIBUTE_ALIASES,
  'distribute orientation',
);

// ─── align ───────────────────────────────────────────────────────────────────
// "middle" and "centre" are the words models reach for; a bare "center" is
// ambiguous between the two axes, so it folds to the horizontal form, which is
// what a model asking to "center" a row of elements almost always means. The
// prompt states the canonical spellings so the model stops guessing.

export const ALIGN_OPS = ['left', 'center-h', 'right', 'top', 'center-v', 'bottom'] as const;
const ALIGN_ALIASES: Record<string, (typeof ALIGN_OPS)[number]> = {
  middle: 'center-h',
  'middle-h': 'center-h',
  'middle-v': 'center-v',
  'middle-center': 'center-h',
  centre: 'center-h',
  'centre-h': 'center-h',
  'centre-v': 'center-v',
  center: 'center-h',
  'h-center': 'center-h',
  'v-center': 'center-v',
  start: 'left',
  end: 'right',
  middlecentre: 'center-h',
};
export const AlignOpSchema = enumWithAliases(ALIGN_OPS, ALIGN_ALIASES, 'align operation');

// ─── layer ───────────────────────────────────────────────────────────────────

export const LAYER_OPS = ['forward', 'front', 'backward', 'back'] as const;
const LAYER_ALIASES: Record<string, (typeof LAYER_OPS)[number]> = {
  up: 'forward',
  'bring-to-front': 'front',
  'send-to-back': 'back',
  down: 'backward',
  'move-forward': 'forward',
  'move-backward': 'backward',
  top: 'front',
  bottom: 'back',
};
export const LayerOpSchema = enumWithAliases(LAYER_OPS, LAYER_ALIASES, 'layer operation');

// ─── transitions & motion ────────────────────────────────────────────────────

export const SLIDE_TRANSITIONS = ['none', 'fade', 'slide', 'reveal', 'morph', 'push', 'split', 'wipe', 'zoom'] as const;
const TRANSITION_ALIASES: Record<string, (typeof SLIDE_TRANSITIONS)[number]> = {
  cut: 'none',
  dissolve: 'fade',
  crossfade: 'fade',
  'cross-fade': 'fade',
  'wipe-left': 'wipe',
  'wipe-right': 'wipe',
  'slide-in': 'slide',
  'slide-left': 'slide',
  'slide-right': 'slide',
  'push-left': 'push',
  'push-right': 'push',
  scale: 'zoom',
  'zoom-in': 'zoom',
  'zoom-out': 'zoom',
};
export const SlideTransitionSchema = enumWithAliases(SLIDE_TRANSITIONS, TRANSITION_ALIASES, 'slide transition');

export const THEME_VARIANTS = [
  'hero',
  'editorial',
  'minimal',
  'two-column',
  'data',
  'quote',
  'divider',
] as const;
const THEME_VARIANT_ALIASES: Record<string, (typeof THEME_VARIANTS)[number]> = {
  dark: 'hero',
  cinematic: 'hero',
  bold: 'hero',
  cover: 'hero',
  academic: 'editorial',
  classic: 'editorial',
  magazine: 'editorial',
  narrative: 'editorial',
  clean: 'minimal',
  simple: 'minimal',
  modern: 'minimal',
  light: 'minimal',
  split: 'two-column',
  'two-col': 'two-column',
  'two_column': 'two-column',
  analytics: 'data',
  dashboard: 'data',
  technical: 'data',
  corporate: 'data',
  scientific: 'data',
  statement: 'quote',
  manifesto: 'quote',
  'pull-quote': 'quote',
  section: 'divider',
  chapter: 'divider',
  break: 'divider',
};
export const ThemeVariantSchema = enumWithAliases(
  THEME_VARIANTS,
  THEME_VARIANT_ALIASES,
  'theme variant',
);

export const EASINGS = ['linear', 'ease', 'ease-in', 'ease-out', 'ease-in-out'] as const;
export const EasingSchema = enumWithAliases(EASINGS, {}, 'easing');

/**
 * Animation step types, validated against the keyframe sets the renderer
 * actually implements (motion.ts). Previously any string was accepted and an
 * unknown one silently animated nothing; now it is either an implemented
 * effect or a precise, actionable error.
 */
export const ENTRANCE_TYPES = ['fade', 'slide-up', 'slide-left', 'zoom', 'wipe'] as const;
const ENTRANCE_ALIASES: Record<string, (typeof ENTRANCE_TYPES)[number]> = {
  'slide-up-in': 'slide-up',
  'slide-in-up': 'slide-up',
  'slide-from-bottom': 'slide-up',
  'slide-in-left': 'slide-left',
  'slide-from-right': 'slide-left',
  grow: 'zoom',
  'zoom-in': 'zoom',
  'reveal': 'wipe',
  appear: 'fade',
};
export const EntranceTypeSchema = enumWithAliases(ENTRANCE_TYPES, ENTRANCE_ALIASES, 'entrance animation');

export const EMPHASIS_TYPES = ['pulse', 'highlight'] as const;
const EMPHASIS_ALIASES: Record<string, (typeof EMPHASIS_TYPES)[number]> = {
  throb: 'pulse',
  flash: 'highlight',
  emphasise: 'highlight',
  emphasize: 'highlight',
};
export const EmphasisTypeSchema = enumWithAliases(EMPHASIS_TYPES, EMPHASIS_ALIASES, 'emphasis animation');

export const EXIT_TYPES = ['fade'] as const;
const EXIT_ALIASES: Record<string, 'fade'> = {
  'fade-out': 'fade',
  disappear: 'fade',
};
export const ExitTypeSchema = enumWithAliases(EXIT_TYPES, EXIT_ALIASES, 'exit animation');

// ─── prompt fragment ─────────────────────────────────────────────────────────

/** The canonical spellings, injected into the prompt so the model never guesses. */
export const CANONICAL_ENUM_GUIDE = `CANONICAL ENUM VALUES (these exact words — anything else is rejected):
- stack.direction = row | column   (stack.direction:"row" means side by side, "column" means stacked vertically. NEVER write "horizontal"/"vertical" here.)
- distribute.orientation = horizontal | vertical   (NEVER write "row"/"column" here.)
- align.alignOp = left | center-h | right | top | center-v | bottom   (NEVER write "middle" or bare "center"; use center-h or center-v)
- set_layer.layerOp = forward | front | backward | back
- set_slide_transition.transition = none | fade | slide | reveal | morph | push | split | wipe | zoom
- update_theme.theme.variant = hero | editorial | minimal | two-column | data | quote | divider
- set_animation entrance type = fade | slide-up | slide-left | zoom | wipe; emphasis = pulse | highlight; exit = fade
- easing = linear | ease | ease-in | ease-out | ease-in-out`;
