'use client';

// ─── R1 Presentation Studio 4.0: Sandboxed Interactive Bundle Frame ───────────
// Renders self-contained interactive packages (e.g. bundled Three.js + GLB
// decks from `player/index.html`) strictly inside `<iframe sandbox="allow-scripts">`
// with zero `allow-same-origin`, zero network (`connect-src 'none'`), and
// nonce-checked postMessage asset delivery + chapter synchronization.

import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import type { AssetCategory, AssetRegistry } from '@/lib/presentations/v4/asset-registry';
import {
  BRIDGE_PROTOCOL_VERSION,
  SCENE_SANDBOX_FLAGS,
  buildSceneCspHeader,
  validateRuntimeBridgeMessage,
  type RuntimeBridgeMessage,
} from '@/lib/presentations/v4/r1pt-trust-and-sandbox';

export interface SandboxedInteractiveBundleFrameProps {
  playerHtml: string;
  bundleAssets: Readonly<Record<string, { assetId: string; category: AssetCategory }>>;
  registry: AssetRegistry;
  fontFaceCss?: string;
  slideIndex: number;
  reducedMotion: boolean;
  onChapterChange?: (index: number) => void;
  onRequestFullscreen?: () => void;
}

function createBridgeNonce(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.getRandomValues === 'function') {
    const bytes = new Uint8Array(16);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
  }
  return `r1bundle_${Math.random().toString(36).slice(2)}_${Date.now().toString(36)}`;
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

function injectHeadPreamble(html: string, preamble: string): string {
  const withoutExistingCsp = html.replace(
    /<meta\b[^>]*http-equiv\s*=\s*["']?Content-Security-Policy["']?[^>]*>/gi,
    '',
  );
  if (/<head\b[^>]*>/i.test(withoutExistingCsp)) {
    return withoutExistingCsp.replace(/<head\b[^>]*>/i, (match) => `${match}\n${preamble}`);
  }
  if (/<html\b[^>]*>/i.test(withoutExistingCsp)) {
    return withoutExistingCsp.replace(/<html\b[^>]*>/i, (match) => `${match}\n<head>\n${preamble}\n</head>`);
  }
  return `<!doctype html><html><head>${preamble}</head><body>${withoutExistingCsp}</body></html>`;
}

export function SandboxedInteractiveBundleFrame({
  playerHtml,
  bundleAssets,
  registry,
  fontFaceCss = '',
  slideIndex,
  reducedMotion,
  onChapterChange,
  onRequestFullscreen,
}: SandboxedInteractiveBundleFrameProps) {
  const reactId = useId().replace(/[^a-zA-Z0-9_-]/g, '');
  const [nonce] = useState(() => `r1_${reactId}_${createBridgeNonce()}`.slice(0, 80));
  const [sceneStatus, setSceneStatus] = useState<'loading' | 'ready' | 'error'>('loading');
  const [sceneError, setSceneError] = useState<string | null>(null);
  const iframeRef = useRef<HTMLIFrameElement | null>(null);
  const lastReportedChapterRef = useRef<number | null>(null);
  const assetsDeliveredForHtmlRef = useRef<string | null>(null);

  const cspHeader = useMemo(
    () => buildSceneCspHeader({ allowBlobMedia: true, allowWebglEval: false }),
    [],
  );

  const wrappedHtml = useMemo(() => {
    const safeProtocolJson = JSON.stringify(BRIDGE_PROTOCOL_VERSION);
    const safeNonceJson = JSON.stringify(nonce);
    const fontBlock = fontFaceCss
      ? `<style data-r1-embedded-fonts>${escapeCloseTag(fontFaceCss, 'style')}</style>`
      : '';
    const preamble = [
      `<meta http-equiv="Content-Security-Policy" content="${escapeHtmlAttr(cspHeader)}" />`,
      `<script>window.__R1_BRIDGE_PROTOCOL=${safeProtocolJson};window.__R1_BRIDGE_NONCE=${safeNonceJson};</script>`,
      fontBlock,
    ]
      .filter(Boolean)
      .join('\n');
    return injectHeadPreamble(playerHtml, preamble);
  }, [playerHtml, fontFaceCss, cspHeader, nonce]);

  useEffect(() => {
    const onMessage = (ev: MessageEvent) => {
      const iframeWin = iframeRef.current?.contentWindow;
      if (!iframeWin || ev.source !== iframeWin) return;
      const checked = validateRuntimeBridgeMessage(ev.data, nonce, 'r1-scene');
      if (!checked.ok) return;
      const msg: RuntimeBridgeMessage = checked.message;

      if (msg.type === 'scene:ready') {
        setSceneStatus('ready');
        setSceneError(null);
        if (assetsDeliveredForHtmlRef.current !== wrappedHtml) {
          assetsDeliveredForHtmlRef.current = wrappedHtml;
          for (const [assetKey, ref] of Object.entries(bundleAssets)) {
            const resolved = registry.resolveLocalRef(ref, { verifyHash: true });
            if (!resolved.ok) {
              setSceneStatus('error');
              setSceneError(resolved.message);
              continue;
            }
            const copy = new Uint8Array(resolved.bytes);
            iframeWin.postMessage(
              {
                protocol: BRIDGE_PROTOCOL_VERSION,
                nonce,
                source: 'r1-host',
                type: 'host:asset',
                assetKey,
                mimeType: resolved.record.mimeType,
                buffer: copy.buffer,
              },
              '*',
              [copy.buffer],
            );
          }
          iframeWin.postMessage(
            {
              protocol: BRIDGE_PROTOCOL_VERSION,
              nonce,
              source: 'r1-host',
              type: 'host:state',
              playing: true,
              reducedMotion,
            },
            '*',
          );
        }
      } else if (msg.type === 'scene:chapter') {
        lastReportedChapterRef.current = msg.index;
        onChapterChange?.(msg.index);
      } else if (msg.type === 'scene:fullscreen') {
        onRequestFullscreen?.();
      } else if (msg.type === 'scene:error') {
        setSceneStatus('error');
        setSceneError(msg.message);
      }
    };

    window.addEventListener('message', onMessage);
    return () => window.removeEventListener('message', onMessage);
  }, [nonce, bundleAssets, registry, wrappedHtml, reducedMotion, onChapterChange, onRequestFullscreen]);

  useEffect(() => {
    const iframeWin = iframeRef.current?.contentWindow;
    if (!iframeWin || sceneStatus === 'loading') return;
    if (lastReportedChapterRef.current === slideIndex) {
      lastReportedChapterRef.current = null;
      return;
    }
    iframeWin.postMessage(
      {
        protocol: BRIDGE_PROTOCOL_VERSION,
        nonce,
        source: 'r1-host',
        type: 'host:seek',
        timeMs: slideIndex * 1000,
        slideIndex,
      },
      '*',
    );
  }, [nonce, sceneStatus, slideIndex]);

  useEffect(() => {
    const iframeWin = iframeRef.current?.contentWindow;
    if (!iframeWin || sceneStatus === 'loading') return;
    iframeWin.postMessage(
      {
        protocol: BRIDGE_PROTOCOL_VERSION,
        nonce,
        source: 'r1-host',
        type: 'host:state',
        playing: true,
        reducedMotion,
      },
      '*',
    );
  }, [nonce, sceneStatus, reducedMotion]);

  return (
    <div
      data-testid="r1pt-interactive-bundle-frame"
      data-scene-status={sceneStatus}
      style={{
        position: 'relative',
        width: '100%',
        height: '100%',
        overflow: 'hidden',
      }}
    >
      <iframe
        ref={iframeRef}
        title="Interactive Presentation Package"
        sandbox={SCENE_SANDBOX_FLAGS}
        referrerPolicy="no-referrer"
        srcDoc={wrappedHtml}
        data-testid="r1pt-interactive-bundle-iframe"
        style={{
          width: '100%',
          height: '100%',
          border: 0,
          display: 'block',
          background: '#07090b',
        }}
      />
      {sceneError ? (
        <div
          data-testid="r1pt-scene-error"
          role="status"
          style={{
            position: 'absolute',
            left: 12,
            bottom: 12,
            padding: '6px 10px',
            borderRadius: 6,
            fontSize: 11,
            background: 'rgba(127,29,29,0.92)',
            color: '#fef2f2',
            zIndex: 10,
          }}
        >
          Sandboxed scene warning: {sceneError}
        </div>
      ) : null}
    </div>
  );
}
