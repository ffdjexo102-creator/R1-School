'use client';

import Link from 'next/link';
import {
  Atom,
  CircuitBoard,
  Droplets,
  FlaskConical,
  Flame,
  Gauge,
  Magnet,
  Moon,
  Orbit,
  Pi,
  Play,
  Satellite,
  Sun,
  Waves,
  type LucideIcon,
} from 'lucide-react';
import type { SimulationCategoryId, SimulationDefinition } from '@/lib/phet/types';
import { categoryLabel, difficultyLabel } from '@/lib/phet/registry';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { cn } from '@/lib/utils';

const CATEGORY_ICONS: Record<SimulationCategoryId, LucideIcon> = {
  mechanics: Orbit,
  electricity: CircuitBoard,
  magnetism: Magnet,
  waves: Waves,
  optics: Sun,
  energy: Gauge,
  thermodynamics: Flame,
  'modern-physics': Atom,
  gravity: Satellite,
  electrostatics: Moon,
  nuclear: Atom,
  fluids: Droplets,
  chemistry: FlaskConical,
  mathematics: Pi,
};

const CATEGORY_ACCENTS: Record<SimulationCategoryId, string> = {
  mechanics: 'text-blue-600 dark:text-blue-400',
  electricity: 'text-emerald-600 dark:text-emerald-400',
  magnetism: 'text-violet-600 dark:text-violet-400',
  waves: 'text-cyan-600 dark:text-cyan-400',
  optics: 'text-orange-600 dark:text-orange-400',
  energy: 'text-amber-600 dark:text-amber-400',
  thermodynamics: 'text-red-600 dark:text-red-400',
  'modern-physics': 'text-fuchsia-600 dark:text-fuchsia-400',
  gravity: 'text-indigo-600 dark:text-indigo-400',
  electrostatics: 'text-sky-600 dark:text-sky-400',
  nuclear: 'text-rose-600 dark:text-rose-400',
  fluids: 'text-teal-600 dark:text-teal-400',
  chemistry: 'text-lime-600 dark:text-lime-400',
  mathematics: 'text-slate-600 dark:text-slate-300',
};

const DIFFICULTY_VARIANT: Record<number, 'success' | 'warning' | 'destructive'> = {
  1: 'success',
  2: 'warning',
  3: 'destructive',
};

interface SimulationCardProps {
  sim: SimulationDefinition;
  compact?: boolean;
}

export function SimulationCard({ sim, compact = false }: SimulationCardProps) {
  const Icon = CATEGORY_ICONS[sim.category];
  const accent = CATEGORY_ACCENTS[sim.category];

  return (
    <Card className="flex h-full flex-col overflow-hidden">
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between gap-2">
          <span className={cn('inline-flex items-center gap-1.5 text-xs font-medium uppercase tracking-wide text-slate-400')}>
            <Icon className={cn('h-4 w-4', accent)} />
            {categoryLabel(sim.category)}
          </span>
          <Badge variant={DIFFICULTY_VARIANT[sim.difficulty]}>
            {difficultyLabel(sim.difficulty)}
          </Badge>
        </div>
        <CardTitle className="leading-snug">{sim.title}</CardTitle>
        <CardDescription className={cn('line-clamp-3', compact && 'line-clamp-2')}>
          {sim.description}
        </CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col gap-3">
        <div className="flex flex-wrap gap-1.5">
          {sim.subjects.slice(0, 3).map((subject) => (
            <span
              key={subject}
              className="rounded-full bg-slate-100 px-2.5 py-0.5 text-[11px] font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300"
            >
              {subject}
            </span>
          ))}
        </div>
        <div className="mt-auto flex items-center justify-between gap-3 pt-2">
          <span className="text-xs text-slate-400">
            {sim.screens.length} screen{sim.screens.length === 1 ? '' : 's'} ·{' '}
            {sim.educationalLevel}
          </span>
          <Link
            href={`/lab/sim/${sim.id}`}
            className="inline-flex h-8 shrink-0 items-center gap-1.5 rounded-lg bg-primary px-3 text-xs font-semibold text-white shadow-sm transition hover:bg-primary-dark active:scale-[0.98]"
          >
            <Play className="h-3 w-3" />
            Launch
          </Link>
        </div>
      </CardContent>
    </Card>
  );
}

export { CATEGORY_ICONS, CATEGORY_ACCENTS };