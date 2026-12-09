'use client';

// ─── R1 Presentation Studio 4.0: Sandboxed Scene Iframe Renderer ──────────────
// Executes untrusted `.r1pt` HyperFrames / HTML scenes strictly inside an
// opaque-origin `<iframe sandbox="allow-scripts" srcDoc={...}>` with zero
// `allow-same-origin`, zero network (`connect-src 'none'`), and nonce-checked
// postMessage synchronization.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import { STAGE_BASELINE_CLASS, STAGE_BASELINE_CSS } from '@/lib/presentations/stage-baseline';
import {
  BRIDGE_PROTOCOL_VERSION,
  SCENE_SANDBOX_FLAGS,
  buildSceneCspHeader,
  validateRuntimeBridgeMessage,
  type RuntimeBridgeMessage,
} from '@/lib/presentations/v4/r1pt-trust-and-sandbox';

export interface SandboxedSceneFrameProps {
  compositionId: string;
  html: string;
  css?: string;
  js?: string;
  durationMs: number;
  width: number;
  height: number;
  left?: number;
  top?: number;
  scale?: number;
  slideTimeMs: number;
  fragmentIndex?: number;
  playing: boolean;
  reducedMotion: boolean;
  fontFaceCss?: string;
  themeCss?: string;
  /** Scope class expected by sanitized slide.source / el.code CSS (e.g. `r1s-<id>` or `r1cc-<id>`). */
  scopeClass?: string;
  /** Inject shared `STAGE_BASELINE_CSS` + apply `.r1-stage` class on `#r1-scene-root` (default true). */
  includeStageBaseline?: boolean;
  /** Slide/element text direction (`ltr` | `rtl`). */
  dir?: 'ltr' | 'rtl';
  /** Optional slide background fill/image applied to `#r1-scene-root` for full-slide scenes. */
  stageBackground?: string;
  /** Theme & diagram CSS custom properties (`--r1-*`) applied to `:root, .r1-stage`. */
  cssVars?: Record<string, string>;
  onHotspot?: (targetSlideId?: string) => void;
}

function createBridgeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `r1nonce_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
}

function escapeCloseTag(source: string, tagName: string): string {
  return source.replace(new RegExp(`<\\/${tagName}`, 'gi'), `<\\/${tagName}`);
}

function escapeHtmlAttr(value: string): string {
  return value
    .replace(/&/g, '&amp;')
    .replace(/"/g, '&quot;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;');
}

const CSS_VALUE_FORBIDDEN_RE = /[{}]|<\/style|(?:javascript|vbscript):|expression\s*\(|@import\b|\bhttps?:\/\/|\/\/[a-z0-9.-]/i;
const SAFE_DATA_URI_SEMICOLON_RE = /data:(?:image\/(?:png|jpeg|jpg|gif|webp|avif)|font\/(?:woff2?|ttf|otf));base64,/gi;

function isSafeCssDeclValue(value: string | undefined): value is string {
  if (typeof value !== 'string') return false;
  const trimmed = value.trim();
  if (!trimmed || CSS_VALUE_FORBIDDEN_RE.test(trimmed)) return false;
  return !trimmed.replace(SAFE_DATA_URI_SEMICOLON_RE, '').includes(';');
}

function buildSafeCssVarsBlock(cssVars?: Record<string, string>): string {
  if (!cssVars) return '';
  const entries = Object.entries(cssVars)
    .filter(([k, v]) => /^--[A-Za-z0-9_-]+$/.test(k) && isSafeCssDeclValue(v))
    .map(([k, v]) => `  ${k}: ${v.trim()};`);
  if (entries.length === 0) return '';
  return `:root, #r1-scene-root, .r1-stage {\n${entries.join('\n')}\n}`;
}

export function SandboxedSceneFrame({
  compositionId,
  html,
  css = '',
  js = '',
  durationMs,
  width,
  height,
  left = 0,
  top = 0,
  scale = 1,
  slideTimeMs,
  fragmentIndex,
  playing,
  reducedMotion,
  fontFaceCss = '',
  themeCss = '',
  scopeClass,
  includeStageBaseline = true,
  dir = 'ltr',
  stageBackground,
  cssVars,
  onHotspot,
}: SandboxedSceneFrameProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [nonce] = useState(() => `r1_${reactId}_${createBridgeNonce()}`.slice(0, 80));
  const [sceneStatus, setSceneStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sceneError, setSceneError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);

  const cspHeader = useMemo(
    () => buildSceneCspHeader({ allowBlobMedia: true, allowWebglEval: false }),
    [],
  );

  const safeDir = dir === 'rtl' ? 'rtl' : 'ltr';
  const cleanScopeClass = scopeClass ? scopeClass.trim().replace(/[^A-Za-z0-9_-]/g, '') : '';
  const rootClasses = [includeStageBaseline ? STAGE_BASELINE_CLASS : '', cleanScopeClass]
    .filter(Boolean)
    .join(' ');

  const srcDoc = useMemo(() => {
    const safeNonceJson = JSON.stringify(nonce);
    const safeCompIdJson = JSON.stringify(compositionId);
    const safeDurationJson = JSON.stringify(durationMs);
    const cssVarsBlock = buildSafeCssVarsBlock(cssVars);
    const baselineBlock = includeStageBaseline ? STAGE_BASELINE_CSS : '';
    const safeStageBg = isSafeCssDeclValue(stageBackground)
      ? `#r1-scene-root { background: ${stageBackground.trim()}; }`
      : '';
    // Authored scene CSS comes last so explicit author selectors override theme defaults.
    const combinedCss = escapeCloseTag(
      [fontFaceCss, cssVarsBlock, baselineBlock, themeCss, safeStageBg, css]
        .filter(Boolean)
        .join('\n\n'),
      'style',
    );
    const safeUserJs = escapeCloseTag(js, 'script');

    return `<!doctype html>
<html dir="${safeDir}" style="color-scheme: normal;">
<head>
<meta charset="utf-8" />
<meta name="color-scheme" content="normal" />
<meta http-equiv="Content-Security-Policy" content="${escapeHtmlAttr(cspHeader)}" />
<style>
html, body {
  margin: 0;
  padding: 0;
  width: 100%;
  height: 100%;
  overflow: hidden;
  background: transparent;
  color-scheme: normal;
}
#r1-scene-root {
  position: relative;
  width: 100%;
  height: 100%;
  overflow: hidden;
}
*, *::before, *::after { box-sizing: border-box; }
${combinedCss}
</style>
</head>
<body>
<div id="r1-scene-root"${rootClasses ? ` class="${escapeHtmlAttr(rootClasses)}"` : ''} data-r1-slide-root="true" data-rtl="${safeDir === 'rtl' ? 'true' : 'false'}" data-composition-id="${escapeHtmlAttr(compositionId)}">${html}</div>
<script>
(function() {
  var BRIDGE_PROTOCOL = ${JSON.stringify(BRIDGE_PROTOCOL_VERSION)};
  var NONCE = ${safeNonceJson};
  var COMP_ID = ${safeCompIdJson};
  var DURATION_MS = ${safeDurationJson};

  function postToHost(msg) {
    try {
      window.parent.postMessage(Object.assign({
        protocol: BRIDGE_PROTOCOL,
        nonce: NONCE,
        source: 'r1-scene'
      }, msg), '*');
    } catch (e) {}
  }

  function applySeek(timeMs) {
    try {
      var timeSec = Math.max(0, Number(timeMs) || 0) / 1000;
      if (window.__timelines && window.__timelines[COMP_ID] && typeof window.__timelines[COMP_ID].seek === 'function') {
        window.__timelines[COMP_ID].seek(timeSec);
      }
      var clips = document.querySelectorAll('.clip[data-start]');
      for (var i = 0; i < clips.length; i += 1) {
        var el = clips[i];
        var st = parseFloat(el.getAttribute('data-start') || '0') || 0;
        var dur = parseFloat(el.getAttribute('data-duration') || '999999') || 999999;
        var active = timeSec >= st && timeSec <= st + dur;
        el.setAttribute('data-r1-clip-active', active ? 'true' : 'false');
      }
      document.documentElement.dispatchEvent(new CustomEvent('hf-seek', {
        bubbles: true,
        detail: { timeSec: timeSec, timeMs: timeMs, frame: Math.round(timeSec * 30) }
      }));
    } catch (e) {}
  }

  window.addEventListener('message', function(ev) {
    var d = ev && ev.data;
    if (!d || typeof d !== 'object') return;
    if (d.protocol !== BRIDGE_PROTOCOL || d.nonce !== NONCE || d.source !== 'r1-host') return;
    if (d.type === 'host:seek') {
      applySeek(d.timeMs);
    } else if (d.type === 'host:state') {
      document.documentElement.setAttribute('data-r1-playing', d.playing ? 'true' : 'false');
      document.documentElement.setAttribute('data-r1-reduced-motion', d.reducedMotion ? 'true' : 'false');
    }
  });

  window.addEventListener('error', function(err) {
    postToHost({
      type: 'scene:error',
      code: 'runtime_error',
      message: String(err && err.message ? err.message : 'Scene script error').slice(0, 280)
    });
  });

  try {
    ${safeUserJs}
    postToHost({
      type: 'scene:ready',
      compositionId: COMP_ID,
      durationMs: DURATION_MS
    });
  } catch (err) {
    postToHost({
      type: 'scene:error',
      code: 'scene_init_failed',
      message: String(err && err.message ? err.message : 'Scene execution error').slice(0, 280)
    });
  }
})();
</script>
</body>
</html>`;
  }, [compositionId, html, css, js, durationMs, fontFaceCss, themeCss, cspHeader, nonce, safeDir, rootClasses, cssVars, includeStageBaseline, stageBackground]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      if (!iframeRef.current || ev.source !== iframeRef.current.contentWindow) return;
      const checked = validateRuntimeBridgeMessage(ev.data, nonce, 'r1-scene');
      if (!checked.ok) return;
      const msg: RuntimeBridgeMessage = checked.message;
      if (msg.type === 'scene:ready') {
        setSceneStatus('ready');
        setSceneError(null);
      } else if (msg.type === 'scene:error') {
        setSceneStatus('error');
        setSceneError(msg.message);
      } else if (msg.type === 'scene:hotspot') {
        onHotspot?.(msg.targetSlideId);
      }
    };
    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [nonce, onHotspot]);

  useEffect(() => {
    const win = iframeRef.current?.contentWindow;
    if (!win) return;
    const seekMsg: RuntimeBridgeMessage = {
      protocol: BRIDGE_PROTOCOL_VERSION,
      nonce,
      source: 'r1-host',
      type: 'host:seek',
      timeMs: slideTimeMs,
      ...(typeof fragmentIndex === 'number' ? { fragmentIndex } : {}),
    };
    const stateMsg: RuntimeBridgeMessage = {
      protocol: BRIDGE_PROTOCOL_VERSION,
      nonce,
      source: 'r1-host',
      type: 'host:state',
      playing,
      reducedMotion,
    };
    win.postMessage(seekMsg, '*');
    win.postMessage(stateMsg, '*');
  }, [nonce, sceneStatus, slideTimeMs, fragmentIndex, playing, reducedMotion]);

  return (
    <div
      data-testid="r1pt-sandboxed-scene"
      data-scene-status={sceneStatus}
      style={{
        position: 'absolute',
        left,
        top,
        width,
        height,
        transformOrigin: 'top left',
        transform: scale !== 1 ? `scale(${scale})` : undefined,
        overflow: 'hidden',
      }}
    >
      <iframe
        ref={iframeRef}
        title={`Sandboxed Scene (${compositionId})`}
        sandbox={SCENE_SANDBOX_FLAGS}
        referrerPolicy="no-referrer"
        srcDoc={srcDoc}
        data-testid="r1pt-scene-iframe"
        style={{
          width: '100%',
          height: '100%',
          border: 0,
          display: 'block',
          background: 'transparent',
          colorScheme: 'normal',
        }}
      />
      {sceneError ? (
        <div
          data-testid="r1pt-scene-error"
          role="status"
          style={{
            position: 'absolute',
            left: 8,
            bottom: 8,
            padding: '4px 8px',
            borderRadius: 6,
            fontSize: 11,
            background: 'rgba(127,29,29,0.9)',
            color: '#fef2f2',
          }}
        >
          Sandboxed scene warning: {sceneError}
        </div>
      ) : null}
    </div>
  );
}
