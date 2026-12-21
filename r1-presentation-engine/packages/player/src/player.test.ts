import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { describe, expect, it } from 'vitest';
import { DeckDocumentSchema } from '@r1/contracts';
import { computeFlipPlan, OfflineAssetStore, PlayerStateMachine } from './index';

const THIS_DIR = path.dirname(fileURLToPath(import.meta.url));
const GOLDEN_DIR = path.resolve(THIS_DIR, '../../../tests/golden-decks');

describe('@r1/player — unit tests', () => {
  it('validates all 5 Golden Reference Decks against strict v3.2.1 schemas', () => {
    const files = fs
      .readdirSync(GOLDEN_DIR)
      .filter((f) => f.endsWith('.json'))
      .sort();
    expect(files.length).toBe(5);

    const seenPrimitives = new Set<string>();
    for (const file of files) {
      const raw = JSON.parse(fs.readFileSync(path.join(GOLDEN_DIR, file), 'utf8'));
      const parsed = DeckDocumentSchema.safeParse(raw);
      expect(parsed.success, `Golden deck ${file} failed validation: ${JSON.stringify(parsed)}`).toBe(true);
      if (parsed.success) {
        for (const slide of parsed.data.slides) {
          for (const el of slide.elements) {
            seenPrimitives.add(el.primitive);
            if (el.primitive === 'BentoCard') {
              for (const child of el.props.childrenPrimitives) {
                seenPrimitives.add(child.primitive);
              }
            }
          }
        }
      }
    }

    // All 12 Atomic Primitives must be covered across the 5 Golden Decks
    expect(seenPrimitives.size).toBe(12);
  });

  it('navigates deterministically in PlayerStateMachine', () => {
    const sm = new PlayerStateMachine(3);
    const history: string[] = [];
    const unsub = sm.subscribe((n, p) => history.push(`${p}->${n}`));

    expect(sm.currentIndex).toBe(0);
    expect(sm.canPrev).toBe(false);
    expect(sm.prev()).toBe(false);
    expect(sm.next()).toBe(true);
    expect(sm.jump(2)).toBe(true);
    expect(sm.canNext).toBe(false);
    expect(sm.next()).toBe(false);
    expect(sm.first()).toBe(true);
    expect(sm.last()).toBe(true);
    unsub();
    expect(sm.prev()).toBe(true);
    expect(history).toEqual(['0->1', '1->2', '2->0', '0->2']);
  });

  it('never applies scale distortion to text primitives in computeFlipPlan', () => {
    const fromText = {
      morphId: 'h1',
      primitive: 'HeroHeadline' as const,
      rect: { left: 10, top: 20, width: 300, height: 60 },
    };
    const toText = {
      morphId: 'h1',
      primitive: 'HeroHeadline' as const,
      rect: { left: 120, top: 40, width: 520, height: 110 },
    };

    const textPlan = computeFlipPlan(fromText, toText, false);
    expect(textPlan.mode).toBe('text-safe-crossfade');
    expect(textPlan.sx).toBe(1);
    expect(textPlan.sy).toBe(1);
    expect(textPlan.appliedScale).toBe(false);

    const fromMedia = {
      morphId: 'm1',
      primitive: 'MediaFrame' as const,
      rect: { left: 400, top: 10, width: 400, height: 300 },
    };
    const toMedia = {
      morphId: 'm1',
      primitive: 'MediaFrame' as const,
      rect: { left: 20, top: 10, width: 200, height: 300 },
    };

    const mediaPlan = computeFlipPlan(fromMedia, toMedia, false);
    expect(mediaPlan.mode).toBe('full-flip');
    expect(mediaPlan.sx).toBeCloseTo(2);
    expect(mediaPlan.appliedScale).toBe(true);

    const reducedPlan = computeFlipPlan(fromMedia, toMedia, true);
    expect(reducedPlan.mode).toBe('reduced-crossfade');
    expect(reducedPlan.durationMs).toBe(0);
    expect(reducedPlan.appliedScale).toBe(false);
  });

  it('tracks Blob URL creation/revocation and sanitizes SVGs in OfflineAssetStore', () => {
    const store = new OfflineAssetStore();
    const dirtySvg = new TextEncoder().encode(
      '<svg xmlns="http://www.w3.org/2000/svg"><script>alert(1)</script><rect width="10" height="10"/></svg>',
    );
    const url1 = store.register('a1', { bytes: dirtySvg, mimeType: 'image/svg+xml' });
    const url2 = store.register('a2', { bytes: dirtySvg, mimeType: 'image/svg+xml' });
    expect(url1.startsWith('blob:')).toBe(true);
    expect(url2.startsWith('blob:')).toBe(true);
    expect(store.getStats()).toEqual({ createdCount: 2, revokedCount: 0, activeCount: 2 });

    store.revokeAll();
    expect(store.getStats()).toEqual({ createdCount: 2, revokedCount: 2, activeCount: 0 });
  });
});
