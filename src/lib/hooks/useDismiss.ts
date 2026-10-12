'use client';

// ─── R1 University: dismiss helpers ──────────────────────────────────────────
// Two behaviours that were re-implemented by hand in five separate files
// (the presentations Menu, ui/select, TutorConversationPanel, ai-tutor, the
// notification bell). They are extracted here once.
//
// One subtlety, learned the hard way: a portalled popover is NOT inside its
// trigger in the DOM. The shared `Menu` moves focus into the panel the moment
// it opens, which fires `focusin` on a node the trigger's container does not
// contain — so a naive "did the event land inside my ref?" check closes the menu
// the instant it appears. Callers therefore pass every element that counts as
// inside, not just the anchor.

import { useEffect, type RefObject } from 'react';

export function isDismissKey(e: KeyboardEvent): boolean {
  return e.key === 'Escape' || e.key === 'Enter' || e.key === ' ';
}

type MaybeRef = RefObject<HTMLElement | null> | null | undefined;

function insideAny(targets: MaybeRef[], eventTarget: EventTarget | null): boolean {
  if (!(eventTarget instanceof Node)) return false;
  return targets.some((ref) => ref?.current?.contains(eventTarget));
}

/**
 * Call `onOutside` when a pointer press or focus lands outside every supplied
 * ref. `enabled` lets a closed menu cost nothing.
 */
export function useDismiss(
  refs: MaybeRef | MaybeRef[],
  onOutside: () => void,
  enabled = true,
): void {
  const list = Array.isArray(refs) ? refs : [refs];
  // Keep one stable identity for the effect so a new inline array literal does
  // not re-subscribe on every render.
  const key = list.map((r) => (r?.current ? '1' : '0')).join('');
  useEffect(() => {
    if (!enabled) return;
    const targets = list;
    const onPointerDown = (e: PointerEvent | MouseEvent) => {
      if (insideAny(targets, e.target)) return;
      onOutside();
    };
    const onFocusIn = (e: FocusEvent) => {
      if (insideAny(targets, e.target)) return;
      onOutside();
    };
    // Capture phase: a press that also removes the popover from the DOM would
    // otherwise never reach a bubble-phase listener on a node that is gone.
    document.addEventListener('pointerdown', onPointerDown, true);
    document.addEventListener('focusin', onFocusIn, true);
    return () => {
      document.removeEventListener('pointerdown', onPointerDown, true);
      document.removeEventListener('focusin', onFocusIn, true);
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [key, onOutside, enabled]);
}