'use client';

import { useEffect, useRef } from 'react';
import {
  ArrowRight,
  Bot,
  BookOpen,
  CheckCircle2,
  LayoutDashboard,
  MessagesSquare,
  Trophy,
} from 'lucide-react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import LiquidGlassPanel from './LiquidGlassPanel';
import InteractiveGlass from './InteractiveGlass';
import MaskText from './mask-text';
import { glassSurface, glassSurfaceSoft, btnPrimary, glassTextPanel } from './glass';
import { isMotionReduced } from './pointer-motion';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger);

const NAV_ITEMS = [
  { icon: LayoutDashboard, label: 'Dashboard', active: true },
  { icon: BookOpen, label: 'Learning' },
  { icon: Bot, label: 'AI Tutor' },
  { icon: Trophy, label: 'Gamification' },
  { icon: MessagesSquare, label: 'Community' },
];

/**
 * Platform choreography: eyebrow, masked headline, copy and checklist on
 * the left; the dashboard mockup rises from below with a 3D pitch
 * (rotateX) on its wrapper, then its progress bars fill in.
 */
export default function PlatformSection() {
  const sec = useRef<HTMLElement>(null);
  const bars = useRef<HTMLDivElement>(null);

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
          '[data-reveal="mock"]',
          {
            autoAlpha: 0,
            y: 90,
            rotateX: 12,
            transformOrigin: '50% 100%',
          },
          {
            autoAlpha: 1,
            y: 0,
            rotateX: 0,
            duration: 1.3,
            ease: 'power3.out',
          },
          0.85
        );
    }, el);

    const barsEl = bars.current;
    const barsCtx = barsEl
      ? gsap.context(() => {
          barsEl.querySelectorAll<HTMLElement>('[data-width]').forEach((bar) => {
            gsap.fromTo(
              bar,
              { width: '0%' },
              {
                width: bar.dataset.width ?? '100%',
                duration: 1.4,
                ease: 'power3.out',
                delay: 0.2,
                scrollTrigger: { trigger: barsEl, start: 'top 85%', once: true },
              }
            );
          });
        }, barsEl)
      : null;

    return () => {
      ctx.revert();
      barsCtx?.revert();
    };
  }, []);

  return (
    <section id="platform" ref={sec} className="relative flex min-h-screen items-center px-6 py-28 md:px-16">
      <div className="mx-auto grid w-full max-w-7xl items-center gap-16 lg:grid-cols-[1fr_1.25fr]">
        <InteractiveGlass method="ripple" className={`${glassTextPanel} space-y-7`}>
          <span data-reveal="eyebrow" className="text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300">
            The R1 Platform
          </span>
          <h2 className="text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            <MaskText>
              One ecosystem for the{' '}
              <span className="text-shimmer">whole school</span>
            </MaskText>
          </h2>
          <p data-reveal="copy" className="max-w-lg text-lg leading-relaxed text-white/60">
            Students learn, teachers grade and award XP, admins guide the curriculum — all in
            one connected product, from cinematic onboarding to the live dashboard.
          </p>
          <ul data-reveal="list" className="space-y-3">
            {[
              'Students: courses, projects, XP, leaderboards',
              'Teachers: grade projects 0–100, XP follows automatically',
              'Admins: structure curriculum across stages and levels',
            ].map((item) => (
              <li key={item} className="flex items-center gap-3 text-white/75">
                <CheckCircle2 className="h-4.5 w-4.5 shrink-0 text-blue-300" />
                {item}
              </li>
            ))}
          </ul>
          <a href="/dashboard" className={`${btnPrimary} !px-6 !py-2.5`}>
            Open the platform <ArrowRight className="h-4 w-4" />
          </a>
        </InteractiveGlass>

        <div data-reveal="mock" className="[perspective:1400px]">
          <LiquidGlassPanel maxTilt={2.5} className={`${glassSurface} overflow-hidden`}>
            {/* Window chrome */}
            <div className="flex items-center gap-3 border-b border-white/10 px-5 py-4">
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="h-2.5 w-2.5 rounded-full bg-white/15" />
              <span className="ml-2 text-xs font-medium text-white/50">
                R1 School — Dashboard
              </span>
            </div>

            <div className="grid grid-cols-[auto_1fr]">
              {/* Sidebar */}
              <div className="space-y-1 border-r border-white/10 px-3 py-5">
                {NAV_ITEMS.map((item) => (
                  <div
                    key={item.label}
                    className={`flex items-center gap-2.5 rounded-lg px-3 py-2 text-xs font-medium ${
                      item.active
                        ? 'bg-white/10 text-white'
                        : 'text-white/40'
                    }`}
                  >
                    <item.icon className="h-3.5 w-3.5" />
                    <span className="pr-2">{item.label}</span>
                  </div>
                ))}
              </div>

              {/* Main content */}
              <div className="space-y-4 p-5">
                <div className="grid grid-cols-3 gap-3">
                  {[
                    { label: "Today's XP", value: '+40' },
                    { label: 'Level progress', value: '6 → 7' },
                    { label: 'Rank', value: '#3' },
                  ].map((stat) => (
                    <div key={stat.label} className={`${glassSurfaceSoft} space-y-1 p-3`}>
                      <div className="text-[0.6rem] uppercase tracking-wider text-white/40">
                        {stat.label}
                      </div>
                      <div className="text-sm font-bold">{stat.value}</div>
                    </div>
                  ))}
                </div>

                <div ref={bars} className={`${glassSurfaceSoft} space-y-3 p-4`}>
                  {[
                    { name: 'Module · AI Foundations', detail: 'Stage 2 · Level 4', width: '78%' },
                    { name: 'Project · Math Essay', detail: 'Pending review', width: '45%' },
                  ].map((row) => (
                    <div key={row.name} className="space-y-1.5">
                      <div className="flex items-center justify-between text-xs">
                        <span className="font-medium text-white/80">{row.name}</span>
                        <span className="text-white/40">{row.detail}</span>
                      </div>
                      <div className="h-1 rounded-full bg-white/10">
                        <div
                          data-width={row.width}
                          className="h-full rounded-full bg-gradient-to-r from-blue-400 to-indigo-400"
                        />
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          </LiquidGlassPanel>
        </div>
      </div>
    </section>
  );
}