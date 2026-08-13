'use client';

import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  Code2,
  GraduationCap,
  Instagram,
  MapPin,
  Sparkles,
  Wrench,
  Youtube,
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import MaskText from './mask-text';
import { CREATOR } from '@/data/creator';
import { isMotionReduced } from './pointer-motion';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger);

const card =
  'rounded-2xl border border-white/10 bg-white/[0.03] p-6';
const label = 'text-[0.65rem] font-medium uppercase tracking-[0.22em] text-white/40';
const chip =
  'rounded-full border border-white/10 bg-white/[0.04] px-3 py-1 text-xs text-white/65';

const SOCIAL_ICONS: Record<string, typeof Youtube> = { Instagram, YouTube: Youtube };

/**
 * Premium founder / technical identity card. Structured profile data
 * presented like an engineering identity card — portrait, identity,
 * focus areas, stack, projects, socials — with a restrained reveal.
 */
export default function CreatorSection() {
  const sec = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = sec.current;
    if (!el || isMotionReduced()) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: el, start: 'top 70%', once: true },
      });
      tl.fromTo(
        '[data-reveal="eyebrow"]',
        { autoAlpha: 0, y: 16 },
        { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' },
        0
      )
        .to(
          el.querySelectorAll('.mask-word'),
          { yPercent: 0, rotate: 0, duration: 1.1, ease: 'power4.inOut', stagger: 0.09 },
          0.15
        )
        .fromTo(
          '[data-reveal="sub"]',
          { autoAlpha: 0, y: 20 },
          { autoAlpha: 1, y: 0, duration: 0.8, ease: 'power3.out' },
          0.9
        )
        .fromTo(
          '[data-reveal="portrait"]',
          { autoAlpha: 0, y: 52, scale: 0.96 },
          { autoAlpha: 1, y: 0, scale: 1, duration: 1.1, ease: 'power3.out' },
          0.8
        )
        .fromTo(
          '[data-reveal="data"] > *',
          { autoAlpha: 0, y: 36 },
          { autoAlpha: 1, y: 0, duration: 0.85, ease: 'power3.out', stagger: 0.1 },
          1.0
        );
    }, el);

    return () => ctx.revert();
  }, []);

  return (
    <section
      id="creator"
      ref={sec}
      className="relative flex min-h-screen items-center px-6 py-28 md:px-16"
    >
      <div className="mx-auto w-full max-w-7xl">
        {/* Section header */}
        <div className="mb-14 max-w-2xl">
          <p data-reveal="eyebrow" className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300">
            The Creator
          </p>
          <h2 className="mt-3 text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            <MaskText>Built by Youssouf R1</MaskText>
          </h2>
          <p data-reveal="sub" className="mt-4 text-lg text-white/60">
            AI engineer, independent builder and student — the mind behind R1 School.
          </p>
        </div>

        <div className="grid gap-8 lg:grid-cols-[380px_1fr]">
          {/* ── Portrait card ─────────────────────────────────────────── */}
          <div data-reveal="portrait" className="lg:sticky lg:top-28 lg:self-start">
            <div className="relative overflow-hidden rounded-3xl border border-white/10 bg-[#0D0E12]">
              <img
                src="/Owner.jpg"
                alt={`${CREATOR.name} — ${CREATOR.role}`}
                className="aspect-square w-full object-cover"
              />
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-[#0A0A0A]/95 via-[#0A0A0A]/45 to-transparent px-6 pb-5 pt-20">
                <p className="text-[0.65rem] font-medium uppercase tracking-[0.25em] text-blue-300">
                  Creator Profile
                </p>
                <h3 className="mt-1.5 text-2xl font-bold tracking-tight">{CREATOR.name}</h3>
                <p className="mt-0.5 text-sm text-white/60">
                  {CREATOR.creatorName} · {CREATOR.role}
                </p>
              </div>
            </div>

            <div className="mt-4 grid grid-cols-2 gap-3">
              <div className={card}>
                <p className={label}>Origin</p>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-white/85">
                  <MapPin className="h-3.5 w-3.5 text-white/40" />
                  {CREATOR.age} · {CREATOR.country}
                </p>
              </div>
              <div className={card}>
                <p className={label}>Education</p>
                <p className="mt-2 flex items-center gap-1.5 text-sm text-white/85">
                  <GraduationCap className="h-3.5 w-3.5 text-white/40" />
                  {CREATOR.grade}
                </p>
              </div>
            </div>
          </div>

          {/* ── Structured data column ───────────────────────────────── */}
          <div data-reveal="data" className="flex flex-col gap-4">
            {/* Identity */}
            <div className={`${card} grid gap-6 sm:grid-cols-3`}>
              <div>
                <p className={label}>Role</p>
                <p className="mt-2 text-sm font-semibold text-white">{CREATOR.role}</p>
              </div>
              <div>
                <p className={label}>Education</p>
                <p className="mt-2 text-sm text-white/85">{CREATOR.education}</p>
              </div>
              <div>
                <p className={label}>Also</p>
                <div className="mt-2 flex flex-wrap gap-1.5">
                  {CREATOR.otherRoles.map((r) => (
                    <span key={r} className={chip}>
                      {r}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Focus areas */}
            <div className={card}>
              <p className={label}>Focus</p>
              <div className="mt-3 flex flex-wrap gap-2">
                {CREATOR.interests.map((i) => (
                  <span key={i} className={chip}>
                    {i}
                  </span>
                ))}
              </div>
            </div>

            {/* Stack */}
            <div className={`${card} grid gap-6 sm:grid-cols-3`}>
              <div>
                <p className={`${label} flex items-center gap-1.5`}>
                  <Code2 className="h-3 w-3" /> Languages
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CREATOR.stack.languages.map((l) => (
                    <span key={l} className={chip}>
                      {l}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className={label}>Frameworks</p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CREATOR.stack.frameworks.map((f) => (
                    <span key={f} className={chip}>
                      {f}
                    </span>
                  ))}
                </div>
              </div>
              <div>
                <p className={`${label} flex items-center gap-1.5`}>
                  <Wrench className="h-3 w-3" /> Tools
                </p>
                <div className="mt-3 flex flex-wrap gap-1.5">
                  {CREATOR.stack.tools.map((t) => (
                    <span key={t} className={chip}>
                      {t}
                    </span>
                  ))}
                </div>
              </div>
            </div>

            {/* Projects */}
            <div className={`${card} space-y-4`}>
              <p className={label}>Projects</p>
              {CREATOR.projects.map((p) => (
                <div
                  key={p.name}
                  className="group flex items-center justify-between gap-4 rounded-xl border border-white/5 bg-white/[0.02] p-4 transition-colors duration-300 hover:border-white/15"
                >
                  <div>
                    <p className="text-sm font-semibold text-white/90">{p.name}</p>
                    <p className="mt-0.5 text-xs leading-relaxed text-white/45">{p.description}</p>
                  </div>
                  <span className="shrink-0 text-[0.6rem] font-medium uppercase tracking-[0.18em] text-white/30">
                    {p.tag}
                  </span>
                </div>
              ))}
            </div>

            {/* Connect + CTA */}
            <div className={`${card} flex flex-col gap-5 sm:flex-row sm:items-center sm:justify-between`}>
              <div className="flex items-center gap-3">
                {CREATOR.socials.map((s) => {
                  const Icon = SOCIAL_ICONS[s.label];
                  if (!Icon) return null;
                  return (
                    <a
                      key={s.label}
                      href={s.url}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="group flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-3.5 py-2 text-xs text-white/70 transition-colors duration-300 hover:border-white/25 hover:text-white"
                    >
                      <Icon className="h-3.5 w-3.5 text-white/50 transition-colors group-hover:text-blue-300" />
                      {s.handle}
                    </a>
                  );
                })}
              </div>

              <a
                href={CREATOR.portfolioUrl}
                className="group inline-flex items-center justify-center gap-2 rounded-full bg-white px-6 py-2.5 text-sm font-semibold text-slate-950 shadow-[0_10px_30px_-10px_rgba(255,255,255,0.35)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-slate-100 active:translate-y-0 active:scale-[0.98]"
              >
                <Sparkles className="h-4 w-4" />
                View Portfolio
                <ArrowRight className="h-4 w-4 transition-transform duration-300 group-hover:translate-x-0.5" />
              </a>
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}