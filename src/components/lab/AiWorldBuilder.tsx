'use client';

// ─── AI World Builder — describe a physics scenario, get a runnable sim ─────

import { useState } from 'react';
import { Sparkles, Loader2, AlertTriangle, X, Play, Cpu, ShieldCheck } from 'lucide-react';
import { useLab } from '@/context/LabContext';
import type {
  AiBuildResult,
  AiWorldCapabilityUsage,
} from '@/lib/lab/aiWorldBuilder';

const EXAMPLES = [
  'Pendulum showing the period depends on rod length, not the bob mass',
  'Spring oscillator — measure period, spring force and energy over a cycle',
  'A block pushed on a track with friction — measure stopping distance vs speed',
  'Free fall from a height — measure fall time and energy conservation',
  'Projectile launched from a platform — measure range vs launch speed',
];

const STATUS_STYLES: Record<AiWorldCapabilityUsage['status'], string> = {
  supported: 'bg-emerald-100 text-emerald-700 dark:bg-emerald-950/50 dark:text-emerald-300',
  partial: 'bg-amber-100 text-amber-700 dark:bg-amber-950/50 dark:text-amber-300',
  planned: 'bg-rose-100 text-rose-700 dark:bg-rose-950/50 dark:text-rose-300',
};

export function AiWorldBuilder() {
  const { engine, refreshDefinition, select } = useLab();
  const [open, setOpen] = useState(false);
  const [prompt, setPrompt] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [result, setResult] = useState<AiBuildResult | null>(null);

  const generate = async () => {
    if (!prompt.trim() || busy) return;
    setBusy(true);
    setError(null);
    setResult(null);
    try {
      const res = await fetch('/api/lab/generate', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ prompt: prompt.trim() }),
      });
      const data = await res.json();
      if (!res.ok || !data.definition) {
        setError(data?.error ?? 'Generation failed — try again.');
        return;
      }
      setResult(data as AiBuildResult);
    } catch {
      setError('Network error — could not reach the generator.');
    } finally {
      setBusy(false);
    }
  };

  const loadIntoSim = () => {
    if (!result || !engine) return;
    engine.load(result.definition, result.definition.runtime);
    refreshDefinition();
    select(null);
    setOpen(false);
    setResult(null);
  };

  if (!open) {
    return (
      <button
        onClick={() => setOpen(true)}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-3 py-2 text-sm font-medium text-white transition hover:opacity-90"
      >
        <Sparkles className="h-4 w-4" />
        Generate a world with AI
      </button>
    );
  }

  return (
    <div className="space-y-3 rounded-2xl border border-blue-200 bg-blue-50/60 p-3 dark:border-blue-900 dark:bg-blue-950/30">
      <div className="flex items-center justify-between">
        <h3 className="flex items-center gap-1.5 text-xs font-semibold uppercase tracking-wide text-blue-700 dark:text-blue-300">
          <Sparkles className="h-3.5 w-3.5" />
          AI World Builder
        </h3>
        <button
          onClick={() => {
            setOpen(false);
            setResult(null);
            setError(null);
          }}
          className="rounded-md p-1 text-slate-400 transition hover:bg-slate-200 dark:hover:bg-slate-800"
          title="Close"
        >
          <X className="h-4 w-4" />
        </button>
      </div>

      <textarea
        value={prompt}
        onChange={(e) => setPrompt(e.target.value)}
        rows={3}
        placeholder="Describe a physics scenario, e.g. 'A spring oscillator with two different masses…'"
        className="w-full resize-none rounded-xl border border-slate-200 bg-white px-3 py-2 text-sm dark:border-slate-700 dark:bg-slate-800"
      />

      <div className="flex flex-wrap gap-1.5">
        {EXAMPLES.map((ex) => (
          <button
            key={ex}
            onClick={() => setPrompt(ex)}
            className="rounded-full border border-slate-200 bg-white px-2 py-0.5 text-[11px] text-slate-600 transition hover:border-blue-400 hover:text-blue-600 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
          >
            {ex.length > 42 ? `${ex.slice(0, 42)}…` : ex}
          </button>
        ))}
      </div>

      <button
        onClick={() => void generate()}
        disabled={busy || !prompt.trim()}
        className="flex w-full items-center justify-center gap-2 rounded-xl bg-gradient-to-r from-blue-600 to-purple-600 px-3 py-2 text-sm font-medium text-white transition hover:opacity-90 disabled:opacity-50"
      >
        {busy ? <Loader2 className="h-4 w-4 animate-spin" /> : <Sparkles className="h-4 w-4" />}
        {busy ? 'Generating world…' : 'Generate world'}
      </button>

      {error && (
        <p className="flex items-start gap-1.5 rounded-lg bg-red-50 p-2 text-xs text-red-600 dark:bg-red-950/40 dark:text-red-400">
          <AlertTriangle className="mt-0.5 h-3.5 w-3.5 shrink-0" />
          {error}
        </p>
      )}

      {result && (
        <div className="space-y-2 rounded-xl border border-slate-200 bg-white p-3 dark:border-slate-700 dark:bg-slate-900">
          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">{result.definition.title}</p>
          <p className="text-xs leading-relaxed text-slate-500 dark:text-slate-300">{result.explanation}</p>

          <div className="flex flex-wrap gap-1">
            {result.capabilities.map((c) => (
              <span
                key={c.id}
                className={`rounded-full px-2 py-0.5 text-[10px] font-medium ${STATUS_STYLES[c.status]}`}
                title={c.description || c.name}
              >
                {c.name}
              </span>
            ))}
          </div>

          {result.warnings.length > 0 && (
            <ul className="space-y-1">
              {result.warnings.map((w) => (
                <li
                  key={w}
                  className="flex items-start gap-1.5 text-[11px] text-amber-600 dark:text-amber-400"
                >
                  <AlertTriangle className="mt-0.5 h-3 w-3 shrink-0" />
                  {w}
                </li>
              ))}
            </ul>
          )}

          {/* Engine plan — canonical capabilities the LabEngine will execute */}
          <div className="rounded-lg border border-slate-200 bg-slate-50 p-2.5 dark:border-slate-800 dark:bg-slate-800/60">
            <p className="flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400">
              <Cpu className="h-3 w-3" /> Engine plan — physics resolved from the capability graph
            </p>
            <div className="mt-1.5 flex flex-wrap gap-1">
              {result.enginePlan.resolutions.map((r) => (
                <span
                  key={r.nodeId}
                  title={`${r.nodeName} — ${r.reference} (${r.role})`}
                  className="rounded-full bg-white px-2 py-0.5 text-[10px] font-medium text-slate-600 ring-1 ring-slate-200 dark:bg-slate-900 dark:text-slate-300 dark:ring-slate-700"
                >
                  {r.nodeId}
                </span>
              ))}
            </div>
            <p className="mt-1.5 text-[10px] text-slate-500 dark:text-slate-400">
              Solver: <span className="font-semibold text-slate-700 dark:text-slate-200">{result.enginePlan.solverName}</span>
              {result.enginePlan.conservationExpectations.length > 0 && (
                <>
                  {' · '}
                  <span className="inline-flex items-center gap-0.5">
                    <ShieldCheck className="h-3 w-3 text-emerald-500" />
                    {result.enginePlan.conservationExpectations.map((c) => c.ruleId.replace('conservation.', '')).join(', ')}
                  </span>
                </>
              )}
            </p>
          </div>

          <button
            onClick={loadIntoSim}
            className="flex w-full items-center justify-center gap-2 rounded-xl bg-blue-600 px-3 py-2 text-sm font-medium text-white transition hover:bg-blue-500"
          >
            <Play className="h-4 w-4" />
            Load into simulation
          </button>
        </div>
      )}
    </div>
  );
}