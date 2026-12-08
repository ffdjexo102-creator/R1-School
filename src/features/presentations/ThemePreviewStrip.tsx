'use client';

// ─── R1 Presentation Studio 4.0: Theme Preview Strip UI Component ───────────
// Renders a compiled ThemeSpecV4 across all 5 canonical preview archetypes
// (Title, Content, Image-Heavy, Data/Chart, Section Divider) by reusing
// existing `SlideScene` and `ScaledSlide` primitives without modifying Studio.

import React, { useMemo } from 'react';
import { SlideScene } from '@/features/presentations/ide/SlideScene';
import { buildThemePreviewDeck } from '@/lib/presentations/v4/theme-preview';
import type { CompiledThemeSystem } from '@/lib/presentations/v4/theme-stage';

export interface ThemePreviewStripProps {
  compiled: CompiledThemeSystem;
  className?: string;
}

export function ThemePreviewStrip({ compiled, className }: ThemePreviewStripProps) {
  const { v3PreviewDeck, slideKinds } = useMemo(
    () => buildThemePreviewDeck(compiled),
    [compiled],
  );

  return (
    <section
      data-testid="r1-theme-preview-strip"
      data-theme-id={compiled.metadata.id}
      data-wcag-passed={String(compiled.contrast.passed)}
      className={className}
      style={compiled.cssCustomProperties as React.CSSProperties}
    >
      <style>{compiled.stylesheetText}</style>
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          marginBottom: 12,
          gap: 12,
        }}
      >
        <div>
          <strong>{compiled.spec.name}</strong>{' '}
          <span>
            ({compiled.metadata.variant}, {compiled.metadata.colorMode},{' '}
            {compiled.layout.stageWidth}×{compiled.layout.stageHeight})
          </span>
        </div>
        <span data-testid="r1-theme-contrast-status">
          WCAG 2.2 AA: {compiled.contrast.passed ? 'PASS' : 'FAIL'} (
          {compiled.contrast.summary.passed}/{compiled.contrast.summary.total})
        </span>
      </header>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: 'repeat(auto-fit, minmax(260px, 1fr))',
          gap: 16,
        }}
      >
        {v3PreviewDeck.slides.map((slide) => (
          <div
            key={slide.id}
            data-testid={`theme-preview-card-${slideKinds[slide.id] ?? 'content'}`}
            data-preview-kind={slideKinds[slide.id] ?? 'content'}
          >
            <SlideScene slide={slide} theme={v3PreviewDeck.theme} />
          </div>
        ))}
      </div>
    </section>
  );
}
