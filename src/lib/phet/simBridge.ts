/**
 * R1 Simulation Adapter (client) — bridges the R1 UI to a running PhET
 * simulation.
 *
 * PhET sims are served same-origin from /phet/sims/<id>/, so the R1 layer
 * drives them through the public runtime handle `window.phet.joist.sim`
 * that every built sim exposes. No PhET internals are modified; the adapter
 * only toggles documented runtime properties/methods:
 *
 *   - sim.activeProperty     (false = paused; supports .link/.unlink)
 *   - sim.stepSimulation(dt) (single-step the model + view)
 *   - screen model/view/screen reset (reset model + view state)
 *
 * The R1 UI must not duplicate any physics — it only starts, stops, steps
 * and resets the PhET model.
 */

export type BridgeStatus =
  | 'loading'
  | 'ready'
  | 'unavailable'
  | 'unsupported';

interface PhetResettable {
  reset?: () => void;
}

interface PhetScreenLike {
  reset?: () => void;
  createView?: unknown;
  model?: PhetResettable;
  _model?: PhetResettable;
  view?: PhetResettable;
  _view?: PhetResettable;
}

interface PhetSimLike {
  activeProperty?: {
    value: boolean;
    set?: (v: boolean) => void;
    link?: (fn: (v: boolean) => void) => void;
    unlink?: (fn: (v: boolean) => void) => void;
  };
  stepSimulation?: (dt: number) => void;
  frameCounter?: number;
  allScreensCreated?: boolean;
  screens?: PhetScreenLike[];
  simScreens?: PhetScreenLike[];
  homeScreen?: PhetScreenLike | null;
  selectedScreenProperty?: { value?: PhetScreenLike | null };
}

interface PhetJoistLike {
  sim?: PhetSimLike;
}

interface PhetGlobalLike {
  joist?: PhetJoistLike;
}

declare global {
  interface Window {
    phet?: PhetGlobalLike;
  }
}

export const SIM_STEP_DT = 1 / 60;

function isDocumentErrorPage(win: Window): boolean {
  try {
    const doc = win.document;
    const href = win.location?.href ?? '';
    if (!doc || doc.readyState !== 'complete' || !href || href === 'about:blank') {
      return false;
    }
    if (doc.querySelector('meta[name="next-error"], #__next_error__')) {
      return true;
    }
    if (/\b(404|not found|error)\b/i.test(doc.title || '')) {
      return true;
    }
    const textLen = doc.body?.textContent?.trim().length ?? 0;
    if (doc.scripts.length === 0 && textLen > 0) {
      return true;
    }
  } catch {
    // Cross-origin frame document cannot be inspected — treat as non-error until timeout.
  }
  return false;
}

function resetScreenInstance(screen: PhetScreenLike | null | undefined): boolean {
  if (!screen) return false;
  let ranModelOrView = false;
  const model = screen.model ?? screen._model;
  if (model && typeof model.reset === 'function') {
    try {
      model.reset();
      ranModelOrView = true;
    } catch {
      /* ignore screen model reset errors */
    }
  }
  const view = screen.view ?? screen._view;
  if (view && typeof view.reset === 'function') {
    try {
      view.reset();
      ranModelOrView = true;
    } catch {
      /* ignore screen view reset errors */
    }
  }
  if (typeof screen.reset === 'function') {
    try {
      screen.reset();
    } catch {
      /* ignore screen reset errors */
    }
  }
  return ranModelOrView;
}

export class SimBridge {
  private readonly frame: HTMLIFrameElement;
  private status: BridgeStatus = 'loading';

  constructor(frame: HTMLIFrameElement) {
    this.frame = frame;
  }

  private getWindow(): Window | null {
    try {
      return this.frame.contentWindow ?? null;
    } catch {
      return null;
    }
  }

  /** Re-reads readiness; call after the iframe (re)loads. */
  refresh(): BridgeStatus {
    let win: Window | null = null;
    try {
      win = this.frame.contentWindow;
      // Access a property to detect cross-origin SecurityError early.
      const phet = win?.phet;
      const sim = phet?.joist?.sim;
      if (!phet) {
        if (win && isDocumentErrorPage(win)) {
          this.status = 'unavailable';
          return this.status;
        }
        this.status = 'loading';
        return this.status;
      }
      const screensReady =
        !Array.isArray(sim?.screens) ||
        sim.screens.every(
          (s) => !s || typeof s.createView !== 'function' || Boolean(s.view || s._view),
        );
      const bootComplete =
        sim?.allScreensCreated !== false &&
        screensReady &&
        (typeof sim?.frameCounter !== 'number' || sim.frameCounter > 0);
      this.status =
        sim && sim.activeProperty && typeof sim.stepSimulation === 'function' && bootComplete
          ? 'ready'
          : 'loading';
      return this.status;
    } catch {
      this.status = 'unsupported';
      return this.status;
    }
  }

  getStatus(): BridgeStatus {
    return this.status;
  }

  private get sim(): PhetSimLike | null {
    try {
      return this.getWindow()?.phet?.joist?.sim ?? null;
    } catch {
      return null;
    }
  }

  get isPlaying(): boolean {
    try {
      return this.sim?.activeProperty?.value ?? false;
    } catch {
      return false;
    }
  }

  private setActive(playing: boolean): void {
    try {
      const prop = this.sim?.activeProperty;
      if (!prop) return;
      if (typeof prop.set === 'function') {
        prop.set(playing);
      } else {
        prop.value = playing;
      }
    } catch {
      /* ignore cross-origin or disposed runtime */
    }
  }

  play(): void {
    this.setActive(true);
  }

  pause(): void {
    this.setActive(false);
  }

  subscribePlaying(listener: (playing: boolean) => void): () => void {
    try {
      const prop = this.sim?.activeProperty;
      if (!prop || typeof prop.link !== 'function' || typeof prop.unlink !== 'function') {
        return () => undefined;
      }
      prop.link(listener);
      return () => {
        try {
          prop.unlink?.(listener);
        } catch {
          /* ignore */
        }
      };
    } catch {
      return () => undefined;
    }
  }

  step(): void {
    try {
      this.sim?.stepSimulation?.(SIM_STEP_DT);
    } catch {
      /* ignore */
    }
  }

  reset(): void {
    try {
      const sim = this.sim;
      if (!sim) return;

      const selected = sim.selectedScreenProperty?.value;
      let ranReset = false;

      if (selected && selected !== sim.homeScreen) {
        ranReset = resetScreenInstance(selected);
      } else {
        const list = sim.simScreens ?? sim.screens ?? [];
        for (const screen of list) {
          if (screen && screen !== sim.homeScreen) {
            if (resetScreenInstance(screen)) ranReset = true;
          }
        }
      }

      if (!ranReset) {
        const doc = this.getWindow()?.document;
        const btn = doc?.querySelector('button[aria-label="Reset All"]') as HTMLButtonElement | null;
        btn?.click();
      }

      this.play();
    } catch {
      /* ignore */
    }
  }
}

/**
 * Waits until the sim's runtime handle is available, polling at the given
 * interval. The sim boots asynchronously inside the iframe.
 */
export function waitForSimBridge(
  frame: HTMLIFrameElement,
  onStatus: (status: BridgeStatus) => void,
  timeoutMs = 20000,
  intervalMs = 250,
): () => void {
  const bridge = new SimBridge(frame);
  const started = Date.now();
  let stopped = false;
  let timer = 0;

  const tick = (): boolean => {
    if (stopped) return true;
    const status = bridge.refresh();
    onStatus(status);
    if (status === 'ready' || status === 'unavailable' || status === 'unsupported') {
      stopped = true;
      if (timer) window.clearInterval(timer);
      return true;
    }
    if (Date.now() - started >= timeoutMs) {
      stopped = true;
      onStatus('unsupported');
      if (timer) window.clearInterval(timer);
      return true;
    }
    return false;
  };

  if (tick()) {
    return () => {
      stopped = true;
    };
  }

  timer = window.setInterval(tick, intervalMs);
  return () => {
    stopped = true;
    if (timer) window.clearInterval(timer);
  };
}