import { captureMorphSnapshots, computeFlipPlan, type FlipMode, type MorphSnapshot } from './flip';

export interface MorphedElementRecord {
  morphId: string;
  mode: FlipMode;
  appliedScale: boolean;
}

export interface TransitionReport {
  fromSlideId: string;
  toSlideId: string;
  reducedMotion: boolean;
  morphedElements: MorphedElementRecord[];
  fallbackCount: number;
}

/**
 * WAAPI runner executing Text-Safe FLIP transitions strictly via `transform` and `opacity`.
 * Cancels in-flight animations deterministically on rapid navigation.
 */
export class WaapiMorphRunner {
  private activeAnimations: Animation[] = [];

  cancelAll(): void {
    for (const anim of this.activeAnimations) {
      try {
        anim.cancel();
      } catch {
        // Ignore already-finished animations
      }
    }
    this.activeAnimations = [];
  }

  private track(anim: Animation | undefined): void {
    if (!anim) return;
    this.activeAnimations.push(anim);
    anim.onfinish = () => {
      this.activeAnimations = this.activeAnimations.filter((a) => a !== anim);
    };
    anim.oncancel = () => {
      this.activeAnimations = this.activeAnimations.filter((a) => a !== anim);
    };
  }

  runTransition(params: {
    fromSlideId: string;
    toSlideId: string;
    prevSnapshots: Map<string, MorphSnapshot>;
    nextSlideEl: HTMLElement;
    reducedMotion: boolean;
    onSettled?: () => void;
  }): TransitionReport {
    this.cancelAll();

    const { fromSlideId, toSlideId, prevSnapshots, nextSlideEl, reducedMotion, onSettled } = params;
    const nextSnapshots = captureMorphSnapshots(nextSlideEl);
    const morphedElements: MorphedElementRecord[] = [];
    let fallbackCount = 0;

    const supportsWaapi = typeof nextSlideEl.animate === 'function';

    if (reducedMotion || !supportsWaapi) {
      nextSlideEl.style.opacity = '1';
      nextSlideEl.style.transform = 'none';
      for (const [morphId, nextSnap] of nextSnapshots) {
        if (prevSnapshots.has(morphId)) {
          morphedElements.push({
            morphId,
            mode: 'reduced-crossfade',
            appliedScale: false,
          });
        } else {
          fallbackCount += 1;
        }
        void nextSnap;
      }
      onSettled?.();
      return {
        fromSlideId,
        toSlideId,
        reducedMotion,
        morphedElements,
        fallbackCount,
      };
    }

    // Subtle slide-level crossfade (opacity only)
    this.track(
      nextSlideEl.animate(
        [{ opacity: 0 }, { opacity: 1 }],
        { duration: 240, easing: 'cubic-bezier(0.22, 1, 0.36, 1)' },
      ),
    );

    const nextNodes = nextSlideEl.querySelectorAll<HTMLElement>('[data-morph-id]');
    nextNodes.forEach((node) => {
      const morphId = node.getAttribute('data-morph-id');
      if (!morphId) return;
      const prevSnap = prevSnapshots.get(morphId);
      const nextSnap = nextSnapshots.get(morphId);

      if (!prevSnap || !nextSnap) {
        fallbackCount += 1;
        this.track(
          node.animate(
            [{ opacity: 0 }, { opacity: 1 }],
            { duration: 260, easing: 'ease-out' },
          ),
        );
        return;
      }

      const plan = computeFlipPlan(prevSnap, nextSnap, reducedMotion);
      morphedElements.push({
        morphId: plan.morphId,
        mode: plan.mode,
        appliedScale: plan.appliedScale,
      });

      const fromTransform =
        plan.mode === 'full-flip'
          ? `translate(${plan.dx}px, ${plan.dy}px) scale(${plan.sx}, ${plan.sy})`
          : `translate(${plan.dx}px, ${plan.dy}px)`;

      const fromOpacity = plan.mode === 'text-safe-crossfade' ? 0.35 : 0.85;

      node.style.transformOrigin = 'top left';
      this.track(
        node.animate(
          [
            { transform: fromTransform, opacity: fromOpacity },
            { transform: 'translate(0px, 0px) scale(1, 1)', opacity: 1 },
          ],
          {
            duration: plan.durationMs,
            easing: 'cubic-bezier(0.22, 1, 0.36, 1)',
          },
        ),
      );
    });

    onSettled?.();

    return {
      fromSlideId,
      toSlideId,
      reducedMotion,
      morphedElements,
      fallbackCount,
    };
  }
}
