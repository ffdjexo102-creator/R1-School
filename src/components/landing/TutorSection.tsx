'use client';

import MaskText from './mask-text';
import Section from './Section';
import { SectionLabel, SectionPoints, Split } from './section-copy';
import TutorPreview from './previews/TutorPreview';
import { editorialReveal } from './reveal';

/**
 * 02 — Study Assistant. The chat surface, running in miniature: choose a
 * model, a power preset and a persona, then actually type — the thread
 * responds the way the product does.
 */
export default function TutorSection() {
  return (
    <Section id="tutor" reveal={editorialReveal} className="flex items-center overflow-hidden">
      <Split
        reversed
        copy={
          <div className="ink-scroll-fade">
            <div data-reveal="label">
              <SectionLabel index="02">Study Assistant</SectionLabel>
            </div>
            <div data-reveal="title" className="mt-5">
              <h2 className="ink-display text-[clamp(1.9rem,3.2vw,3.1rem)] text-[var(--color-text-primary)]">
                <MaskText>An AI tutor that already knows your course.</MaskText>
              </h2>
            </div>
            <p data-reveal="lede" className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">
              Gemini, wrapped in the product: persona, model and power preset sit one click away,
              and every answer lands in a thread you can copy, keep and come back to.
            </p>
            <div data-reveal="points">
              <SectionPoints
                items={[
                  {
                    title: 'Four models, on purpose',
                    body: 'Flash Lite for quick turns, 3.1 Pro for the hard reasoning, 3.7 Flash when it has to be right.',
                  },
                  {
                    title: 'Personas that change the answer',
                    body: 'R1 AI Tutor, Math & Science Specialist, Socratic Mentor — the prompt changes with the hat.',
                  },
                  {
                    title: 'Power presets',
                    body: 'Low to Max: the same question, presented calm, playful, steady or full-throttle.',
                  },
                ]}
              />
            </div>
          </div>
        }
        preview={
          <div className="ink-scroll-shift">
            <div data-reveal="preview">
              <TutorPreview />
            </div>
          </div>
        }
      />
    </Section>
  );
}
