'use client';

import React, { useEffect, useRef } from 'react';
import { ShieldCheck, ShieldAlert } from 'lucide-react';
import { createR1Player, type BrowserLoadedR1ptPackage } from '@r1/web-play';

export interface EngineV321KeyTrustMeta {
  trustLevel: 'official-r1' | 'institution' | 'user-pinned';
  label: string;
}

export interface EngineV321StageProps {
  pkg: BrowserLoadedR1ptPackage;
  keyTrustMeta?: Readonly<Record<string, EngineV321KeyTrustMeta>>;
  reducedMotion: boolean;
  onToggleReducedMotion: (next: boolean) => void;
  onClose?: () => void;
}

/**
 * Thin React host mounting the isolated `@r1/player` v3.2.1 runtime.
 * Never duplicates player rendering logic; disposes all Blob URLs and ECharts cleanly on unmount.
 */
export function EngineV321Stage({
  pkg,
  keyTrustMeta,
  reducedMotion,
  onToggleReducedMotion,
  onClose,
}: EngineV321StageProps) {
  const hostRef = useRef<HTMLDivElement | null>(null);
  const playerRef = useRef<ReturnType<typeof createR1Player> | null>(null);

  useEffect(() => {
    const container = hostRef.current;
    if (!container) return;

    const player = createR1Player({
      container,
      deck: pkg.deck,
      tokens: pkg.tokens,
      assets: pkg.assets,
      fontsBaseUrl: '/fonts',
      reducedMotion,
      showControls: true,
    });
    playerRef.current = player;

    return () => {
      player.destroy();
      playerRef.current = null;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps -- reducedMotion updates live below
  }, [pkg]);

  useEffect(() => {
    playerRef.current?.setReducedMotion(reducedMotion);
  }, [reducedMotion]);

  const isVerified = pkg.authenticity.status === 'VERIFIED_OFFICIAL';
  const matchedMeta =
    pkg.authenticity.status === 'VERIFIED_OFFICIAL'
      ? keyTrustMeta?.[pkg.authenticity.keyId]
      : undefined;
  const trustLabel =
    pkg.authenticity.status !== 'VERIFIED_OFFICIAL'
      ? 'Unsigned Local Package (SHA-256 Verified)'
      : matchedMeta?.trustLevel === 'official-r1'
        ? `Verified Official: ${matchedMeta.label} (${pkg.authenticity.keyId})`
        : matchedMeta?.trustLevel === 'institution'
          ? `Verified Institution: ${matchedMeta.label} (${pkg.authenticity.keyId})`
          : matchedMeta?.trustLevel === 'user-pinned'
            ? `Verified Local Pin: ${matchedMeta.label} (${pkg.authenticity.keyId})`
            : `Verified Official (${pkg.authenticity.keyId})`;

  return (
    <section
      data-testid="r1pt-engine-v321-player"
      style={{
        display: 'flex',
        flexDirection: 'column',
        gap: 12,
        width: '100%',
        minHeight: '72vh',
      }}
    >
      <div
        className="r1p-meta-strip"
        style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: 10,
        }}
      >
        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span
            data-testid="r1pt-v321-trust-badge"
            data-trust-level={isVerified ? matchedMeta?.trustLevel ?? 'official-r1' : 'unsigned'}
            className={isVerified ? 'r1p-badge r1p-badge--verified' : 'r1p-badge r1p-badge--unsigned'}
            style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}
          >
            {isVerified ? <ShieldCheck size={14} aria-hidden="true" /> : <ShieldAlert size={14} aria-hidden="true" />}
            {trustLabel}
          </span>
          <span style={{ fontSize: 12, color: '#a6b1ac' }}>
            Engine v{pkg.manifest.schemaVersion} · {pkg.deck.slides.length} slides · digest{' '}
            {pkg.manifestSha256.slice(0, 12)}
          </span>
        </div>

        <div style={{ display: 'inline-flex', alignItems: 'center', gap: 10 }}>
          <label
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: 6,
              fontSize: 12,
              cursor: 'pointer',
              userSelect: 'none',
            }}
          >
            <input
              type="checkbox"
              checked={reducedMotion}
              onChange={(e) => onToggleReducedMotion(e.target.checked)}
              data-testid="r1pt-v321-reduced-motion"
            />
            Reduced Motion
          </label>
          {onClose ? (
            <button
              type="button"
              onClick={onClose}
              className="r1p-btn"
              data-testid="r1pt-v321-close"
            >
              Close Deck
            </button>
          ) : null}
        </div>
      </div>

      <div
        ref={hostRef}
        style={{
          flex: '1 1 auto',
          minHeight: 540,
          width: '100%',
          borderRadius: 12,
          overflow: 'hidden',
        }}
      />
    </section>
  );
}
