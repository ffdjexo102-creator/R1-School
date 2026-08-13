'use client';

import { useEffect, useRef } from 'react';
import { Bot, BookOpen, CheckCircle2, GraduationCap } from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import LiquidGlassPanel from './LiquidGlassPanel';
import InteractiveGlass from './InteractiveGlass';
import MaskText from './mask-text';
import { glassSurface, glassTextPanel } from './glass';
import { isMotionReduced } from './pointer-motion';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger);

const AI_CARDS = [
  {
    icon: Bot,
    title: 'AI Tutor',
    text: '24/7 answers powered by Nvidia NIM — math, physics, and coding help on demand.',
    accent: 'text-blue-300',
  },
  {
    icon: GraduationCap,
    title: 'Personalized Learning',
    text: 'Clear progression through Stages 1 to 4 and Levels 1 to 15, matched to each student.',
    accent: 'text-indigo-300',
  },
  {
    icon: BookOpen,
    title: 'Smart Lessons',
    text: 'Modular video lessons with PDF textbooks and course-aware answers (RAG).',
    accent: 'text-blue-200',
  },
];

/**
 * AI section choreography: eyebrow slides in, headline words rise through
 * their masks, copy drifts up, checklist items sweep in from the left,
 * and the three glass cards cascade up with a soft 3D tilt (on wrapper
 * elements so the panels' own tilt interaction is untouched).
 */
export default function AISection() {
  const sec = useRef<HTMLElement>(null);

  useEffect(() => {
    const el = sec.current;
    if (!el || isMotionReduced()) return;

    const ctx = gsap.context(() => {
      const tl = gsap.timeline({
        scrollTrigger: { trigger: el, start: 'top 72%', once: true },
      });
      tl.fromTo(
        '[data-reveal="eyebrow"]',
        { autoAlpha: 0, x: -22 },
        { autoAlpha: 1, x: 0, duration: 0.6, ease: 'power3.out' },
        0
      )
        .to(
          el.querySelectorAll('.mask-word'),
          {
            yPercent: 0,
            rotate: 0,
            duration: 1.1,
            ease: 'power4.inOut',
            stagger: 0.085,
          },
          0.15
        )
        .fromTo(
          '[data-reveal="copy"]',
          { autoAlpha: 0, y: 26 },
          { autoAlpha: 1, y: 0, duration: 0.9, ease: 'power3.out' },
          1.05
        )
        .fromTo(
          '[data-reveal="list"] > li',
          { autoAlpha: 0, x: -30 },
          { autoAlpha: 1, x: 0, duration: 0.7, ease: 'power3.out', stagger: 0.13 },
          1.25
        )
        .fromTo(
          '[data-reveal="cards"] > *',
          {
            autoAlpha: 0,
            y: 70,
            rotateX: -16,
            transformOrigin: '50% 0%',
          },
          {
            autoAlpha: 1,
            y: 0,
            rotateX: 0,
            duration: 1.1,
            ease: 'power3.out',
            stagger: 0.16,
          },
          0.9
        );
    }, el);

    return () => ctx.revert();
  }, []);

  return (
    <section id="ai" ref={sec} className="relative flex min-h-screen items-center px-6 py-28 md:px-16">
      <div className="mx-auto grid w-full max-w-7xl items-center gap-16 lg:grid-cols-[1fr_1.1fr]">
        <InteractiveGlass method="parallax" className={`${glassTextPanel} space-y-7`}>
          <span data-reveal="eyebrow" className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300">
            AI Learning Ecosystem
          </span>
          <h2 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            <MaskText>
              An AI tutor that knows{' '}
              <span className="text-shimmer">your exact course</span>
            </MaskText>
          </h2>
          <p data-reveal="copy" className="max-w-lg text-lg leading-relaxed text-white/60">
            Every answer is grounded in the student's own curriculum. The Nvidia NIM engine
            combines course-aware vector search with step-by-step explanations.
          </p>
          <ul data-reveal="list" className="space-y-3">
            {[
              'Instant Q&A for math, physics, and coding',
              'Course context vector search (RAG) built in',
              'Available in every course, at every level',
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-white/75">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-blue-300" />
                {item}
              </li>
            ))}
          </ul>
        </InteractiveGlass>

        <div data-reveal="cards" className="grid gap-5 [perspective:1200px] lg:justify-end">
          {AI_CARDS.map((card) => (
            <div key={card.title}>
              <LiquidGlassPanel className={`${glassSurface} max-w-md space-y-3 p-7`}>
                <card.icon className={`h-7 w-7 ${card.accent}`} />
                <h3 className="text-xl font-semibold tracking-tight">{card.title}</h3>
                <p className="text-sm leading-relaxed text-white/55">{card.text}</p>
              </LiquidGlassPanel>
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}