'use client';

import MaskText from './mask-text';
import Section from './Section';
import { SectionLabel, SectionPoints, Split } from './section-copy';
import ProgressPreview from './previews/ProgressPreview';
import { editorialReveal } from './reveal';

/**
 * 04 — Progress. The gamification surface: level ledger, leaderboard and
 * XP feed, each one switchable inside the window.
 */
export default function ProgressSection() {
  return (
    <Section id="progress" reveal={editorialReveal} className="flex items-center overflow-hidden">
      <Split
        reversed
        copy={
          <div className="ink-scroll-fade">
            <div data-reveal="label">
              <SectionLabel index="04">Progress</SectionLabel>
            </div>
            <div data-reveal="title" className="mt-5">
              <h2 className="ink-display text-[clamp(1.9rem,3.2vw,3.1rem)] text-[var(--color-text-primary)]">
                <MaskText>Effort you can see, ranked honestly.</MaskText>
              </h2>
            </div>
            <p data-reveal="lede" className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">
              XP, streaks and a leaderboard — every learner ranked by earned XP, teachers and
              admins excluded, and stage mastery kept in its own column so a level never pretends
              to be mastery.
            </p>
            <div data-reveal="points">
              <SectionPoints
                items={[
                  {
                    title: 'Standing',
                    body: 'Level, XP total and the exact distance to the next one — plus where you sit in the cohort.',
                  },
                  {
                    title: 'Leaderboard',
                    body: 'Ranked by earned XP, with your own row marked. Competition that stays readable.',
                  },
                  {
                    title: 'XP activity',
                    body: 'Every award, dated: lessons, quizzes, projects and streaks in one ledger.',
                  },
                ]}
              />
            </div>
          </div>
        }
        preview={
          <div className="ink-scroll-shift">
            <div data-reveal="preview">
              <ProgressPreview />
            </div>
          </div>
        }
      />
    </Section>
  );
}
