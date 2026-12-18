'use client';

import MaskText from './mask-text';
import Section from './Section';
import { SectionLabel, SectionPoints, Split } from './section-copy';
import DashboardPreview from './previews/DashboardPreview';
import { editorialReveal } from './reveal';

/**
 * 01 — The platform. The dashboard the learner opens every morning,
 * shown running: the rail switches views, the meters and ledgers are the
 * product's own editorial register.
 */
export default function ProductSection() {
  return (
    <Section id="product" reveal={editorialReveal} className="flex items-center overflow-hidden">
      <Split
        copy={
          <div className="ink-scroll-fade">
            <div data-reveal="label">
              <SectionLabel index="01">The platform</SectionLabel>
            </div>
            <div data-reveal="title" className="mt-5">
              <h2 className="ink-display text-[clamp(1.9rem,3.2vw,3.1rem)] text-[var(--color-text-primary)]">
                <MaskText>Your whole academic year, on one page.</MaskText>
              </h2>
            </div>
            <p data-reveal="lede" className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">
              Stage, mastery, the lesson in progress and everything already earned — set as a
              ledger, not a feed. Nothing to scroll past, nothing to dismiss.
            </p>
            <div data-reveal="points">
              <SectionPoints
                items={[
                  {
                    title: 'Continue studying',
                    body: 'Resume the exact part you stopped on — R1 keeps the part, the progress and the last visit.',
                  },
                  {
                    title: 'Standing',
                    body: 'Stage mastery kept apart from XP and level, so academic placement never hides behind engagement.',
                  },
                  {
                    title: 'Focus areas',
                    body: 'Where the next hour is worth spending, drawn from your welcome assessment onward.',
                  },
                ]}
              />
            </div>
          </div>
        }
        preview={
          <div className="ink-scroll-shift">
            <div data-reveal="preview">
              <DashboardPreview />
            </div>
          </div>
        }
      />
    </Section>
  );
}
