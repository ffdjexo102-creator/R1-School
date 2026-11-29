// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { SimBridge, SIM_STEP_DT, waitForSimBridge } from './simBridge';

function makeFrame(contentWindowObj: unknown, throwOnAccess = false): HTMLIFrameElement {
  const frame = document.createElement('iframe');
  Object.defineProperty(frame, 'contentWindow', {
    configurable: true,
    get() {
      if (throwOnAccess) {
        throw new DOMException('Blocked a frame with origin', 'SecurityError');
      }
      return contentWindowObj;
    },
  });
  return frame;
}

describe('SimBridge & waitForSimBridge', () => {
  beforeEach(() => {
    vi.useFakeTimers();
  });

  afterEach(() => {
    vi.useRealTimers();
    vi.restoreAllMocks();
  });

  it('transitions from loading to ready when window.phet.joist.sim mounts', () => {
    const win: { phet?: unknown } = {};
    const frame = makeFrame(win);
    const statuses: string[] = [];

    const stop = waitForSimBridge(frame, (s) => statuses.push(s), 5000, 200);
    expect(statuses).toEqual(['loading']);

    win.phet = {
      joist: {
        sim: {
          activeProperty: { value: true, set: vi.fn() },
          stepSimulation: vi.fn(),
        },
      },
    };
    vi.advanceTimersByTime(200);
    expect(statuses).toEqual(['loading', 'ready']);
    stop();
  });

  it('returns unsupported instead of throwing when iframe is cross-origin', () => {
    const frame = makeFrame(null, true);
    const bridge = new SimBridge(frame);
    expect(bridge.refresh()).toBe('unsupported');

    const statuses: string[] = [];
    const stop = waitForSimBridge(frame, (s) => statuses.push(s), 5000, 200);
    expect(statuses).toEqual(['unsupported']);
    vi.advanceTimersByTime(1000);
    expect(statuses).toEqual(['unsupported']);
    stop();
  });

  it('detects completed error / 404 documents as unavailable immediately', () => {
    const errorWin = {
      location: { href: 'http://localhost:3000/phet/sims/missing/missing.html' },
      document: {
        readyState: 'complete',
        title: '404: This page could not be found.',
        querySelector: (sel: string) => (sel.includes('next-error') ? {} : null),
        scripts: { length: 1 },
        body: { textContent: '404' },
      },
    };
    const frame = makeFrame(errorWin);
    const bridge = new SimBridge(frame);
    expect(bridge.refresh()).toBe('unavailable');
  });

  it('calls activeProperty.set once for play/pause, links playing state, steps, and resets selected model/view', () => {
    let active = true;
    let listener: ((v: boolean) => void) | null = null;
    const setMock = vi.fn((v: boolean) => {
      active = v;
      listener?.(v);
    });
    const stepMock = vi.fn();
    const modelReset = vi.fn();
    const viewReset = vi.fn();
    const homeReset = vi.fn();
    const otherModelReset = vi.fn();

    const selectedScreen = {
      model: { reset: modelReset },
      view: { reset: viewReset },
      reset: vi.fn(), // intentional no-op like PhET Screen.prototype.reset
    };
    const homeScreen = { reset: homeReset };
    const sim = {
      activeProperty: {
        get value() {
          return active;
        },
        set: setMock,
        link: (fn: (v: boolean) => void) => {
          listener = fn;
        },
        unlink: () => {
          listener = null;
        },
      },
      stepSimulation: stepMock,
      homeScreen,
      selectedScreenProperty: { value: selectedScreen },
      simScreens: [selectedScreen, { model: { reset: otherModelReset } }],
      screens: [homeScreen, selectedScreen],
    };

    const frame = makeFrame({ phet: { joist: { sim } }, document });
    const bridge = new SimBridge(frame);
    expect(bridge.refresh()).toBe('ready');

    const observed: boolean[] = [];
    const unsub = bridge.subscribePlaying((v) => observed.push(v));

    bridge.pause();
    expect(setMock).toHaveBeenCalledTimes(1);
    expect(setMock).toHaveBeenLastCalledWith(false);
    expect(observed).toEqual([false]);

    bridge.step();
    expect(stepMock).toHaveBeenCalledWith(SIM_STEP_DT);

    bridge.reset();
    expect(modelReset).toHaveBeenCalledTimes(1);
    expect(viewReset).toHaveBeenCalledTimes(1);
    expect(homeReset).not.toHaveBeenCalled();
    expect(otherModelReset).not.toHaveBeenCalled();
    // reset resumes playing so the reset scene repaints
    expect(setMock).toHaveBeenLastCalledWith(true);
    expect(observed).toEqual([false, true]);

    unsub();
    bridge.pause();
    expect(observed).toEqual([false, true]);
  });

  it('waits until Joist frameCounter >= 1 and lazy screen views exist before marking ready', () => {
    const screenObj: { createView: () => void; _view: unknown } = {
      createView: () => undefined,
      _view: null,
    };
    const simObj = {
      activeProperty: { value: true, set: vi.fn() },
      stepSimulation: vi.fn(),
      allScreensCreated: true,
      frameCounter: 0,
      screens: [screenObj],
    };

    const frame = makeFrame({ phet: { joist: { sim: simObj } }, document });
    const bridge = new SimBridge(frame);
    expect(bridge.refresh()).toBe('loading');

    simObj.frameCounter = 1;
    expect(bridge.refresh()).toBe('loading');

    screenObj._view = {};
    expect(bridge.refresh()).toBe('ready');
  });
});
