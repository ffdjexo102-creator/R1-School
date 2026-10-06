'use client';

import React from 'react';
import { cn } from '@/lib/utils';

/**
 * R1 Labs — direction boundary.
 *
 * Arabic runs the application shell as `dir="rtl"`, which is correct for prose
 * but wrong for a Lab: a circuit, a CAD workspace, a destruction rig and a
 * PhET simulation are spatial instruments. Mirroring them flips coordinates,
 * canvas geometry, drag/drop axes and component order, so a simulation stops
 * behaving like the thing it models.
 *
 * This component is the single, explicit boundary that pins a Lab subtree to
 * `dir="ltr"` regardless of the active locale. It is a boundary rather than a
 * pile of per-widget overrides: everything inside inherits LTR, and a string
 * that genuinely needs Arabic wraps itself in `<RtlText>` instead of flipping
 * the Lab.
 *
 * @example
 * <LabLTRBoundary className="flex min-h-0 flex-1 flex-col">
 *   ...lab UI...
 * </LabLTRBoundary>
 */
export function LabLTRBoundary({
  children,
  className,
}: {
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div dir="ltr" lang="en" data-r1-lab-root="" className={cn(className)}>
      {children}
    </div>
  );
}

/**
 * A single Arabic (or otherwise RTL) run of text inside an LTR Lab. Used for
 * localized labels and instructions only — never for coordinates, controls or
 * anything the learner manipulates spatially.
 */
export function RtlText({
  children,
  className,
  as: Tag = 'span',
}: {
  children: React.ReactNode;
  className?: string;
  as?: 'span' | 'p' | 'div' | 'li';
}) {
  return (
    <Tag dir="rtl" className={cn(className)}>
      {children}
    </Tag>
  );
}