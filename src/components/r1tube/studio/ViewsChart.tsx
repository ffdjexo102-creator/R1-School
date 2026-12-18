'use client';

import React, { useId, useMemo } from 'react';
import { cn } from '@/lib/utils';
import { formatDayLabel } from './format';

export interface ViewsChartPoint {
  day: string;
  value: number;
}

export interface ViewsChartProps {
  points: ViewsChartPoint[];
  /** Formats the y-axis tick and the accessible summary. */
  formatValue: (value: number) => string;
  label: string;
  className?: string;
  height?: number;
}

const W = 720;
const H = 200;
const PAD_X = 8;
const PAD_TOP = 12;
const PAD_BOTTOM = 26;

/**
 * Dependency-free time-series chart.
 *
 * Time always runs left → right, so the SVG is pinned to `dir="ltr"` even when
 * the page is Arabic — a reversed time axis would be actively misleading.
 * With no data at all it renders an explicit empty state rather than a flat
 * zero line, which readers would mistake for "views happened and were zero".
 */
export function ViewsChart({ points, formatValue, label, className, height = 200 }: ViewsChartProps) {
  const gradId = useId();
  const hasData = points.some((p) => p.value > 0);

  const { path, area, max, ticks } = useMemo(() => {
    const maxRaw = Math.max(1, ...points.map((p) => p.value));
    // Round the axis up to something a human reads (10, 20, 50, 100 …).
    const magnitude = 10 ** Math.floor(Math.log10(maxRaw));
    const max = Math.ceil(maxRaw / magnitude) * magnitude || 1;
    const innerW = W - PAD_X * 2;
    const innerH = H - PAD_TOP - PAD_BOTTOM;
    const step = points.length > 1 ? innerW / (points.length - 1) : 0;
    const coords = points.map((p, i) => ({
      x: PAD_X + i * step,
      y: PAD_TOP + innerH - (p.value / max) * innerH,
    }));
    const path = coords.map((c, i) => `${i === 0 ? 'M' : 'L'}${c.x.toFixed(2)},${c.y.toFixed(2)}`).join(' ');
    const area =
      coords.length > 0
        ? `${path} L${(PAD_X + (coords.length - 1) * step).toFixed(2)},${H - PAD_BOTTOM} L${PAD_X},${H - PAD_BOTTOM} Z`
        : '';
    const ticks = [0, 0.5, 1].map((f) => ({ y: PAD_TOP + innerH * (1 - f), value: max * f }));
    return { path, area, max, ticks, coords };
  }, [points]);

  const firstLabel = points.length ? formatDayLabel(points[0].day) : '';
  const lastLabel = points.length ? formatDayLabel(points[points.length - 1].day) : '';

  return (
    <div className={cn('w-full', className)} dir="ltr">
      {!hasData ? (
        <div
          className="flex items-center justify-center rounded-[var(--radius-element,8px)] border border-dashed border-[var(--color-border)] text-[13px] text-[var(--color-text-secondary)]"
          style={{ height }}
        >
          {label}
        </div>
      ) : (
        <>
          {/* dir="ltr" (on the wrapper): time series always advance right. */}
          <svg
            viewBox={`0 0 ${W} ${H}`}
            preserveAspectRatio="none"
            role="img"
            aria-label={label}
            className="w-full"
            style={{ height }}
          >
            <defs>
              <linearGradient id={gradId} x1="0" y1="0" x2="0" y2="1">
                <stop offset="0%" stopColor="currentColor" stopOpacity="0.22" />
                <stop offset="100%" stopColor="currentColor" stopOpacity="0.02" />
              </linearGradient>
            </defs>
            {ticks.map((tick, i) => (
              <line
                key={i}
                x1={PAD_X}
                x2={W - PAD_X}
                y1={tick.y}
                y2={tick.y}
                className="stroke-[var(--color-border)]"
                strokeWidth="1"
                vectorEffect="non-scaling-stroke"
              />
            ))}
            <path d={area} fill={`url(#${gradId})`} className="text-primary" />
            <path
              d={path}
              fill="none"
              className="stroke-primary"
              strokeWidth="2"
              strokeLinejoin="round"
              strokeLinecap="round"
              vectorEffect="non-scaling-stroke"
            />
          </svg>
          <div
            dir="ltr"
            className="mt-1 flex justify-between text-[11px] tabular-nums text-[var(--color-text-disabled)]"
          >
            <span>{firstLabel}</span>
            <span className="sr-only">{formatValue(max)}</span>
            <span>{lastLabel}</span>
          </div>
        </>
      )}
    </div>
  );
}
