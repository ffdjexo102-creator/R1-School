import type { PrimitiveName } from '@r1/contracts';

const TEXT_PRIMITIVES = new Set<PrimitiveName>([
  'HeroHeadline',
  'BodyText',
  'BulletList',
  'QuoteBlock',
  'CalloutBanner',
  'MetricSpotlight',
]);

export interface RectSnapshot {
  left: number;
  top: number;
  width: number;
  height: number;
}

export interface MorphSnapshot {
  morphId: string;
  primitive: PrimitiveName;
  rect: RectSnapshot;
}

export type FlipMode = 'full-flip' | 'text-safe-crossfade' | 'reduced-crossfade';

export interface FlipPlan {
  morphId: string;
  mode: FlipMode;
  dx: number;
  dy: number;
  sx: number;
  sy: number;
  durationMs: number;
  appliedScale: boolean;
}

export function isTextPrimitive(primitive: PrimitiveName): boolean {
  return TEXT_PRIMITIVES.has(primitive);
}

/**
 * Captures bounding-box snapshots of every `[data-morph-id]` element inside the stage.
 */
export function captureMorphSnapshots(root: HTMLElement): Map<string, MorphSnapshot> {
  const map = new Map<string, MorphSnapshot>();
  const stageRect = root.getBoundingClientRect();
  const nodes = root.querySelectorAll<HTMLElement>('[data-morph-id]');

  nodes.forEach((node) => {
    const morphId = node.getAttribute('data-morph-id');
    const primitive = node.getAttribute('data-primitive') as PrimitiveName | null;
    if (!morphId || !primitive) return;
    const r = node.getBoundingClientRect();
    map.set(morphId, {
      morphId,
      primitive,
      rect: {
        left: r.left - stageRect.left,
        top: r.top - stageRect.top,
        width: r.width,
        height: r.height,
      },
    });
  });

  return map;
}

/**
 * Computes a deterministic FLIP transform plan using `transform` and `opacity` only:
 * - Reduced motion -> instant/0ms `reduced-crossfade`
 * - Text primitives -> `text-safe-crossfade` (position translate + crossfade, NEVER scales text!)
 * - Surface/media/card primitives -> `full-flip` (translate + scale)
 */
export function computeFlipPlan(
  from: MorphSnapshot,
  to: MorphSnapshot,
  reducedMotion: boolean,
): FlipPlan {
  if (reducedMotion) {
    return {
      morphId: to.morphId,
      mode: 'reduced-crossfade',
      dx: 0,
      dy: 0,
      sx: 1,
      sy: 1,
      durationMs: 0,
      appliedScale: false,
    };
  }

  const dx = from.rect.left - to.rect.left;
  const dy = from.rect.top - to.rect.top;

  if (isTextPrimitive(from.primitive) || isTextPrimitive(to.primitive)) {
    return {
      morphId: to.morphId,
      mode: 'text-safe-crossfade',
      dx,
      dy,
      sx: 1,
      sy: 1,
      durationMs: 360,
      appliedScale: false,
    };
  }

  const sx = to.rect.width > 0 ? from.rect.width / to.rect.width : 1;
  const sy = to.rect.height > 0 ? from.rect.height / to.rect.height : 1;

  return {
    morphId: to.morphId,
    mode: 'full-flip',
    dx,
    dy,
    sx,
    sy,
    durationMs: 420,
    appliedScale: Math.abs(sx - 1) > 0.01 || Math.abs(sy - 1) > 0.01,
  };
}
