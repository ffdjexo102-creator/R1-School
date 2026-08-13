'use client';

import { useEffect, useRef } from 'react';
import gsap from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import { isMotionReduced } from './pointer-motion';

if (typeof window !== 'undefined') gsap.registerPlugin(ScrollTrigger);

/**
 * Animated number that counts up from 0 to `to` when it scrolls into
 * view, with professional easing and locale-aware formatting. Honors
 * reduced motion by rendering the final value immediately.
 */
export function CountUp({
  to,
  prefix = '',
  suffix = '',
  decimals = 0,
  duration = 1.6,
}: {
  to: number;
  prefix?: string;
  suffix?: string;
  decimals?: number;
  duration?: number;
}) {
  const ref = useRef<HTMLSpanElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;

    const format = (v: number) =>
      v.toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      });

    if (isMotionReduced()) {
      el.textContent = `${prefix}${format(to)}${suffix}`;
      return;
    }

    const state = { v: 0 };
    const tween = gsap.to(state, {
      v: to,
      duration,
      ease: 'power2.out',
      onUpdate: () => {
        el.textContent = `${prefix}${format(state.v)}${suffix}`;
      },
      scrollTrigger: { trigger: el, start: 'top 88%', once: true },
    });

    return () => {
      tween.scrollTrigger?.kill();
      tween.kill();
    };
  }, [to, prefix, suffix, decimals, duration]);

  return (
    <span ref={ref}>
      {prefix}
      {(0).toLocaleString('en-US', {
        minimumFractionDigits: decimals,
        maximumFractionDigits: decimals,
      })}
      {suffix}
    </span>
  );
}