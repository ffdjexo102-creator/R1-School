/**
 * Keyboard overlap hook tests — verifies Android edge-to-edge, tabBarHideOnKeyboard
 * relayout, older Android adjustResize (zero double-lift), and clean hide reset.
 */

import React from 'react';
import { Keyboard, Platform, View } from 'react-native';
import { afterEach, beforeEach, describe, expect, it, jest } from '@jest/globals';
import { act, render } from '@testing-library/react-native';

import {
  computeOverlapPixels,
  resolveKeyboardTop,
  useKeyboardOverlap,
} from '../useKeyboardOverlap';

describe('keyboard overlap math', () => {
  it('prefers positive endCoordinates.screenY and falls back to windowHeight - height', () => {
    expect(resolveKeyboardTop({ endCoordinates: { screenY: 540, height: 300 } }, 840)).toBe(540);
    expect(resolveKeyboardTop({ endCoordinates: { screenY: 0, height: 300 } }, 840)).toBe(540);
    expect(resolveKeyboardTop(null, 840)).toBeNull();
  });

  it('computes exact overlap on edge-to-edge and 0 when adjustResize shrinks window', () => {
    expect(computeOverlapPixels(0, 840, 540)).toBe(300);
    // Older Android adjustResize shrunk viewHeight to 540 -> 0 overlap (zero double-lift)
    expect(computeOverlapPixels(0, 540, 540)).toBe(0);
    // Keyboard hidden
    expect(computeOverlapPixels(0, 840, null)).toBe(0);
  });
});

describe('useKeyboardOverlap hook', () => {
  const originalOs = Platform.OS;

  beforeEach(() => {
    Object.defineProperty(Platform, 'OS', { value: 'android', configurable: true });
  });

  afterEach(() => {
    Object.defineProperty(Platform, 'OS', { value: originalOs, configurable: true });
    jest.restoreAllMocks();
  });

  it('lifts on Android keyboardDidShow, adapts on relayout, and resets cleanly on keyboardDidHide', async () => {
    const listeners = new Map<string, (e?: unknown) => void>();
    jest.spyOn(Keyboard, 'addListener').mockImplementation(((eventName: string, cb: (e?: unknown) => void) => {
      listeners.set(eventName, cb);
      return { remove: jest.fn() };
    }) as unknown as typeof Keyboard.addListener);

    let viewHeight = 776; // 840 window minus 64px tab bar initially
    let latestState = { keyboardOverlap: 0, keyboardVisible: false };

    function Harness() {
      const { containerRef, keyboardOverlap, keyboardVisible, onContainerLayout } =
        useKeyboardOverlap(true);
      latestState = { keyboardOverlap, keyboardVisible };

      return (
        <View
          ref={(node) => {
            if (node) {
              (node as unknown as { measureInWindow: (cb: (x: number, y: number, w: number, h: number) => void) => void }).measureInWindow =
                (cb) => cb(0, 0, 390, viewHeight);
            }
            (containerRef as { current: unknown }).current = node;
          }}
          onLayout={onContainerLayout}
          testID="kb-harness"
        />
      );
    }

    const { getByTestId } = await render(<Harness />);
    expect(latestState).toEqual({ keyboardOverlap: 0, keyboardVisible: false });

    // Keyboard appears at Y=540 (edge-to-edge height=300)
    await act(async () => {
      listeners.get('keyboardDidShow')?.({ endCoordinates: { screenY: 540, height: 300 } });
    });
    expect(latestState).toEqual({ keyboardOverlap: 236, keyboardVisible: true });

    // Tab bar hides -> container expands to full height 840 and fires onLayout
    viewHeight = 840;
    await act(async () => {
      getByTestId('kb-harness').props.onLayout();
    });
    expect(latestState).toEqual({ keyboardOverlap: 300, keyboardVisible: true });

    // Android adjustResize case -> window shrinks to 540
    viewHeight = 540;
    await act(async () => {
      getByTestId('kb-harness').props.onLayout();
    });
    expect(latestState).toEqual({ keyboardOverlap: 0, keyboardVisible: true });

    // Keyboard closes -> overlap & visible reset immediately to 0 / false
    await act(async () => {
      listeners.get('keyboardDidHide')?.();
    });
    expect(latestState).toEqual({ keyboardOverlap: 0, keyboardVisible: false });
  });
});
