'use client';

import {
  Award,
  Flame,
  Gem,
  Hash,
  PieChart,
  TrendingUp,
  Trophy,
  Users,
} from 'lucide-react';
import gsap from 'gsap';
import LiquidGlassTile from './LiquidGlassTile';
import MaskText from './mask-text';
import { CountUp } from './CountUp';
import { useSectionReveal } from './useSectionReveal';

const TILES = [
  { icon: Trophy, to: 1250, label: 'XP', accent: 'text-blue-300' },
  { icon: Hash, to: 8, label: 'Level' },
  { icon: Flame, to: 21, suffix: 'd', label: 'Streak', accent: 'text-blue-400' },
  { icon: TrendingUp, to: 3, prefix: '#', label: 'Rank', accent: 'text-indigo-300' },
  { icon: Award, to: 14, label: 'Achievements', accent: 'text-blue-200' },
  { icon: Gem, to: 6, label: 'Medals', accent: 'text-indigo-400' },
  { icon: PieChart, to: 78, suffix: '%', label: 'Progress', accent: 'text-blue-300' },
  { icon: Users, to: 1.2, decimals: 1, suffix: 'k', label: 'Community' },
];

/**
 * Gamification choreography: the heading words rise through their masks,
 * then the stat tiles "deal in" like cards — springy pop with a scale
 * settle, one after the other — while the counters tick up inside them.
 */
export default function GamificationSection() {
  const sec = useSectionReveal((el) => {
    const tl = gsap.timeline();
    tl.fromTo(
      '[data-reveal="eyebrow"]',
      { autoAlpha: 0, y: 18 },
      { autoAlpha: 1, y: 0, duration: 0.6, ease: 'power3.out' },
      0
    )
      .to(
        el.querySelectorAll('.mask-word'),
        {
          y: 0,
          yPercent: 0,
          rotate: 0,
          duration: 1.1,
          ease: 'power4.inOut',
          stagger: 0.09,
        },
        0.15
      )
      .fromTo(
        '[data-reveal="copy"]',
        { autoAlpha: 0, y: 24 },
        { autoAlpha: 1, y: 0, duration: 0.85, ease: 'power3.out' },
        1.0
      )
      .fromTo(
        '[data-reveal="tiles"] > *',
        {
          autoAlpha: 0,
          y: 42,
          scale: 0.86,
          rotateY: -8,
          transformOrigin: '50% 100%',
        },
        {
          autoAlpha: 1,
          y: 0,
          scale: 1,
          rotateY: 0,
          duration: 0.9,
          ease: 'back.out(1.6)',
          stagger: 0.08,
        },
        1.15
      );
  });

  return (
    <section id="gamification" ref={sec} className="relative flex h-full items-center px-6 py-28 md:px-16">
      <div className="mx-auto w-full max-w-7xl">
        <div className="mb-14 space-y-4 text-center">
          <span
            data-reveal="eyebrow"
            className="flex items-center justify-center gap-3 text-[0.7rem] font-medium uppercase tracking-[0.3em] text-blue-300"
          >
            Gamified Progression
            <span className="h-px w-10 bg-white/20" />
            <span className="font-mono tracking-[0.2em] text-white/30">03 / 07</span>
          </span>
          <h2 className="mx-auto max-w-2xl text-4xl font-bold leading-tight tracking-tight md:text-5xl">
            <MaskText>Learning that feels like a game</MaskText>
          </h2>
          <p data-reveal="copy" className="mx-auto max-w-xl text-white/60">
            XP, levels, streaks and ranks — every effort counts, and every result is
            visible in real time.
          </p>
        </div>

        <div data-reveal="tiles" className="grid grid-cols-2 gap-4 [perspective:1400px] md:grid-cols-4 md:gap-5">
          {TILES.map((tile) => (
            <div key={tile.label}>
              <LiquidGlassTile
                icon={tile.icon}
                label={tile.label}
                accent={tile.accent}
                value={
                  <CountUp
                    to={tile.to}
                    prefix={tile.prefix ?? ''}
                    suffix={tile.suffix ?? ''}
                    decimals={tile.decimals ?? 0}
                  />
                }
              />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}