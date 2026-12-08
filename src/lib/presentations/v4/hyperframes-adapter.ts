// ─── R1 Presentation Studio 4.0: HyperFrames Scene Orchestration Adapter ─────
// Clean adapter boundary bridging R1's Presentation IR v4 / Timeline Engine
// with HyperFrames composition semantics (`data-composition-id`, `.clip`
// `data-start`/`data-duration`, seekable `window.__timelines`, `hf-seek` events,
// and Phase 1 nonce-verified iframe bridge messages).
//
// Environment Honesty: `@hyperframes/core` / `@hyperframes/player` packages are
// NOT installed in this repository. This module provides the complete adapter
// contract, DOM clip orchestrator, and pluggable ExternalHyperFramesEngine hook
// without inventing private HyperFrames APIs or adding unvetted dependencies.

import { checkCustomJs } from '../custom-code';
import type { SceneDefinition } from './ir';
import {
  BRIDGE_PROTOCOL_VERSION,
  FORBIDDEN_SANDBOX_FLAGS,
  validateRuntimeBridgeMessage,
  type RuntimeBridgeMessage,
} from './r1pt-trust-and-sandbox';
import {
  computeSubCompositionScale,
  type StageConfigV4,
  type SubCompositionScale,
} from './theme-stage';

// ─── Environment Status ───────────────────────────────────────────────────────

export const HYPERFRAMES_ENVIRONMENT_STATUS = {
  packageInstalled: false as const,
  installedPackages: [] as readonly string[],
  mode: 'native-adapter-contract' as const,
  supportedContracts: [
    'data-composition-id',
    'clip-start-duration',
    'hf-seek-event',
    'window-timelines-hook',
    'r1-nonce-bridge',
  ] as const,
} as const;

// ─── Scene Adapter Contracts ──────────────────────────────────────────────────

export type SceneLifecycleState =
  | 'registered'
  | 'mounted'
  | 'active'
  | 'paused'
  | 'ended'
  | 'disposed';

export interface HyperFramesSeekDetail {
  readonly sceneId: string;
  readonly compositionId: string;
  readonly slideTimeMs: number;
  readonly localTimeMs: number;
  readonly timeSec: number;
  readonly frame: number;
  readonly fps: number;
  readonly progress: number;
  readonly active: boolean;
}

export interface ExternalHyperFramesEngine {
  mount?: (container: HTMLElement, meta: { compositionId: string; fps: number; durationMs: number }) => void;
  seek: (timeSec: number) => void;
  setPlaying?: (playing: boolean) => void;
  dispose?: () => void;
}

export interface HyperFramesBridgeCallbacks {
  onReady?: (msg: Extract<RuntimeBridgeMessage, { type: 'scene:ready' }>) => void;
  onHotspot?: (msg: Extract<RuntimeBridgeMessage, { type: 'scene:hotspot' }>) => void;
  onError?: (msg: Extract<RuntimeBridgeMessage, { type: 'scene:error' }>) => void;
  onRejectedMessage?: (reason: string) => void;
}

export type HyperFramesSceneMountTarget =
  | {
      kind: 'dom';
      container: HTMLElement;
      targetWindow?: Window;
    }
  | {
      kind: 'iframe';
      iframe: HTMLIFrameElement;
      sessionNonce: string;
      targetOrigin?: string;
      eventWindow?: Window;
      callbacks?: HyperFramesBridgeCallbacks;
    };

export interface RegisteredSceneRecord {
  readonly scene: SceneDefinition;
  readonly sceneId: string;
  readonly compositionId: string;
  readonly startMs: number;
  readonly endMs: number;
  readonly durationMs: number;
  readonly fps: number;
  readonly subScale: SubCompositionScale;
  lifecycle: SceneLifecycleState;
  lastSeek: HyperFramesSeekDetail | null;
}

export interface SceneOrchestratorAdapter {
  registerScene(
    scene: SceneDefinition,
    hostStage: Pick<StageConfigV4, 'width' | 'height'>,
    options?: { startMs?: number; endMs?: number },
  ): RegisteredSceneRecord;
  mountScene(sceneId: string, target: HyperFramesSceneMountTarget): void;
  seekScene(sceneId: string, slideTimeMs: number): HyperFramesSeekDetail | null;
  setScenePlaying(sceneId: string, playing: boolean, reducedMotion?: boolean): void;
  unmountScene(sceneId: string): void;
  unregisterScene(sceneId: string): void;
  getSceneRecord(sceneId: string): RegisteredSceneRecord | undefined;
  listScenes(): RegisteredSceneRecord[];
  disposeAll(): void;
}

// ─── Scene HTML/CSS Safety Guard (Phase 1 Boundary) ───────────────────────────

const HF_FORBIDDEN_HTML_RE =
  /<\s*(script|iframe|object|embed|applet|base|meta|link|form|portal|frame|frameset)\b|\son[a-z0-9_-]+\s*=|(?:javascript|vbscript):|data:text\/html|(?:src|href|xlink:href|poster)\s*=\s*["']\s*(?:https?:|\/\/)/i;

const HF_FORBIDDEN_CSS_RE =
  /@import\b|expression\s*\(|javascript:|url\s*\(\s*["']?\s*(?:https?:|\/\/)/i;

export function isSafeHyperFramesSceneSource(source: {
  html: string;
  css: string;
  js: string;
}): { ok: boolean; errors: string[] } {
  const errors: string[] = [];
  if (HF_FORBIDDEN_HTML_RE.test(source.html)) {
    errors.push('HyperFrames scene HTML contains forbidden executable, handler, or external URL constructs.');
  }
  if (HF_FORBIDDEN_CSS_RE.test(source.css)) {
    errors.push('HyperFrames scene CSS contains forbidden @import, expression(), or external url() constructs.');
  }
  if (source.js.trim().length > 0) {
    const jsCheck = checkCustomJs(source.js);
    if (!jsCheck.ok) errors.push(...jsCheck.errors);
  }
  return { ok: errors.length === 0, errors };
}

// ─── Internal Helpers ─────────────────────────────────────────────────────────

interface MountedTargetState {
  target: HyperFramesSceneMountTarget;
  cleanupListener?: () => void;
}

type TimelinesRegistry = Record<string, { seek?: (sec: number) => void }>;

function readWindowTimelines(win: Window | undefined): TimelinesRegistry | undefined {
  if (!win) return undefined;
  const candidate = win as unknown as { __timelines?: TimelinesRegistry };
  return candidate.__timelines;
}

function updateClipElements(container: HTMLElement, timeSec: number): void {
  const clips = container.querySelectorAll<HTMLElement>('.clip[data-start]');
  clips.forEach((clip) => {
    const startSec = Number(clip.getAttribute('data-start') ?? '0');
    const rawDuration = clip.getAttribute('data-duration');
    const durationSec = rawDuration !== null ? Number(rawDuration) : Number.POSITIVE_INFINITY;
    if (!Number.isFinite(startSec) || startSec < 0) return;

    const endSec =
      Number.isFinite(durationSec) && durationSec >= 0
        ? startSec + durationSec
        : Number.POSITIVE_INFINITY;
    const isActive = timeSec >= startSec && timeSec < endSec;

    clip.setAttribute('data-hf-active', isActive ? 'true' : 'false');
    clip.style.visibility = isActive ? 'visible' : 'hidden';
  });
}

function assertSafeIframeSandbox(iframe: HTMLIFrameElement): void {
  const sandboxAttr = (iframe.getAttribute('sandbox') ?? '').toLowerCase();
  for (const forbidden of FORBIDDEN_SANDBOX_FLAGS) {
    if (sandboxAttr.includes(forbidden)) {
      throw new Error(
        `Unsafe iframe sandbox attribute contains forbidden flag "${forbidden}".`,
      );
    }
  }
}

function clamp(n: number, lo: number, hi: number): number {
  return Math.max(lo, Math.min(hi, n));
}

function sanitizeVarKey(k: string): string {
  return k.replace(/[^a-zA-Z0-9_-]/g, '-');
}

// ─── Adapter Implementation ───────────────────────────────────────────────────

export interface HyperFramesSceneAdapterOptions {
  externalEngine?: ExternalHyperFramesEngine;
}

export class HyperFramesSceneAdapter implements SceneOrchestratorAdapter {
  private readonly records = new Map<string, RegisteredSceneRecord>();
  private readonly targets = new Map<string, MountedTargetState>();
  private readonly externalEngine?: ExternalHyperFramesEngine;
  private disposed = false;

  constructor(options: HyperFramesSceneAdapterOptions = {}) {
    this.externalEngine = options.externalEngine;
  }

  registerScene(
    scene: SceneDefinition,
    hostStage: Pick<StageConfigV4, 'width' | 'height'>,
    options: { startMs?: number; endMs?: number } = {},
  ): RegisteredSceneRecord {
    this.disposed = false;
    const startMs = Math.max(0, options.startMs ?? 0);
    const sceneDur = scene.durationMs > 0 ? scene.durationMs : 5000;
    const endMs = Math.max(startMs, options.endMs ?? startMs + sceneDur);
    const durationMs = Math.max(0, endMs - startMs);
    const compositionId = scene.compositionId ?? scene.sceneId;
    const subScale = computeSubCompositionScale(hostStage, scene.stageWidth, scene.stageHeight);

    const record: RegisteredSceneRecord = {
      scene,
      sceneId: scene.sceneId,
      compositionId,
      startMs,
      endMs,
      durationMs,
      fps: scene.fps > 0 ? scene.fps : 30,
      subScale,
      lifecycle: 'registered',
      lastSeek: null,
    };
    this.records.set(scene.sceneId, record);
    return record;
  }

  mountScene(sceneId: string, target: HyperFramesSceneMountTarget): void {
    const rec = this.records.get(sceneId);
    if (!rec) {
      throw new Error(`Cannot mount unregistered scene "${sceneId}".`);
    }

    this.unmountScene(sceneId);

    if (target.kind === 'dom') {
      const { container } = target;
      container.setAttribute('data-composition-id', rec.compositionId);
      container.setAttribute('data-scene-id', rec.sceneId);
      container.setAttribute('data-stage-width', String(rec.scene.stageWidth));
      container.setAttribute('data-stage-height', String(rec.scene.stageHeight));

      if (rec.scene.variables) {
        for (const [k, v] of Object.entries(rec.scene.variables)) {
          container.style.setProperty(`--hf-var-${sanitizeVarKey(k)}`, String(v));
        }
      }

      this.externalEngine?.mount?.(container, {
        compositionId: rec.compositionId,
        fps: rec.fps,
        durationMs: rec.durationMs,
      });

      this.targets.set(sceneId, { target });
      rec.lifecycle = 'mounted';
      return;
    }

    assertSafeIframeSandbox(target.iframe);
    const listenWindow =
      target.eventWindow ?? (typeof window !== 'undefined' ? window : undefined);
    let cleanupListener: (() => void) | undefined;

    if (listenWindow) {
      const onMessage = (evt: MessageEvent) => {
        if (target.iframe.contentWindow && evt.source !== target.iframe.contentWindow) {
          return;
        }
        const check = validateRuntimeBridgeMessage(
          evt.data,
          target.sessionNonce,
          'r1-scene',
        );
        if (!check.ok) {
          target.callbacks?.onRejectedMessage?.(check.error);
          return;
        }
        const msg = check.message;
        if (msg.type === 'scene:ready') {
          target.callbacks?.onReady?.(msg);
        } else if (msg.type === 'scene:hotspot') {
          target.callbacks?.onHotspot?.(msg);
        } else if (msg.type === 'scene:error') {
          target.callbacks?.onError?.(msg);
        }
      };

      listenWindow.addEventListener('message', onMessage);
      cleanupListener = () => listenWindow.removeEventListener('message', onMessage);
    }

    this.targets.set(sceneId, { target, cleanupListener });
    rec.lifecycle = 'mounted';
  }

  seekScene(sceneId: string, slideTimeMs: number): HyperFramesSeekDetail | null {
    if (this.disposed) return null;
    const rec = this.records.get(sceneId);
    if (!rec) return null;

    const rawSlideMs = Number.isFinite(slideTimeMs) ? slideTimeMs : 0;
    const active = rawSlideMs >= rec.startMs && rawSlideMs <= rec.endMs;
    const localTimeMs = clamp(rawSlideMs - rec.startMs, 0, rec.durationMs);
    const timeSec = Math.round((localTimeMs / 1000) * 1_000_000) / 1_000_000;
    const frame = Math.floor(timeSec * rec.fps);
    const progress = rec.durationMs > 0 ? clamp(localTimeMs / rec.durationMs, 0, 1) : 1;

    const detail: HyperFramesSeekDetail = {
      sceneId: rec.sceneId,
      compositionId: rec.compositionId,
      slideTimeMs: rawSlideMs,
      localTimeMs,
      timeSec,
      frame,
      fps: rec.fps,
      progress,
      active,
    };

    rec.lastSeek = detail;
    if (rec.lifecycle !== 'paused') {
      rec.lifecycle = rawSlideMs > rec.endMs ? 'ended' : active ? 'active' : 'mounted';
    }

    const mounted = this.targets.get(sceneId);
    if (mounted) {
      if (mounted.target.kind === 'dom') {
        const { container, targetWindow } = mounted.target;
        updateClipElements(container, timeSec);

        const win =
          targetWindow ??
          container.ownerDocument?.defaultView ??
          (typeof window !== 'undefined' ? window : undefined);
        const timelineHandle = readWindowTimelines(win)?.[rec.compositionId];
        timelineHandle?.seek?.(timeSec);

        const EventCtor =
          (win as unknown as { CustomEvent?: typeof CustomEvent } | undefined)?.CustomEvent ??
          (typeof CustomEvent !== 'undefined' ? CustomEvent : null);
        if (EventCtor) {
          container.dispatchEvent(new EventCtor('hf-seek', { detail, bubbles: true }));
        }
      } else {
        const msg: RuntimeBridgeMessage = {
          protocol: BRIDGE_PROTOCOL_VERSION,
          nonce: mounted.target.sessionNonce,
          source: 'r1-host',
          type: 'host:seek',
          timeMs: localTimeMs,
        };
        mounted.target.iframe.contentWindow?.postMessage(
          msg,
          mounted.target.targetOrigin ?? '*',
        );
      }
    }

    this.externalEngine?.seek(timeSec);
    return detail;
  }

  setScenePlaying(sceneId: string, playing: boolean, reducedMotion = false): void {
    const rec = this.records.get(sceneId);
    if (!rec || rec.lifecycle === 'disposed') return;

    rec.lifecycle = playing ? 'active' : 'paused';
    this.externalEngine?.setPlaying?.(playing);

    const mounted = this.targets.get(sceneId);
    if (mounted && mounted.target.kind === 'iframe') {
      const msg: RuntimeBridgeMessage = {
        protocol: BRIDGE_PROTOCOL_VERSION,
        nonce: mounted.target.sessionNonce,
        source: 'r1-host',
        type: 'host:state',
        playing,
        reducedMotion,
      };
      mounted.target.iframe.contentWindow?.postMessage(
        msg,
        mounted.target.targetOrigin ?? '*',
      );
    }
  }

  syncSlideFrame(
    sceneId: string,
    slideTimeMs: number,
    playing: boolean,
    reducedMotion = false,
  ): HyperFramesSeekDetail | null {
    const rec = this.records.get(sceneId);
    if (!rec) return null;
    this.setScenePlaying(sceneId, playing, reducedMotion);
    return this.seekScene(sceneId, slideTimeMs);
  }

  unmountScene(sceneId: string): void {
    const mounted = this.targets.get(sceneId);
    if (!mounted) return;
    mounted.cleanupListener?.();
    this.targets.delete(sceneId);
    const rec = this.records.get(sceneId);
    if (rec && rec.lifecycle !== 'disposed') {
      rec.lifecycle = 'registered';
    }
  }

  unregisterScene(sceneId: string): void {
    this.unmountScene(sceneId);
    const rec = this.records.get(sceneId);
    if (rec) {
      rec.lifecycle = 'disposed';
      this.records.delete(sceneId);
    }
  }

  getSceneRecord(sceneId: string): RegisteredSceneRecord | undefined {
    return this.records.get(sceneId);
  }

  listScenes(): RegisteredSceneRecord[] {
    return Array.from(this.records.values());
  }

  disposeAll(): void {
    for (const sceneId of Array.from(this.targets.keys())) {
      this.unmountScene(sceneId);
    }
    for (const rec of this.records.values()) {
      rec.lifecycle = 'disposed';
    }
    this.records.clear();
    this.externalEngine?.dispose?.();
    this.disposed = true;
  }
}
