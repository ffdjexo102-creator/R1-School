'use client';

import { useEffect, useRef, type CSSProperties, type ReactNode } from 'react';
import { isFinePointer, prefersReducedMotion } from './pointer-motion';

/**
 * Interactive Liquid Glass panel. On mouse movement it tilts extremely
 * subtly (rotateX/rotateY via CSS custom properties) and moves an internal
 * radial highlight to follow the cursor. Transform-only — no layout, no
 * React state, no per-move DOM writes outside the rAF loop.
 * Disabled on touch devices and for reduced motion.
 */
export default function LiquidGlassPanel({
  children,
  className = '',
  maxTilt = 4,
  style,
}: {
  children: ReactNode;
  className?: string;
  maxTilt?: number;
  style?: CSSProperties;
}) {
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    if (prefersReducedMotion() || !isFinePointer()) return;

    let targetX = 0;
    let targetY = 0;
    let x = 0;
    let y = 0;
    let raf = 0;

    const onMove = (e: PointerEvent) => {
      const r = el.getBoundingClientRect();
      targetX = (e.clientX - r.left) / r.width - 0.5;
      targetY = (e.clientY - r.top) / r.height - 0.5;
    };
    const onLeave = () => {
      targetX = 0;
      targetY = 0;
    };
    const loop = () => {
      x += (targetX - x) * 0.1;
      y += (targetY - y) * 0.1;
      el.style.setProperty('--rx', `${(-y * maxTilt).toFixed(3)}deg`);
      el.style.setProperty('--ry', `${(x * maxTilt).toFixed(3)}deg`);
      el.style.setProperty('--mx', `${((x * 0.5 + 0.5) * 100).toFixed(2)}%`);
      el.style.setProperty('--my', `${((y * 0.5 + 0.5) * 100).toFixed(2)}%`);
      raf = requestAnimationFrame(loop);
    };

    el.addEventListener('pointermove', onMove, { passive: true });
    el.addEventListener('pointerleave', onLeave);
    raf = requestAnimationFrame(loop);

    return () => {
      el.removeEventListener('pointermove', onMove);
      el.removeEventListener('pointerleave', onLeave);
      cancelAnimationFrame(raf);
    };
  }, [maxTilt]);

  return (
    <div
      ref={ref}
      style={{
        ...style,
        transform: 'perspective(1100px) rotateX(var(--rx, 0deg)) rotateY(var(--ry, 0deg))',
      }}
      className={`relative ${className}`}
    >
      {children}
      <div
        aria-hidden
        className="pointer-events-none absolute inset-0 rounded-[inherit]"
        style={{
          background:
            'radial-gradient(560px circle at var(--mx, 50%) var(--my, 50%), rgba(255,255,255,0.10), transparent 45%)',
        }}
      />
    </div>
  );
}