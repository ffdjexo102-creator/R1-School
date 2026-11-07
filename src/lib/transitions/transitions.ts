// ─── Advanced Transitions Engine: registry (Phase 9) ─────────────────────────
// One registry for human editor and AI agent. Ids are the CANONICAL schema
// ids (TRANSITION_KINDS in lib/presentations/schema); rendering happens in
// the shared motion pipeline (MOTION_KEYFRAMES_CSS, injected in present mode
// + HTML export). Each effect: stable id, name, category, options, defaults,
// renderer (keyframe class), compatibility.

export type TransitionCategory = 'subtle' | 'exciting' | 'dynamic';
export type TransitionCompat = 'native' | 'approximated';

export interface TransitionDefinition {
  id: string;
  name: string;
  category: TransitionCategory;
  /** Keyframe class the shared runtime applies (MOTION_KEYFRAMES_CSS). */
  cssClass: string;
  compat: TransitionCompat;
  /** Option keys this effect honours. */
  options: ('direction' | 'duration' | 'option' | 'sound')[];
  defaultDuration: number;
  /** True when rendering is an honest approximation (never faked). */
  approximatedNote?: string;
}

const SUBTLE: TransitionDefinition[] = [
  { id: 'morph', name: 'Morph', category: 'subtle', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Scale/opacity morph (no per-element DOM interpolation in the CSS runtime).' },
  { id: 'fade', name: 'Fade', category: 'subtle', cssClass: 'r1-present-fade', compat: 'native', options: ['duration'], defaultDuration: 0.5 },
  { id: 'push', name: 'Push', category: 'subtle', cssClass: 'r1-present-push', compat: 'native', options: ['duration', 'direction'], defaultDuration: 0.6 },
  { id: 'wipe', name: 'Wipe', category: 'subtle', cssClass: 'r1-present-wipe', compat: 'native', options: ['duration', 'direction'], defaultDuration: 0.6 },
  { id: 'cut', name: 'Cut', category: 'subtle', cssClass: 'none', compat: 'native', options: [], defaultDuration: 0 },
  { id: 'split', name: 'Split', category: 'subtle', cssClass: 'r1-present-split-vert', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.6 },
  { id: 'reveal', name: 'Reveal', category: 'subtle', cssClass: 'r1-present-reveal-l', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.6 },
  { id: 'randomBar', name: 'Random Bars', category: 'subtle', cssClass: 'r1-present-randombar', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Deterministic flicker sequence (PowerPoint uses random order).' },
  { id: 'shape', name: 'Shape', category: 'subtle', cssClass: 'r1-present-shape', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.7 },
  { id: 'uncover', name: 'Uncover', category: 'subtle', cssClass: 'r1-present-uncover-l', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.6 },
  { id: 'cover', name: 'Cover', category: 'subtle', cssClass: 'r1-present-cover-l', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.6 },
  { id: 'flash', name: 'Flash', category: 'subtle', cssClass: 'r1-present-flash', compat: 'native', options: ['duration'], defaultDuration: 0.4 },
];

const EXCITING: TransitionDefinition[] = [
  { id: 'fallOver', name: 'Fall Over', category: 'exciting', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Simplified morph (no rotating fall).' },
  { id: 'drape', name: 'Drape', category: 'exciting', cssClass: 'r1-present-fade', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Fade approximation (no cloth drape).' },
  { id: 'curtains', name: 'Curtains', category: 'exciting', cssClass: 'r1-present-split-vert', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Vertical split approximation.' },
  { id: 'wind', name: 'Wind', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Dissolve approximation.' },
  { id: 'prestige', name: 'Prestige', category: 'exciting', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Simplified morph approximation.' },
  { id: 'fracture', name: 'Fracture', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Dissolve approximation.' },
  { id: 'crush', name: 'Crush', category: 'exciting', cssClass: 'r1-present-zoom', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Zoom approximation.' },
  { id: 'peelOff', name: 'Peel Off', category: 'exciting', cssClass: 'r1-present-wipe', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Wipe approximation.' },
  { id: 'pageCurlDouble', name: 'Page Curl', category: 'exciting', cssClass: 'r1-present-wipe', compat: 'approximated', options: ['duration'], defaultDuration: 0.9, approximatedNote: 'Wipe approximation (no curl deformation).' },
  { id: 'airplane', name: 'Airplane', category: 'exciting', cssClass: 'r1-present-slide', compat: 'approximated', options: ['duration'], defaultDuration: 0.9, approximatedNote: 'Slide approximation.' },
  { id: 'origami', name: 'Origami', category: 'exciting', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Simplified morph approximation.' },
  { id: 'dissolve', name: 'Dissolve', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'native', options: ['duration'], defaultDuration: 0.7 },
  { id: 'checker', name: 'Checkerboard', category: 'exciting', cssClass: 'r1-present-blinds-vert', compat: 'approximated', options: ['duration', 'option'], defaultDuration: 0.7, approximatedNote: 'Blinds approximation of checkerboard.' },
  { id: 'blinds', name: 'Blinds', category: 'exciting', cssClass: 'r1-present-blinds-vert', compat: 'native', options: ['duration', 'option'], defaultDuration: 0.7 },
  { id: 'clock', name: 'Clock', category: 'exciting', cssClass: 'r1-present-wipe', compat: 'approximated', options: ['duration', 'option'], defaultDuration: 0.7, approximatedNote: 'Wipe approximation.' },
  { id: 'ripple', name: 'Ripple', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Dissolve approximation.' },
  { id: 'honeycomb', name: 'Honeycomb', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Dissolve approximation (no hexagonal masking).' },
  { id: 'glitter', name: 'Glitter', category: 'exciting', cssClass: 'r1-present-flash', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Flash approximation.' },
  { id: 'vortex', name: 'Vortex', category: 'exciting', cssClass: 'r1-present-zoom', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Zoom approximation.' },
  { id: 'shred', name: 'Shred', category: 'exciting', cssClass: 'r1-present-dissolve', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Dissolve approximation.' },
  { id: 'switch', name: 'Switch', category: 'exciting', cssClass: 'r1-present-slide', compat: 'approximated', options: ['duration'], defaultDuration: 0.5, approximatedNote: 'Slide approximation.' },
  { id: 'flip', name: 'Flip', category: 'exciting', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Morph approximation.' },
  { id: 'gallery', name: 'Gallery', category: 'exciting', cssClass: 'r1-present-slide', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Slide approximation.' },
  { id: 'cube', name: 'Cube', category: 'exciting', cssClass: 'r1-present-morph', compat: 'approximated', options: ['duration'], defaultDuration: 0.9, approximatedNote: 'Morph approximation (no true 3D cube).' },
  { id: 'doors', name: 'Doors', category: 'exciting', cssClass: 'r1-present-split-vert', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Split approximation.' },
  { id: 'box', name: 'Box', category: 'exciting', cssClass: 'r1-present-shape', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Shape approximation.' },
  { id: 'comb', name: 'Comb', category: 'exciting', cssClass: 'r1-present-blinds-vert', compat: 'approximated', options: ['duration', 'option'], defaultDuration: 0.7, approximatedNote: 'Blinds approximation.' },
  { id: 'zoom', name: 'Zoom', category: 'exciting', cssClass: 'r1-present-zoom', compat: 'native', options: ['duration'], defaultDuration: 0.6 },
  { id: 'random', name: 'Random', category: 'exciting', cssClass: 'r1-present-fade', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Deterministic fade (seeded per slide).' },
];

const DYNAMIC: TransitionDefinition[] = [
  { id: 'pan', name: 'Pan', category: 'dynamic', cssClass: 'r1-present-push', compat: 'approximated', options: ['duration', 'option'], defaultDuration: 0.7, approximatedNote: 'Push approximation.' },
  { id: 'ferris', name: 'Ferris Wheel', category: 'dynamic', cssClass: 'r1-present-push', compat: 'approximated', options: ['duration'], defaultDuration: 0.9, approximatedNote: 'Push approximation.' },
  { id: 'conveyor', name: 'Conveyor', category: 'dynamic', cssClass: 'r1-present-push', compat: 'approximated', options: ['duration', 'option'], defaultDuration: 0.7, approximatedNote: 'Push approximation.' },
  { id: 'rotate', name: 'Rotate', category: 'dynamic', cssClass: 'r1-present-zoom', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Zoom approximation.' },
  { id: 'window', name: 'Window', category: 'dynamic', cssClass: 'r1-present-split-vert', compat: 'approximated', options: ['duration'], defaultDuration: 0.7, approximatedNote: 'Split approximation.' },
  { id: 'orbit', name: 'Orbit', category: 'dynamic', cssClass: 'r1-present-zoom', compat: 'approximated', options: ['duration'], defaultDuration: 0.9, approximatedNote: 'Zoom approximation.' },
  { id: 'flythrough', name: 'Fly Through', category: 'dynamic', cssClass: 'r1-present-zoom', compat: 'approximated', options: ['duration'], defaultDuration: 0.8, approximatedNote: 'Zoom approximation.' },
];

export const TRANSITION_CATALOG: TransitionDefinition[] = [...SUBTLE, ...EXCITING, ...DYNAMIC];

const BY_ID = new Map(TRANSITION_CATALOG.map((t) => [t.id, t]));

export function getTransition(id: string): TransitionDefinition | null {
  return BY_ID.get(id) ?? null;
}

export function listTransitions(filter?: { category?: TransitionCategory; compat?: TransitionCompat }): TransitionDefinition[] {
  return TRANSITION_CATALOG.filter(
    (t) => (!filter?.category || t.category === filter.category) && (!filter?.compat || t.compat === filter.compat)
  );
}

/** Apply a transition to all slides (or a range): planner → commands. */
export function planTransitionCommands(
  slideIds: string[],
  transitionId: string,
  options?: { duration?: number; direction?: string; option?: string }
): { ok: true; commands: { type: string; payload: Record<string, unknown> }[] } | { ok: false; error: string } {
  const def = getTransition(transitionId);
  if (!def) return { ok: false, error: `Unknown transition "${transitionId}"` };
  const duration = options?.duration ?? def.defaultDuration;
  if (!(duration >= 0) || duration > 10) return { ok: false, error: 'Duration must be between 0 and 10 seconds.' };
  const commands = slideIds.map((slideId) => ({
    type: 'set_slide_transition',
    payload: {
      slideId,
      transition: def.id,
      ...(options?.option && def.options.includes('option') ? { option: options.option } : {}),
      duration,
    },
  }));
  return { ok: true, commands };
}

/** Preview descriptor (non-mutating): what the runtime would run. */
export function previewTransition(transitionId: string, direction?: string) {
  const def = getTransition(transitionId);
  if (!def) return { ok: false as const, error: `Unknown transition "${transitionId}"` };
  return {
    ok: true as const,
    cssClass: def.cssClass,
    duration: def.defaultDuration,
    direction: direction ?? 'forward',
    compat: def.compat,
    approximatedNote: def.approximatedNote ?? null,
  };
}
