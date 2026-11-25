import type React from 'react';
import { useCallback, useEffect, useRef, useState } from 'react';
import { Dimensions, Keyboard, Platform, type KeyboardEvent, type View } from 'react-native';

interface MeasurableNode {
  measureInWindow?: (callback: (x: number, y: number, width: number, height: number) => void) => void;
}

export interface KeyboardEventCoordinates {
  screenY?: number;
  height?: number;
}

export interface KeyboardEventLike {
  endCoordinates?: KeyboardEventCoordinates;
}

/** Resolve keyboard top Y coordinate in window/screen space. */
export function resolveKeyboardTop(
  event: KeyboardEventLike | null | undefined,
  windowHeight: number,
): number | null {
  const end = event?.endCoordinates;
  if (!end) return null;
  if (typeof end.screenY === 'number' && Number.isFinite(end.screenY) && end.screenY > 0) {
    return end.screenY;
  }
  if (
    typeof end.height === 'number' &&
    Number.isFinite(end.height) &&
    end.height > 0 &&
    windowHeight > 0
  ) {
    return Math.max(0, windowHeight - end.height);
  }
  return null;
}

/** Pure overlap calculation: how many px of the container lie behind the keyboard. */
export function computeOverlapPixels(
  viewY: number,
  viewHeight: number,
  keyboardTop: number | null,
): number {
  if (keyboardTop === null || !Number.isFinite(viewY) || !Number.isFinite(viewHeight) || viewHeight <= 0) {
    return 0;
  }
  const viewBottom = viewY + viewHeight;
  return Math.max(0, Math.round(viewBottom - keyboardTop));
}

/**
 * Unified keyboard overlap calculator for mobile chat and modal sheets.
 *
 * Measures the container bottom via `measureInWindow` and subtracts
 * `endCoordinates.screenY`, adapting automatically across Android edge-to-edge,
 * `tabBarHideOnKeyboard`, and older `adjustResize` windows without double-lifting.
 */
export function useKeyboardOverlap(enabled = true) {
  const containerRef = useRef<React.ComponentRef<typeof View> | null>(null);
  const keyboardTopRef = useRef<number | null>(null);
  const mountedRef = useRef(true);

  const [rawOverlap, setRawOverlap] = useState(0);
  const [rawVisible, setRawVisible] = useState(false);

  const recompute = useCallback(() => {
    const kbTop = keyboardTopRef.current;
    if (!enabled || kbTop === null) {
      if (mountedRef.current) setRawOverlap(0);
      return;
    }
    const node = containerRef.current as unknown as MeasurableNode | null;
    if (!node || typeof node.measureInWindow !== 'function') {
      return;
    }
    node.measureInWindow((_x: number, y: number, _w: number, h: number) => {
      if (!mountedRef.current) return;
      if (keyboardTopRef.current === null) {
        setRawOverlap(0);
        return;
      }
      const nextOverlap = computeOverlapPixels(y, h, keyboardTopRef.current);
      setRawOverlap((prev) => (prev === nextOverlap ? prev : nextOverlap));
    });
  }, [enabled]);

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  useEffect(() => {
    if (!enabled) {
      keyboardTopRef.current = null;
      return;
    }

    const showEvent = Platform.OS === 'ios' ? 'keyboardWillShow' : 'keyboardDidShow';
    const hideEvent = Platform.OS === 'ios' ? 'keyboardWillHide' : 'keyboardDidHide';

    const onShow = (event: KeyboardEvent) => {
      const top = resolveKeyboardTop(event, Dimensions.get('window').height);
      if (top === null) return;
      keyboardTopRef.current = top;
      setRawVisible(true);
      recompute();
      if (typeof requestAnimationFrame === 'function') {
        requestAnimationFrame(() => recompute());
      }
    };

    const onHide = () => {
      keyboardTopRef.current = null;
      setRawVisible(false);
      setRawOverlap(0);
    };

    const subShow = Keyboard.addListener(showEvent, onShow);
    const subHide = Keyboard.addListener(hideEvent, onHide);
    const subFallbackHide =
      Platform.OS === 'ios' ? null : Keyboard.addListener('keyboardWillHide', onHide);

    return () => {
      subShow.remove();
      subHide.remove();
      subFallbackHide?.remove();
    };
  }, [enabled, recompute]);

  const onContainerLayout = useCallback(() => {
    if (enabled && keyboardTopRef.current !== null) {
      recompute();
    }
  }, [enabled, recompute]);

  return {
    containerRef,
    keyboardOverlap: enabled ? rawOverlap : 0,
    keyboardVisible: enabled ? rawVisible : false,
    onContainerLayout,
  };
}
