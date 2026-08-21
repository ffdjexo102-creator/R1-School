'use client';

import React from 'react';
import {
  Atom,
  Calculator,
  Code2,
  Cpu,
  Dna,
  GraduationCap,
  HeartPulse,
  Shield,
  TowerControl,
} from 'lucide-react';
import { cn } from '@/lib/utils';

/**
 * Faculty crest icon. The database stores Lucide component names as strings
 * (towers.icon, seeded in migration 20260816000002); this map resolves them
 * to real icons so no raw identifier text ever leaks into the UI.
 */
const ICONS: Record<string, React.ComponentType<{ className?: string }>> = {
  Calculator,
  Atom,
  Dna,
  Cpu,
  Shield,
  Code2,
  HeartPulse,
  GraduationCap,
};

export function TowerIcon({
  name,
  className,
}: {
  name: string | null | undefined;
  className?: string;
}) {
  const Icon = (name && ICONS[name]) || TowerControl;
  return <Icon className={cn('h-5 w-5', className)} />;
}
