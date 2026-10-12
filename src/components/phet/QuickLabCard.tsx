'use client';

import Link from 'next/link';
import { Beaker, ArrowRight, Sparkles, ExternalLink } from 'lucide-react';
import { SimulationDefinition } from '@/lib/phet/types';

interface QuickLabCardProps {
  sim: SimulationDefinition;
  relevance?: string;
  compact?: boolean;
}

export function QuickLabCard({ sim, relevance, compact = false }: QuickLabCardProps) {
  const href = `/lab/sim/${sim.id}`;

  if (compact) {
    return (
      <Link
        href={href}
        className="flex items-center gap-3 rounded-lg border border-slate-200 bg-slate-50 px-3 py-2.5 hover:bg-white hover:border-slate-300 dark:border-slate-800 dark:bg-slate-900 dark:hover:bg-slate-800/80 transition-colors"
      >
        <span className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg bg-slate-900 text-white dark:bg-white dark:text-slate-900">
          <Beaker className="h-4 w-4" />
        </span>
        <span className="min-w-0 flex-1">
          <span className="block text-xs font-semibold text-slate-900 dark:text-slate-100 truncate">{sim.title}</span>
          <span className="block text-[11px] text-slate-500 truncate">{relevance || sim.subjects.slice(0, 2).join(' • ')}</span>
        </span>
        <ArrowRight className="h-3.5 w-3.5 shrink-0 text-slate-400" />
      </Link>
    );
  }

  return (
    <div className="overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <div className="h-[3px] w-full bg-slate-900 dark:bg-slate-100" />
      <div className="space-y-3.5 p-5 sm:p-6">
        <div className="flex items-center gap-2 text-[11px] font-semibold uppercase tracking-[0.12em] text-slate-500">
          <span className="inline-flex h-5 w-5 items-center justify-center rounded-[6px] bg-slate-900 text-white dark:bg-white dark:text-slate-900">
            <Beaker className="h-3 w-3" aria-hidden="true" />
          </span>
          Quick Lab
          <span className="ml-1 text-[10px] font-bold uppercase tracking-[0.08em] text-slate-400">
            Hands-on
          </span>
        </div>
        <div className="space-y-1">
          <h4 className="text-sm font-semibold tracking-tight text-slate-900 dark:text-slate-100">Try this concept yourself — in the lab</h4>
          <p className="text-[15px] font-bold leading-tight text-slate-900 dark:text-slate-100">{sim.title}</p>
          <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-2">
            {relevance || sim.description}
          </p>
          <p className="text-[11px] leading-relaxed text-slate-500 border-l-2 border-slate-200 dark:border-slate-700 pl-2.5 mt-2">
            Investigate: {sim.objectives[0] ?? sim.subjects.slice(0, 2).join(' • ')}
          </p>
        </div>
        {/* Preview — lightweight, not heavy */}
        <div className="overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800">
          <div className="aspect-[16/9] relative flex items-center justify-center bg-slate-900">
            {/* Use PhET static thumbnail as lightweight preview */}
            <img
              src={`https://phet.colorado.edu/sims/html/${sim.id}/latest/${sim.id}-600.png`}
              alt={`${sim.title} preview`}
              loading="lazy"
              className="h-full w-full object-cover opacity-90"
              onError={(e) => { (e.currentTarget as HTMLImageElement).style.display = 'none'; }}
            />
            <div className="pointer-events-none absolute inset-0 flex items-center justify-center">
              <span className="rounded-[6px] border border-slate-200 bg-white px-3 py-1 text-xs font-semibold text-slate-900 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100">
                Interactive simulation
              </span>
            </div>
          </div>
        </div>
        <Link
          href={href}
          className="inline-flex w-full items-center justify-center gap-1.5 rounded-lg bg-slate-900 px-4 py-2.5 text-[13px] font-semibold text-white hover:bg-slate-800 dark:bg-white dark:text-slate-900 dark:hover:bg-slate-100 transition-colors"
        >
          Open in R1 Lab
          <ExternalLink className="h-3.5 w-3.5" />
        </Link>
        <p className="text-center text-[11px] leading-relaxed text-slate-400">
          Opens <span className="font-mono text-slate-500">/lab/sim/{sim.id}</span> — your Lab progress is separate and safe.
        </p>
      </div>
    </div>
  );
}

interface QuickLabSectionProps {
  sims: SimulationDefinition[];
  contextLabel?: string;
}

export function QuickLabSection({ sims, contextLabel }: QuickLabSectionProps) {
  if (!sims || sims.length === 0) return null;
  const sim = sims[0];
  return (
    <div className="my-6">
      <QuickLabCard sim={sim} relevance={contextLabel} />
    </div>
  );
}
