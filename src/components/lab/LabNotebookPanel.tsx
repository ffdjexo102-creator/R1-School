'use client';

// ─── LabNotebookPanel — the hands-on lab workflow ─────────────────────────────
// Three tabs on the right side of the experiment page:
//   Data    — capture runs with the virtual instruments, build a trial table
//   Rules   — verify each syllabus rule of the experiment against your data
//             (measured vs predicted, % difference, verdict)
//   Report  — auto-generated lab report (Aim → Method → Data → Analysis →
//             Conclusion) you can download as Markdown
// Trials are stored in the panel state; reset when the experiment reloads.

import { useEffect, useMemo, useRef, useState } from 'react';
import { BookOpen, ClipboardList, Download, NotebookPen, X } from 'lucide-react';
import { useLab } from '@/context/LabContext';
import {
  buildLabReportMarkdown,
  buildRuleVerdicts,
  captureTrial,
  type RuleVerdict,
  type TrialRecord,
} from '@/lib/lab/labNotebook';

const fmt = (v: number | null | undefined, digits = 3): string => {
  if (v === null || v === undefined || !Number.isFinite(v)) return '—';
  return v.toFixed(digits).replace(/\.?0+$/, '');
};

const VERDICT_BADGE: Record<RuleVerdict['verdict'], string> = {
  verified: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/60 dark:text-emerald-300',
  deviation:
    'bg-amber-100 text-amber-700 dark:bg-amber-950/60 dark:text-amber-300',
  'insufficient-data': 'bg-slate-100 text-slate-500 dark:bg-slate-800 dark:text-slate-400',
};

type Tab = 'data' | 'rules' | 'report';

export function LabNotebookPanel({ definitionKey }: { definitionKey: string }) {
  const { definition, time, readings, landed } = useLab();
  const [open, setOpen] = useState(false);
  const [tab, setTab] = useState<Tab>('data');
  const [trials, setTrials] = useState<TrialRecord[]>([]);
  const trialSeq = useRef(1);

  // a fresh experiment = a fresh notebook
  useEffect(() => {
    setTrials([]);
    trialSeq.current = 1;
    setOpen(false);
  }, [definitionKey]);

  const verdicts = useMemo(
    () => (definition ? buildRuleVerdicts(definition, trials, readings) : []),
    [definition, trials, readings],
  );

  if (!definition) return null;

  const recordRun = () => {
    setTrials((prev) => [...prev, captureTrial(definition, time, readings, trialSeq.current++)]);
  };

  const downloadReport = () => {
    const md = buildLabReportMarkdown(definition, trials, verdicts);
    const blob = new Blob([md], { type: 'text/markdown;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `lab-report-${definition.id}.md`;
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <>
      {/* open button (below the top control bar) */}
      <button
        onClick={() => setOpen((o) => !o)}
        className={`absolute right-4 top-24 z-20 flex items-center gap-2 rounded-xl border px-3 py-2 text-sm font-medium shadow-card backdrop-blur transition ${
          open
            ? 'border-blue-300 bg-blue-600 text-white dark:border-blue-700'
            : 'border-slate-200 bg-white/85 text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900/85 dark:text-slate-200 dark:hover:bg-slate-800'
        }`}
      >
        <NotebookPen className="h-4 w-4" />
        Lab notebook
        {trials.length > 0 && (
          <span className="rounded-full bg-blue-100 px-1.5 py-0.5 text-[10px] font-semibold text-blue-700 dark:bg-blue-900 dark:text-blue-200">
            {trials.length}
          </span>
        )}
      </button>

      {open && (
        <div className="absolute bottom-4 right-4 top-28 z-20 flex w-[22rem] max-w-[90vw] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white/95 shadow-elevated backdrop-blur dark:border-slate-800 dark:bg-slate-900/95">
          {/* header */}
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <div className="flex items-center gap-2">
              <NotebookPen className="h-4 w-4 text-blue-600 dark:text-blue-400" />
              <h3 className="text-sm font-semibold text-slate-900 dark:text-slate-100">Lab notebook</h3>
            </div>
            <button
              onClick={() => setOpen(false)}
              className="rounded-lg p-1 text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {/* tabs */}
          <div className="flex border-b border-slate-200 text-sm dark:border-slate-800">
            {(
              [
                ['data', 'Data', ClipboardList],
                ['rules', 'Rules', BookOpen],
                ['report', 'Report', Download],
              ] as const
            ).map(([key, label, Icon]) => (
              <button
                key={key}
                onClick={() => setTab(key)}
                className={`flex flex-1 items-center justify-center gap-1.5 px-2 py-2.5 font-medium transition ${
                  tab === key
                    ? 'border-b-2 border-blue-600 text-blue-600 dark:text-blue-400'
                    : 'text-slate-500 hover:text-slate-700 dark:text-slate-400 dark:hover:text-slate-200'
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {label}
              </button>
            ))}
          </div>

          <div className="flex-1 overflow-y-auto p-4">
            {/* ── DATA tab ─────────────────────────────────────────────────── */}
            {tab === 'data' && (
              <div className="space-y-4">
                <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                  <p className="mb-2 text-[11px] font-semibold uppercase tracking-wide text-slate-500 dark:text-slate-400">
                    Instruments
                  </p>
                  <div className="space-y-1 text-sm text-slate-600 dark:text-slate-300">
                    <p className="flex justify-between">
                      <span>Digital stopwatch</span>
                      <span className="font-mono text-slate-900 dark:text-slate-100">{fmt(time)} s</span>
                    </p>
                    {definition.measurements.slice(0, 4).map((m) => {
                      const r = readings[m.id];
                      return (
                        <p key={m.id} className="flex justify-between">
                          <span>{m.label}</span>
                          <span className="font-mono text-slate-900 dark:text-slate-100">
                            {fmt(r?.latest?.v)} {m.unit}
                          </span>
                        </p>
                      );
                    })}
                  </div>
                </div>

                {landed && (
                  <p className="rounded-xl border border-amber-300 bg-amber-50 px-3 py-2 text-xs text-amber-800 dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-300">
                    The object landed — the run auto-paused. Record this run.
                  </p>
                )}

                <div className="flex gap-2">
                  <button
                    onClick={recordRun}
                    className="flex flex-1 items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
                  >
                    <ClipboardList className="h-4 w-4" />
                    Record run
                  </button>
                  <button
                    onClick={() => setTrials([])}
                    disabled={trials.length === 0}
                    className="rounded-xl border border-slate-200 px-3 py-2 text-sm font-medium text-slate-600 transition hover:bg-slate-50 disabled:opacity-40 dark:border-slate-700 dark:text-slate-300 dark:hover:bg-slate-800"
                  >
                    Clear
                  </button>
                </div>

                {trials.length === 0 ? (
                  <p className="text-center text-xs text-slate-400 dark:text-slate-500">
                    No runs recorded yet. Run the experiment, then press “Record run” at the moment you want to
                    capture.
                  </p>
                ) : (
                  <div className="overflow-x-auto rounded-xl border border-slate-200 dark:border-slate-800">
                    <table className="w-full text-xs">
                      <thead>
                        <tr className="bg-slate-50 text-left text-slate-500 dark:bg-slate-800/60 dark:text-slate-400">
                          <th className="px-2 py-1.5 font-medium">Run</th>
                          <th className="px-2 py-1.5 font-medium">t (s)</th>
                          {definition.measurements.map((m) => (
                            <th key={m.id} className="px-2 py-1.5 font-medium">
                              {m.label}
                            </th>
                          ))}
                        </tr>
                      </thead>
                      <tbody>
                        {trials.map((tr) => (
                          <tr key={tr.id} className="border-t border-slate-100 text-slate-700 dark:border-slate-800 dark:text-slate-200">
                            <td className="px-2 py-1.5">{tr.id}</td>
                            <td className="px-2 py-1.5 font-mono">{fmt(tr.t)}</td>
                            {definition.measurements.map((m) => (
                              <td key={m.id} className="px-2 py-1.5 font-mono">
                                {fmt(tr.values[m.id])}
                              </td>
                            ))}
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </div>
                )}
              </div>
            )}

            {/* ── RULES tab ────────────────────────────────────────────────── */}
            {tab === 'rules' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Each run you record is checked against the syllabus rules the engine applies to this
                  experiment.
                </p>
                {verdicts.length === 0 && (
                  <p className="text-xs text-slate-400">No rule checks yet — record a run first.</p>
                )}
                {verdicts.map((v) => (
                  <div
                    key={v.ruleId}
                    className="rounded-xl border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                  >
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="text-sm font-medium text-slate-800 dark:text-slate-100">{v.ruleName}</p>
                        <p className="mt-0.5 font-mono text-[11px] text-slate-500 dark:text-slate-400">
                          {v.formula}
                        </p>
                      </div>
                      <span
                        className={`shrink-0 rounded-full px-2 py-0.5 text-[10px] font-medium uppercase ${VERDICT_BADGE[v.verdict]}`}
                      >
                        {v.verdict === 'insufficient-data' ? 'no data' : v.verdict}
                      </span>
                    </div>
                    {v.measured !== null && (
                      <div className="mt-2 grid grid-cols-3 gap-2 text-center text-xs">
                        <div className="rounded-lg bg-white/70 p-1.5 dark:bg-slate-900/50">
                          <p className="text-slate-400">Measured</p>
                          <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {fmt(v.measured)}
                            {v.uncertainty !== null ? `±${fmt(v.uncertainty, 2)}` : ''}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white/70 p-1.5 dark:bg-slate-900/50">
                          <p className="text-slate-400">Predicted</p>
                          <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {fmt(v.predicted)}
                          </p>
                        </div>
                        <div className="rounded-lg bg-white/70 p-1.5 dark:bg-slate-900/50">
                          <p className="text-slate-400">Diff</p>
                          <p className="font-mono font-semibold text-slate-800 dark:text-slate-100">
                            {v.diffPct !== null ? `${fmt(v.diffPct, 2)}%` : '—'}
                          </p>
                        </div>
                      </div>
                    )}
                    <p className="mt-2 text-[11px] text-slate-400 dark:text-slate-500">{v.detail}</p>
                  </div>
                ))}
              </div>
            )}

            {/* ── REPORT tab ───────────────────────────────────────────────── */}
            {tab === 'report' && (
              <div className="space-y-3">
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Auto-generated from your trials and rule checks — download it as Markdown and hand it in.
                </p>
                <button
                  onClick={downloadReport}
                  disabled={trials.length === 0}
                  className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-500 disabled:opacity-40"
                >
                  <Download className="h-4 w-4" />
                  Download report (.md)
                </button>
                <pre className="max-h-80 overflow-auto whitespace-pre-wrap rounded-xl border border-slate-200 bg-slate-50 p-3 font-mono text-[11px] leading-relaxed text-slate-600 dark:border-slate-800 dark:bg-slate-950/60 dark:text-slate-300">
                  {buildLabReportMarkdown(definition, trials, verdicts)}
                </pre>
              </div>
            )}
          </div>
        </div>
      )}
    </>
  );
}