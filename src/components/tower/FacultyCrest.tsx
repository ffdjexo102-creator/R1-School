'use client';

import React from 'react';
import { cn } from '@/lib/utils';
import { TowerIcon } from './TowerIcon';

/**
 * Faculty crest — an institutional emblem, not a floating icon tile.
 *
 * Structure: a fixed square plate with a double frame (outer rule + inset
 * hairline), the faculty glyph centred, and the faculty colour used ONLY as
 * a thin inner accent line. Consistent dimensions everywhere the crest
 * appears so faculties read like departments of one university.
 */
export function FacultyCrest({
  name,
  color,
  size = 'md',
  className,
}: {
  name: string | null | undefined;
  color: string;
  size?: 'md' | 'lg';
  className?: string;
}) {
  const box = size === 'lg' ? 'h-16 w-16' : 'h-12 w-12';
  const glyph = size === 'lg' ? 'h-6 w-6' : 'h-5 w-5';
  return (
    <span
      className={cn(
        'relative inline-flex shrink-0 items-center justify-center bg-white dark:bg-slate-900',
        box,
        className,
      )}
      style={{ border: `1px solid ${color}55` }}
      aria-hidden="true"
    >
      {/* Inner hairline frame — the "engraved" second rule of the emblem */}
      <span
        className="absolute inset-[3px] rounded-[2px]"
        style={{ border: `1px solid ${color}30` }}
      />
      {/* Colour accent: a short baseline rule under the glyph */}
      <span
        className="absolute bottom-[5px] left-1/2 h-[2px] w-5 -translate-x-1/2"
        style={{ backgroundColor: color }}
      />
      <span style={{ color }} className="mb-1.5">
        <TowerIcon name={name} className={glyph} />
      </span>
    </span>
  );
}
