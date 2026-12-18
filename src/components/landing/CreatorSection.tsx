'use client';

import gsap from 'gsap';
import { ArrowUpRight } from 'lucide-react';
import { CREATOR } from '@/data/creator';
import MaskText from './mask-text';
import Section from './Section';
import { SectionLabel, Split } from './section-copy';
import { useMagnetic } from './use-scroll-drive';

/**
 * 05 — The creator. Treated as data, never as a biography: an identity
 * dossier set on the same hairline register as the product pages, with
 * the facts in the margin and the stack in chips.
 */
export default function CreatorSection() {
  const portfolio = useMagnetic<HTMLAnchorElement>(10);

  const reveal = (el: HTMLElement) => {
    gsap.set('[data-reveal="label"]', { autoAlpha: 0, y: 14 });
    gsap.set('[data-reveal="lede"]', { autoAlpha: 0, y: 18 });
    gsap.set('[data-reveal="dossier"]', { autoAlpha: 0, y: 64 });
    gsap.set('[data-reveal="facts"] > *', { autoAlpha: 0, y: 14 });

    const tl = gsap.timeline({ defaults: { ease: 'power3.out' } });

    tl.to('[data-reveal="label"]', { autoAlpha: 1, y: 0, duration: 0.55 }, 0)
      .to(
        el.querySelectorAll('[data-reveal="title"] .mask-word'),
        { y: 0, yPercent: 0, rotate: 0, duration: 1, ease: 'power4.inOut', stagger: 0.06 },
        0.15
      )
      .to('[data-reveal="dossier"]', { autoAlpha: 1, y: 0, duration: 1.05, ease: 'power4.out' }, 0.3)
      .to('[data-reveal="lede"]', { autoAlpha: 1, y: 0, duration: 0.7 }, 0.5)
      .to('[data-reveal="facts"] > *', { autoAlpha: 1, y: 0, duration: 0.5, stagger: 0.06 }, 0.7);
  };

  const facts: { k: string; v: string }[] = [
    { k: 'Name', v: CREATOR.name },
    { k: 'Also known as', v: CREATOR.creatorName },
    { k: 'Age', v: String(CREATOR.age) },
    { k: 'Country', v: CREATOR.country },
    { k: 'Education', v: CREATOR.grade },
    { k: 'Role', v: CREATOR.role },
  ];

  const stackGroups = [
    { k: 'Languages', v: CREATOR.stack.languages },
    { k: 'Frameworks', v: CREATOR.stack.frameworks },
    { k: 'Tools', v: CREATOR.stack.tools },
  ];

  return (
    <Section id="creator" reveal={reveal} className="flex items-center overflow-hidden">
      <Split
        copy={
          <div className="ink-scroll-fade">
            <div data-reveal="label">
              <SectionLabel index="05">The creator</SectionLabel>
            </div>
            <div data-reveal="title" className="mt-5">
              <h2 className="ink-display text-[clamp(1.9rem,3.2vw,3.1rem)] text-[var(--color-text-primary)]">
                <MaskText>Built by a student, for students.</MaskText>
              </h2>
            </div>
            <p data-reveal="lede" className="mt-4 max-w-md text-[15px] leading-relaxed text-[var(--color-text-secondary)]">
              R1 University is designed, engineered and maintained by {CREATOR.creatorName} —{' '}
              {CREATOR.age}, {CREATOR.country}, {CREATOR.grade.toLowerCase()}. Every screen in
              this page comes from the product he ships.
            </p>

            <div data-reveal="facts" className="mt-8 max-w-md border-t border-[var(--color-border)]">
              {facts.map((f) => (
                <div
                  key={f.k}
                  className="flex items-baseline justify-between gap-4 border-b border-[var(--color-border)] py-2.5"
                >
                  <span className="ink-kicker">{f.k}</span>
                  <span className="text-right text-[13.5px] font-medium text-[var(--color-text-primary)]">{f.v}</span>
                </div>
              ))}
            </div>

            <div className="mt-6 flex flex-wrap gap-2">
              {CREATOR.otherRoles.map((r) => (
                <span
                  key={r}
                  className="rounded-full border border-[var(--color-border)] px-3 py-1 text-[11px] text-[var(--color-text-secondary)]"
                >
                  {r}
                </span>
              ))}
            </div>

            <a
              ref={portfolio}
              href={CREATOR.portfolioUrl}
              className="ink-underline mt-7 inline-flex items-center gap-2 text-[13px] font-semibold text-[var(--color-text-accent)]"
            >
              View the full portfolio
              <ArrowUpRight className="h-4 w-4" aria-hidden="true" />
            </a>
          </div>
        }
        preview={
          <div className="ink-scroll-shift">
            <div data-reveal="dossier" className="ink-plate-raised relative overflow-hidden rounded-[var(--radius-container,12px)] p-5 sm:p-7">
              <div className="flex items-center justify-between gap-3">
                <span className="ink-kicker">Identity dossier</span>
                <span className="ink-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-text-secondary)]">
                  R1 · 05
                </span>
              </div>
              <div className="ink-rule-strong mt-3" />
              <div className="ink-rule mt-[3px]" />

              <div className="mt-5 grid gap-6 sm:grid-cols-2">
                <div>
                  <p className="r1-display text-[26px] leading-tight text-[var(--color-text-primary)] sm:text-[30px]">
                    {CREATOR.name}
                  </p>
                  <p className="ink-mono mt-1 text-[11px] text-[var(--color-text-accent)]">{CREATOR.creatorName}</p>
                  <p className="mt-3 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">{CREATOR.role}</p>

                  <div className="mt-5">
                    <p className="ink-kicker">Interests</p>
                    <ul className="mt-2 flex flex-wrap gap-1.5">
                      {CREATOR.interests.map((i) => (
                        <li
                          key={i}
                          className="rounded-full border border-[var(--color-border)] px-2.5 py-1 text-[10.5px] text-[var(--color-text-secondary)]"
                        >
                          {i}
                        </li>
                      ))}
                    </ul>
                  </div>
                </div>

                <div className="min-w-0">
                  <p className="ink-kicker">Stack</p>
                  <dl className="mt-2 space-y-3">
                    {stackGroups.map((g) => (
                      <div key={g.k}>
                        <dt className="text-[11px] font-semibold text-[var(--color-text-secondary)]">{g.k}</dt>
                        <dd className="mt-1 flex flex-wrap gap-1.5">
                          {g.v.map((t) => (
                            <span
                              key={t}
                              className="rounded border border-[var(--color-border)] px-2 py-[3px] text-[10.5px] text-[var(--color-text-secondary)]"
                            >
                              {t}
                            </span>
                          ))}
                        </dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </div>

              <div className="mt-6">
                <p className="ink-kicker">Projects</p>
                <div className="ink-rule mt-2" />
                <ul>
                  {CREATOR.projects.map((p, i) => (
                    <li
                      key={p.name}
                      className="flex items-baseline gap-3 border-b border-[var(--color-border)] py-3"
                    >
                      <span className="ink-mono text-[11px] text-[var(--color-text-disabled)]">
                        {String(i + 1).padStart(2, '0')}
                      </span>
                      <span className="min-w-0 flex-1">
                        <span className="block text-[13.5px] font-semibold text-[var(--color-text-primary)]">{p.name}</span>
                        <span className="mt-0.5 block text-[12px] leading-relaxed text-[var(--color-text-secondary)]">
                          {p.description}
                        </span>
                      </span>
                      <span className="ink-kicker shrink-0 text-[var(--color-text-accent)]">{p.tag}</span>
                    </li>
                  ))}
                </ul>
              </div>

              <div className="mt-5 flex flex-wrap items-center justify-between gap-3">
                <div className="flex flex-wrap gap-4">
                  {CREATOR.socials.map((s) => (
                    <a
                      key={s.label}
                      href={s.url}
                      target="_blank"
                      rel="noreferrer"
                      className="ink-underline text-[12.5px] font-semibold text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]"
                    >
                      {s.label} <span className="ink-mono text-[var(--color-text-disabled)]">{s.handle}</span>
                    </a>
                  ))}
                </div>
                <span className="ink-mono text-[10px] uppercase tracking-[0.18em] text-[var(--color-text-secondary)]">
                  {CREATOR.education} · {CREATOR.country}
                </span>
              </div>
            </div>
          </div>
        }
      />
    </Section>
  );
}
