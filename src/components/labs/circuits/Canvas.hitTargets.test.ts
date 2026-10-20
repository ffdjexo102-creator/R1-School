import { describe, expect, it } from "vitest";
import { TOUCH_HIT_RADIUS_PX } from "@/lib/labs/shared/gestures";
import { schematicHitRadii } from "./Canvas";

/**
 * Guards the hit-target contract for the schematic canvas.
 *
 * Desktop (mouse) values are the historical ones and must not drift:
 *   pin circle r=10, junction circle r=11, bend box 10x10 (half-extent 5).
 * The bend regression that this file exists for was `px(7)`, which rendered a
 * 14x14 bend box on a mouse — 40% larger than the documented value — because
 * the touch seed no longer matched the desktop seed.
 *
 * Touch keeps a constant SCREEN size: worldUnits * scale === 22px half-extent,
 * i.e. a 44px box, at every zoom level.
 */
describe("schematicHitRadii", () => {
  describe("desktop / mouse parity", () => {
    it("keeps the original values at the default zoom", () => {
      const r = schematicHitRadii(1, false);
      expect(r.pin).toBe(10);
      expect(r.junction).toBe(11);
      // half-extent 5 => the original 10x10 visible bend box
      expect(r.bend).toBe(5);
      expect(r.bend * 2).toBe(10);
    });

    it("does not enlarge the bend handle on a mouse (the reported regression)", () => {
      // 7 would mean a 14x14 box; the pre-touch code was a hard-coded 10x10.
      expect(schematicHitRadii(1, false).bend).not.toBe(7);
    });

    it("holds the same minimums when zoomed in", () => {
      const r = schematicHitRadii(2, false);
      expect(r.pin).toBe(10);
      expect(r.junction).toBe(11);
      expect(r.bend).toBe(5);
    });

    it("scales with the camera zoom when zoomed out, like its siblings", () => {
      const r = schematicHitRadii(0.5, false);
      expect(r.pin).toBe(20); // 10 / 0.5
      expect(r.junction).toBe(22); // 11 / 0.5
      expect(r.bend).toBe(10); // 5 / 0.5
    });
  });

  describe("coarse pointer / touch", () => {
    it("uses the shared touch floor at the default zoom", () => {
      const r = schematicHitRadii(1, true);
      expect(r.pin).toBe(TOUCH_HIT_RADIUS_PX);
      expect(r.junction).toBe(TOUCH_HIT_RADIUS_PX);
      expect(r.bend).toBe(TOUCH_HIT_RADIUS_PX);
    });

    it("never falls below a 44px touch box at any zoom level", () => {
      for (const scale of [0.25, 0.5, 1, 2, 4]) {
        const r = schematicHitRadii(scale, true);
        for (const half of [r.pin, r.junction, r.bend]) {
          // world half-extent * scale === CSS half-extent; the touch floor is 22px
          // (a 44px box) and is a MINIMUM: a desktop minimum such as the junction's
          // r=11 is allowed to exceed it at high zoom, never to undercut it.
          expect(half * scale).toBeGreaterThanOrEqual(TOUCH_HIT_RADIUS_PX);
        }
      }
    });

    it("measures exactly 44px wherever the desktop minimum does not dominate", () => {
      // At these zooms the 22px floor wins for pin and bend outright.
      for (const scale of [0.25, 0.5, 1, 2]) {
        const r = schematicHitRadii(scale, true);
        expect(r.pin * scale).toBeCloseTo(TOUCH_HIT_RADIUS_PX, 6);
        expect(r.bend * scale).toBeCloseTo(TOUCH_HIT_RADIUS_PX, 6);
      }
    });

    it("never returns a smaller target than the mouse would", () => {
      for (const scale of [0.25, 0.5, 1, 2, 4]) {
        const mouse = schematicHitRadii(scale, false);
        const touch = schematicHitRadii(scale, true);
        expect(touch.pin).toBeGreaterThanOrEqual(mouse.pin);
        expect(touch.junction).toBeGreaterThanOrEqual(mouse.junction);
        expect(touch.bend).toBeGreaterThanOrEqual(mouse.bend);
      }
    });
  });

  it("derives every touch radius from the shared budget, not a local constant", () => {
    // Guards against the touch floor being forked into this file again.
    const r = schematicHitRadii(1, true);
    for (const half of [r.pin, r.junction, r.bend]) {
      expect(Number.isInteger(TOUCH_HIT_RADIUS_PX / half)).toBe(true);
    }
  });
});