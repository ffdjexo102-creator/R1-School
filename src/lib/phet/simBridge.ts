/**
 * R1 Simulation Adapter (client) — bridges the R1 UI to a running PhET
 * simulation.
 *
 * PhET sims are served same-origin from /phet/sims/<id>/, so the R1 layer
 * drives them through the public runtime handle `window.phet.joist.sim`
 * that every built sim exposes. No PhET internals are modified; the adapter
 * only toggles documented runtime properties/methods:
 *
 *   - sim.activeProperty     (false = paused)
 *   - sim.stepSimulation(dt) (single-step the model + view)
 *   - screen.reset()         (reset model + view of a screen)
 *
 * The R1 UI must not duplicate any physics — it only starts, stops, steps
 * and resets the PhET model.
 */

export type BridgeStatus =
  | 'loading'
  | 'ready'
  | 'unavailable'
  | 'unsupported';

interface PhetSimLike {
  activeProperty?: { value: boolean; set?: (v: boolean) => void };
  stepSimulation?: (dt: number) => void;
  screens?: Array<{ reset?: () => void }>;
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

export class SimBridge {
  private readonly frame: HTMLIFrameElement;
  private status: BridgeStatus = 'loading';

  constructor(frame: HTMLIFrameElement) {
    this.frame = frame;
  }

  /** Re-reads readiness; call after the iframe (re)loads. */
  refresh(): BridgeStatus {
    const phet = this.frame.contentWindow?.phet;
    const sim = phet?.joist?.sim;
    // A not-yet-initialised iframe window is transient ("still booting"), never
    // a definitive "unavailable" — the iframe only gains `window.phet` once its
    // inline bootstrap script runs, which is why the naive `!phet →
    // 'unavailable'` used to fire a false "Simulation unavailable" overlay and
    // disable the R1 transport buttons on every load.
    if (!phet) {
      this.status = 'loading';
      return this.status;
    }
    this.status = sim && sim.activeProperty && sim.stepSimulation ? 'ready' : 'loading';
    return this.status;
  }

  getStatus(): BridgeStatus {
    return this.status;
  }

  private get sim(): PhetSimLike | null {
    return this.frame.contentWindow?.phet?.joist?.sim ?? null;
  }

  get isPlaying(): boolean {
    const sim = this.sim;
    return sim?.activeProperty?.value ?? false;
  }

  play(): void {
    const sim = this.sim;
    sim?.activeProperty?.set?.(true);
    if (sim?.activeProperty) sim.activeProperty.value = true;
  }

  pause(): void {
    const sim = this.sim;
    sim?.activeProperty?.set?.(false);
    if (sim?.activeProperty) sim.activeProperty.value = false;
  }

  step(): void {
    this.sim?.stepSimulation?.(SIM_STEP_DT);
  }

  reset(): void {
    this.sim?.screens?.forEach((screen) => screen.reset?.());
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
  const timer = window.setInterval(() => {
    const status = bridge.refresh();
    onStatus(status);
    if (status === 'ready') {
      window.clearInterval(timer);
      return;
    }
    if (Date.now() - started > timeoutMs) {
      onStatus('unsupported');
      window.clearInterval(timer);
    }
  }, intervalMs);
  return () => window.clearInterval(timer);
}