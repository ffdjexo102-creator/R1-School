'use client';

import type { LucideIcon } from 'lucide-react';
import type { ReactNode } from 'react';
import LiquidGlassPanel from './LiquidGlassPanel';
import { glassSurfaceSoft } from './glass';

/**
 * A Liquid Glass tile for the gamification grid: depth, mouse parallax,
 * smooth hover lift with a soft blue glow, consistent spacing.
 */
export default function LiquidGlassTile({
  icon: Icon,
  value,
  label,
  accent = 'text-white/85',
}: {
  icon: LucideIcon;
  value: ReactNode;
  label: string;
  accent?: string;
}) {
  return (
    <LiquidGlassPanel
      maxTilt={3.5}
      className={`group ${glassSurfaceSoft} h-36 p-5 transition-all duration-300 hover:-translate-y-1 hover:border-blue-300/30 hover:shadow-[0_24px_60px_-24px_rgba(59,130,246,0.45)]`}
    >
      <div className="flex h-full flex-col justify-between">
        <div className="flex items-start justify-between">
          <span className={`text-2xl font-extrabold tracking-tight ${accent}`}>{value}</span>
          <Icon className="h-5 w-5 text-white/45 transition-transform duration-300 group-hover:scale-110" />
        </div>
        <span className="text-[0.68rem] font-medium uppercase tracking-[0.2em] text-white/50">
          {label}
        </span>
      </div>
    </LiquidGlassPanel>
  );
}