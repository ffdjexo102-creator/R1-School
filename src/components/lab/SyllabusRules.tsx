'use client';

// ─── SyllabusRules — the rules of the syllabus applied in the physics lab ─────
// Builds the engine plan for the currently loaded world, maps every capability
// node the engine executes back to its R1 syllabus topics, and reports the
// conservation expectations, boundaries, initial conditions and solver that the
// LabEngine enforces while the simulation runs. Nothing here is decorative:
// engine-executed rules are live physics, oracles are the analytic formulas the
// lab checks readings against, conservation rules are tracked across the run.

import { useMemo, useState } from 'react';
import { BookOpenCheck, ChevronDown, ChevronUp } from 'lucide-react';
import { useLab } from '@/context/LabContext';
import { buildWorldEnginePlan, type WorldCapabilityRole } from '@/lib/lab/enginePlan';
import { findSyllabusEntriesForNode } from '@/lib/physics/masterSyllabus';

const ROLE_META: Record<WorldCapabilityRole, { label: string; cls: string }> = {
  'engine-executed': {
    label: 'applied by engine',
    cls: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  },
  'analytic-oracle': {
    label: 'analytic prediction',
    cls: 'bg-sky-100 text-sky-700 dark:bg-sky-950/60 dark:text-sky-300',
  },
  conservation: {
    label: 'conservation enforced',
    cls: 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  },
  observable: {
    label: 'measured',
    cls: 'bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300',
  },
  boundary: {
    label: 'boundary condition',
    cls: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  constraint: {
    label: 'constraint',
    cls: 'bg-violet-100 text-violet-700 dark:bg-violet-950/60 dark:text-violet-300',
  },
  solver: {
    label: 'solver',
    cls: 'bg-fuchsia-100 text-fuchsia-700 dark:bg-fuchsia-950/60 dark:text-fuchsia-300',
  },
};

export function SyllabusRules({ className }: { className?: string }) {
  const { definition, readings } = useLab();
  const [open, setOpen] = useState(true);

  const plan = useMemo(() => (definition ? buildWorldEnginePlan(definition) : null), [definition]);

  if (!definition || !plan) return null;

  // Live enforcement status: for a conservation expectation backed by a sensor,
  // report the drift actually observed across the run so far (drift ≈ losses).
  const liveStatus = (ruleId: string): { drift: number; active: boolean } | null => {
    if (ruleId !== 'conservation.energy') return null;
    const energyReadings = definition.measurements
      .filter((m) => m.kind === 'energy')
      .map((m) => readings[m.id])
      .filter((r): r is NonNullable<typeof r> => !!r && r.max > 1e-9);
    if (energyReadings.length === 0) return null;
    const drift = Math.max(...energyReadings.map((r) => (r.max - r.min) / r.max)) * 100;
    return { drift, active: true };
  };

  return (
    <div
      className={`pointer-events-auto w-80 rounded-2xl border border-slate-200 bg-white/90 shadow-card backdrop-blur dark:border-slate-800 dark:bg-slate-900/90 ${className ?? ''}`}
    >
      <button
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center justify-between gap-2 px-4 py-3 text-left"
      >
        <span className="flex items-center gap-2 text-sm font-semibold text-slate-900 dark:text-slate-100">
          <BookOpenCheck className="h-4 w-4 text-blue-600 dark:text-blue-400" />
          Syllabus rules applied
        </span>
        <span className="flex items-center gap-2">
          <span className="rounded-full bg-blue-100 px-2 py-0.5 text-xs font-medium text-blue-700 dark:bg-blue-950/60 dark:text-blue-300">
            {plan.resolutions.length}
          </span>
          {open ? <ChevronDown className="h-4 w-4 text-slate-400" /> : <ChevronUp className="h-4 w-4 text-slate-400" />}
        </span>
      </button>

      {open && (
        <div className="max-h-[42vh] space-y-4 overflow-y-auto border-t border-slate-200 px-4 py-3 dark:border-slate-800">
          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Physics rules in effect
            </h4>
            <div className="space-y-2">
              {plan.resolutions.map((r) => {
                const topics = findSyllabusEntriesForNode(r.nodeId);
                const meta = ROLE_META[r.role];
                return (
                  <div
                    key={r.nodeId}
                    className="rounded-xl border border-slate-200/70 bg-slate-50/70 p-2.5 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <p className="text-sm font-medium leading-snug text-slate-800 dark:text-slate-100">
                        {r.nodeName}
                      </p>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${meta.cls}`}
                      >
                        {meta.label}
                      </span>
                    </div>
                    {topics.length > 0 && (
                      <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                        {topics.map((t) => `${t.topicCode}: ${t.topic}`).join(' · ')}
                      </p>
                    )}
                    <p className="mt-0.5 truncate text-[11px] text-slate-400 dark:text-slate-500">
                      {r.reference}
                    </p>
                  </div>
                );
              })}
            </div>
          </div>

          {plan.conservationExpectations.length > 0 && (
            <div>
              <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                Conservation tracked by the engine
              </h4>
              <div className="space-y-1.5">
                {plan.conservationExpectations.map((c) => {
                  const live = liveStatus(c.ruleId);
                  return (
                    <div
                      key={c.ruleId}
                      className="rounded-xl border border-amber-200/70 bg-amber-50/70 p-2.5 dark:border-amber-950 dark:bg-amber-950/30"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-amber-900 dark:text-amber-200">{c.name}</p>
                        {live && (
                          <span
                            className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium ${
                              live.drift < 0.5
                                ? 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300'
                                : live.drift < 3
                                  ? 'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300'
                                  : 'bg-red-100 text-red-700 dark:bg-red-950/60 dark:text-red-300'
                            }`}
                          >
                            {live.drift < 0.5 ? 'holding' : `ΔE ${live.drift.toFixed(1)}%`}
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-amber-700/80 dark:text-amber-300/70">{c.rationale}</p>
                    </div>
                  );
                })}
              </div>
            </div>
          )}

          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Solver
            </h4>
            <p className="rounded-xl border border-fuchsia-200/70 bg-fuchsia-50/70 p-2.5 text-sm font-medium text-fuchsia-900 dark:border-fuchsia-950 dark:bg-fuchsia-950/30 dark:text-fuchsia-200">
              {plan.solverName}
            </p>
            <p className="mt-1 text-[11px] text-slate-400 dark:text-slate-500">{plan.solver.rationale}</p>
          </div>

          <div>
            <h4 className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
              Boundaries & initial conditions
            </h4>
            <details className="group text-xs text-slate-500 dark:text-slate-400">
              <summary className="cursor-pointer list-none text-slate-600 dark:text-slate-300">
                {plan.boundaryConditions.length} boundary, {plan.initialConditions.length} initial
              </summary>
              <ul className="mt-1.5 space-y-1">
                {plan.boundaryConditions.map((b) => (
                  <li key={b}>· {b}</li>
                ))}
                {plan.initialConditions.map((ic) => (
                  <li key={ic}>· {ic}</li>
                ))}
              </ul>
            </details>
          </div>

          <p className="text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">{plan.engineNote}</p>
        </div>
      )}
    </div>
  );
}