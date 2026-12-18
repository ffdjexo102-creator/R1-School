'use client';

import MaskText from './mask-text';
import Section from './Section';
import { SectionLabel, SectionPoints, Split } from './section-copy';
import LearnPreview from './previews/LearnPreview';
import { editorialReveal } from './reveal';

/**
 * 03 — Lessons & Studio. Both authoring surfaces in one window: work
 * through a lesson's parts (the contents rail and pager move), then flip
 * the tab and build a deck from the same material.
 */
export default function LearnSection() {
  return (
    <Section id="learn" reveal={editorialReveal} className="flex items-center overflow-hidden">
      <Split
        copy={
          <div className="ink-scroll-fade">
            <div data-reveal="label">
              <SectionLabel index="03">Lessons & Studio</SectionLabel>
            </div>
            <div data-reveal="title" className="mt-5">
              <h2 className="ink-display text-[clamp(1.9rem,3.2vw,3.1rem)] text-[var(--color-text-primary)]">
                <MaskText>Read a part. Build a deck. Ship both.</MaskText>
              </h2>
            </div>
            <p data-reveal="lede" className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">
              A lesson arrives in twelve parts with a contents rail and a completion meter.
              Presentation Studio turns the same material into a visual deck — Canva-class
              output that R1 owns end to end.
            </p>
            <div data-reveal="points">
              <SectionPoints
                items={[
                  {
                    title: 'Contents rail',
                    body: 'Jump between parts; the pager and the meter follow you, never the other way round.',
                  },
                  {
                    title: 'Structured HTML, not slide files',
                    body: 'Decks are written as HTML/CSS, so they stay editable, live and exportable.',
                  },
                  {
                    title: 'Create in one field',
                    body: 'A title, one click on Create, and the deck is in My presentations — autosaved as you edit.',
                  },
                ]}
              />
            </div>
          </div>
        }
        preview={
          <div className="ink-scroll-shift">
            <div data-reveal="preview">
              <LearnPreview />
            </div>
          </div>
        }
      />
    </Section>
  );
}
