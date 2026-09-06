'use client';

import Link from 'next/link';
import {
  Atom,
  BarChart3,
  CircuitBoard,
  Dna,
  Droplets,
  FlaskConical,
  Flame,
  Gauge,
  Globe,
  Leaf,
  Magnet,
  Microscope,
  Moon,
  Orbit,
  Pi,
  Play,
  Satellite,
  Shapes,
  Sprout,
  Sun,
  Telescope,
  Waves,
  Brain,
  CloudRain,
  type LucideIcon,
} from 'lucide-react';
import type { SimulationCategoryId, SimulationDefinition, SimulationDifficulty } from '@/lib/phet/types';
import { categoryLabel, difficultyLabel, getPhysicsGroupForCategory, PHYSICS_GROUPS } from '@/lib/phet/registry';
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
  biology: Dna,
  'earth-space': Globe,
  'biology-genetics': Dna,
  'biology-evolution': Sprout,
  'biology-neuro': Brain,
  'earth-climate': CloudRain,
  'earth-astronomy': Telescope,
  'math-algebra': Pi,
  'math-geometry': Shapes,
  'math-probability': BarChart3,
  'math-statistics': BarChart3,
  interdisciplinary: Leaf,
};

// Restrained discipline rules — one per discipline, not per category rainbow.
// Used as the 2px top rule and the mono discipline label.
const DISCIPLINE_RULE: Record<string, string> = {
  physics: 'bg-[#0F766E]',
  chemistry: 'bg-[#9A2C2C]',
  biology: 'bg-[#365314]',
  'earth-space': 'bg-[#1E3A8A]',
  mathematics: 'bg-[#57534E]',
};

interface SimulationCardProps {
  sim: SimulationDefinition;
  catalogNo?: string;
  compact?: boolean;
}

function DifficultyTicks({ level }: { level: SimulationDifficulty }) {
  return (
    <span className="inline-flex items-center gap-[3px]" aria-label={difficultyLabel(level)}>
      {[1, 2, 3].map((i) => (
        <span
          key={i}
          className={cn(
            'h-[6px] w-[6px] rounded-full border',
            i <= level ? 'bg-slate-900 border-slate-900 dark:bg-white dark:border-white' : 'bg-transparent border-slate-300 dark:border-slate-600'
          )}
        />
      ))}
      <span className="ml-1 text-[10px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
        {difficultyLabel(level)}
      </span>
    </span>
  );
}

export function SimulationCard({ sim, catalogNo, compact = false }: SimulationCardProps) {
  const Icon = CATEGORY_ICONS[sim.category];
  const physicsGroupId = getPhysicsGroupForCategory(sim.category);
  const physicsGroup = physicsGroupId ? PHYSICS_GROUPS.find((g) => g.id === physicsGroupId)?.label : null;
  const thumbnail =
    (sim as unknown as { thumbnailUrl?: string }).thumbnailUrl ??
    `https://phet.colorado.edu/sims/html/${sim.id}/latest/${sim.id}-600.png`;
  const rule = DISCIPLINE_RULE[sim.discipline] ?? 'bg-slate-900';

  return (
    <article
      className={cn(
        'group flex h-full flex-col overflow-hidden rounded-lg border bg-white transition-colors dark:bg-slate-900',
        'border-slate-200 hover:border-slate-300 dark:border-slate-800 dark:hover:border-slate-700'
      )}
    >
      {/* Discipline rule */}
      <div className={cn('h-[3px] w-full', rule)} />

      {/* Thumbnail */}
      <div className="relative aspect-[16/10] overflow-hidden bg-slate-50 dark:bg-slate-800/50 border-b border-slate-100 dark:border-slate-800">
        <img
          src={thumbnail}
          alt=""
          loading="lazy"
          decoding="async"
          className="h-full w-full object-cover object-center transition duration-300 group-hover:scale-[1.02]"
          onError={(e) => {
            (e.target as HTMLImageElement).style.display = 'none';
          }}
        />
        {/* Origin — mono, top-left */}
        <span
          className={cn(
            'absolute left-2 top-2 rounded px-1.5 py-0.5 text-[10px] font-medium tracking-wide border backdrop-blur',
            sim.origin === 'r1'
              ? 'bg-white/95 text-slate-700 border-slate-200 dark:bg-slate-900/90 dark:text-slate-200 dark:border-slate-700'
              : 'bg-slate-900/90 text-white border-slate-900 dark:bg-white/90 dark:text-slate-900 dark:border-white'
          )}
        >
          {sim.origin === 'r1' ? 'R1 · ORIGINAL' : 'PHET · BUILD'}
        </span>
        {sim.verified && (
          <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded bg-white/95 px-1.5 py-0.5 text-[10px] font-medium text-emerald-700 border border-emerald-200 dark:bg-slate-900/90 dark:text-emerald-300 dark:border-emerald-900">
            <span className="h-1.5 w-1.5 rounded-full bg-emerald-600 dark:bg-emerald-400" /> Verified
          </span>
        )}
      </div>

      {/* Body */}
      <div className="flex flex-1 flex-col gap-3 p-4">
        {/* Meta line — mono */}
        <div className="flex items-start justify-between gap-3">
          <span className="inline-flex items-center gap-1.5 text-[11px] font-medium tracking-wide text-slate-500 dark:text-slate-400">
            <Icon className="h-3.5 w-3.5 shrink-0 text-slate-400" />
            <span className="uppercase tracking-widest">
              {sim.discipline} · {physicsGroup ?? categoryLabel(sim.category)}
            </span>
          </span>
          <DifficultyTicks level={sim.difficulty} />
        </div>

        <div>
          <h3 className="line-clamp-2 text-[15px] font-semibold leading-snug tracking-tight text-slate-900 dark:text-white">
            {sim.title}
          </h3>
          {catalogNo && (
            <span className="mt-1 block font-mono text-[11px] tracking-wide text-slate-400">CAT {catalogNo}</span>
          )}
        </div>

        <p className={cn('line-clamp-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-400', compact && 'line-clamp-2')}>
          {sim.description}
        </p>

        {/* Subjects — subtle */}
        <div className="flex flex-wrap gap-1.5">
          {sim.subjects.slice(0, 3).map((subject) => (
            <span
              key={subject}
              className="rounded border border-slate-200 bg-slate-50 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
            >
              {subject}
            </span>
          ))}
        </div>

        <div className="mt-1 flex items-center gap-2 font-mono text-[11px] text-slate-500 dark:text-slate-400">
          <span>6 activities</span>
          <span className="text-slate-300">·</span>
          <span>{sim.screens.length} screens</span>
        </div>
        <div className="truncate font-mono text-[11px] text-slate-500 dark:text-slate-400">{sim.educationalLevel}</div>

        {/* Footer — rule + action */}
        <div className="mt-auto flex items-center justify-between gap-3 border-t border-slate-100 pt-3 dark:border-slate-800">
          <span className="font-mono text-[11px] text-slate-400">
            v{sim.version} · {sim.verified ? 'PhET verified' : 'R1 original'}
          </span>
          <Link
            href={`/lab/sim/${sim.id}`}
            className="inline-flex h-7 shrink-0 items-center gap-1 rounded-md bg-slate-900 px-2.5 text-xs font-medium text-white transition hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100"
          >
            Open
            <span className="translate-x-0 transition-transform group-hover:translate-x-0.5">→</span>
          </Link>
        </div>
      </div>
    </article>
  );
}

export { CATEGORY_ICONS };
export const CATEGORY_ACCENTS = {} as Record<string, string>;
