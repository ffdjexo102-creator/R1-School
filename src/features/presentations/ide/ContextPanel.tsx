// ─── R1 Presentation Studio: Coding Mode slide context ─────────────────────────
// The small right-hand panel described in the IDE brief: what slide you are
// editing, its canonical revision, its narrative, the semantic ids the agent
// can target, and exactly what the agent is given.
//
// Every value here is read from the document that the editor writes, or from
// the same helpers the agent request uses. Nothing is measured, estimated or
// filled in, and a field with no stored value is shown as absent rather than
// invented.

'use client';

import React from 'react';
import { usePresentationStore } from '../store';
import { extractSemanticIds, SLIDE_SOURCE_LIMITS } from '@/lib/presentations/custom-code';

export function CodingContextPanel() {
  const { doc, selection } = usePresentationStore();
  const slide = doc.slides.find((s) => s.id === selection.slideId) ?? doc.slides[0] ?? null;

  if (!slide) {
    return <p className="px-3 py-3 text-[12px] text-[var(--color-text-secondary)]">No slides yet.</p>;
  }

  const index = doc.slides.findIndex((s) => s.id === slide.id) + 1;
  const source = slide.source;
  // Same call the agent context digest makes, so the two always agree.
  const semanticIds = source ? extractSemanticIds(source.html, 20) : [];
  const narrative = slide.narrative;
  const story = doc.story;
  const totalBytes = source ? source.html.length + source.css.length + source.js.length : 0;

  return (
    <div
      className="h-full min-h-0 overflow-y-auto px-2.5 py-2.5 text-[12px] text-[var(--color-text-primary)]"
      data-testid="coding-context"
      aria-label="Slide context"
    >
      <Section title="Slide">
        <Row label="number" value={`${index} of ${doc.slides.length}`} />
        <Row label="name" value={slide.name || 'Untitled'} />
        <Row label="elements" value={String(slide.elements.length)} />
        <Row label="visible" value={slide.hidden ? 'hidden' : 'visible'} />
      </Section>

      <Section title="Canonical source">
        <Row label="revision" value={source ? `v${source.sourceVersion}` : 'none'} />
        <Row label="total" value={`${totalBytes} bytes`} />
        <Row label="html" value={`${source?.html.length ?? 0} / ${SLIDE_SOURCE_LIMITS.html}`} />
        <Row label="css" value={`${source?.css.length ?? 0} / ${SLIDE_SOURCE_LIMITS.css}`} />
        <Row label="js" value={`${source?.js.length ?? 0} / ${SLIDE_SOURCE_LIMITS.js}`} />
        {source === undefined && (
          <p className="mt-1.5 rounded-[5px] border border-[var(--color-border-warning)] bg-[var(--color-warning-muted)] px-2 py-1.5 text-[11px] leading-snug text-[var(--color-on-warning-muted)]">
            This slide has no source layer yet. Its scene is native elements only.
          </p>
        )}
      </Section>

      <Section title="AI context">
        <Row label="target" value={`slide ${index}`} />
        <Row label="semantic ids" value={semanticIds.length > 0 ? semanticIds.join(', ') : 'none'} />
        <p className="mt-1 text-[11px] leading-snug text-[var(--color-text-secondary)]">
          The agent receives bounded HTML and CSS excerpts, the JavaScript size, and these ids. It
          writes back only through <code className="font-mono">set_slide_source</code>.
        </p>
      </Section>

      {narrative && Object.keys(narrative).length > 0 && (
        <Section title="Slide narrative">
          {Object.entries(narrative).map(([k, v]) => (
            <Row key={k} label={k} value={String(v)} />
          ))}
        </Section>
      )}

      {story && Object.keys(story).length > 0 && (
        <Section title="Deck story">
          {Object.entries(story).map(([k, v]) => (
            <Row key={k} label={k} value={String(v)} />
          ))}
        </Section>
      )}
    </div>
  );
}

function Section({ title, children }: { title: string; children: React.ReactNode }) {
  return (
    <section className="mb-3">
      <h3 className="mb-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
        {title}
      </h3>
      {children}
    </section>
  );
}

function Row({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex gap-2 py-[1px]">
      <span className="w-20 shrink-0 font-mono text-[10px] text-[var(--color-text-disabled)]">{label}</span>
      <span className="min-w-0 flex-1 break-words">{value}</span>
    </div>
  );
}
