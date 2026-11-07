import { describe, expect, it } from 'vitest';
import { DECKCRAFT_ANIMATIONS, DECKCRAFT_TRANSITIONS, TRANSITION_SOUND_DEFS, animationDef, transitionDef } from './deckcraft';
import { TRANSITION_KINDS, TRANSITION_SOUNDS } from './schema';
import { entranceCss, slideTransitionCss } from './motion';

describe('deckcraft galleries (engine-verified parity surface)', () => {
  it('covers every schema transition kind with a gallery definition (no dropped ids)', () => {
    const ids = new Set(DECKCRAFT_TRANSITIONS.map((t) => t.id));
    for (const k of TRANSITION_KINDS) {
      expect(ids.has(k), `missing gallery def for transition kind ${k}`).toBe(true);
      expect(transitionDef(k)?.id).toBe(k);
    }
  });

  it('renders every accepted transition kind without throwing (browser approximation allowed)', () => {
    for (const k of TRANSITION_KINDS) {
      const css = slideTransitionCss({ transition: k as any, transitionDuration: 0.5 });
      if (k === 'none' || k === 'cut') expect(css).toBeNull();
      else expect(typeof css === 'string' && css.length > 0, `no css for ${k}`).toBe(true);
    }
  });

  it('keeps transition sounds aligned with schema and provides defs', () => {
    const defIds = new Set(TRANSITION_SOUND_DEFS.map((s) => s.id));
    for (const s of TRANSITION_SOUNDS) expect(defIds.has(s)).toBe(true);
  });

  it('exposes animation defs that resolve to renderable entrance css (additive catalog)', () => {
    expect(DECKCRAFT_ANIMATIONS.length).toBeGreaterThan(20);
    for (const a of DECKCRAFT_ANIMATIONS) {
      expect(animationDef(a.id)?.id).toBe(a.id);
      if (a.class === 'entrance') {
        expect(entranceCss({ entrance: { type: a.id, duration: 0.4 } }).animation).toBeTruthy();
      }
    }
  });
});
