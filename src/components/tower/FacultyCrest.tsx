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
        'relative inline-flex shrink-0 items-center justify-center bg-white dark:bg-slate-900 rounded-lg shadow-sm',
        box,
        className,
      )}
      style={{ border: `1px solid ${color}28`, boxShadow: `0 1px 2px ${color}12` }}
      aria-hidden="true"
    >
      {/* Inner hairline frame — the "engraved" second rule */}
      <span
        className="absolute inset-[3px] rounded-[6px]"
        style={{ border: `1px solid ${color}18` }}
      />
      {/* Colour accent: short baseline rule under glyph */}
      <span
        className="absolute bottom-[6px] left-1/2 h-[2px] w-5 -translate-x-1/2 rounded-full"
        style={{ backgroundColor: color }}
      />
      <span style={{ color }} className="mb-1">
        <TowerIcon name={name} className={glyph} />
      </span>
    </span>
  );
}
