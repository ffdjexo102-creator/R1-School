'use client';

import { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import {
  ArrowLeft,
  Check,
  ChevronDown,
  FlaskConical,
  Info,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  X,
} from 'lucide-react';
import type { SimulationDefinition, LabActivity } from '@/lib/phet/types';
import { categoryLabel, difficultyLabel } from '@/lib/phet/registry';
import { getExperienceForSim, getProgressForSim, toggleActivityCompletion, saveNotesForSim, getCompletionPercent } from '@/lib/phet/experiences';
import { buildSimulationAiContext } from '@/lib/phet/aiContext';
import { SimBridge, waitForSimBridge, type BridgeStatus } from '@/lib/phet/simBridge';
import { recordSimulationLaunch } from '@/lib/phet/recent';
import { sendGeminiStreamingMessage } from '@/lib/ai/gemini';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Tabs, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { R1Empty, R1Meter } from '@/components/r1/R1';
import { R1Field, R1Textarea } from '@/components/r1/R1Forms';
import { LabLTRBoundary } from '@/components/labs/LabLTRBoundary';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import { cn } from '@/lib/utils';

type PanelTab = 'overview' | 'lab' | 'notes' | 'ai';

interface ChatEntry {
  role: 'user' | 'assistant';
  content: string;
}

const ACTIVITY_LABELS: Record<LabActivity['kind'], string> = {
  exploration: 'Exploration',
  guided: 'Guided',
  challenge: 'Challenge',
  investigation: 'Investigation',
  questions: 'Questions',
  conclusion: 'Conclusion',
};

export function SimulationWorkspace({ sim }: { sim: SimulationDefinition }) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const bridgeRef = useRef<SimBridge | null>(null);
  const stopWaitRef = useRef<(() => void) | null>(null);

  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('loading');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>('lab');
  const [panelOpen, setPanelOpen] = useState(true);
  const [expandedActivities, setExpandedActivities] = useState<Set<string>>(new Set([`${sim.id}-exploration`]));
  const [aiMessages, setAiMessages] = useState<ChatEntry[]>([]);
  // Shared "tutor" selection — same account-level model as Study Assistance.
  const tutorModels = useModelSelection('tutor');
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);
  const [progress, setProgress] = useState(() => getProgressForSim(sim.id));
  const [notes, setNotes] = useState(() => getProgressForSim(sim.id).notes);
  const [completion, setCompletion] = useState(() => getCompletionPercent(sim.id));

  const experience = getExperienceForSim(sim.id);
  const aiContext = buildSimulationAiContext(sim);

  useEffect(() => {
    recordSimulationLaunch(sim.id, sim.title);
  }, [sim.id, sim.title]);

  useEffect(() => {
    setProgress(getProgressForSim(sim.id));
    setNotes(getProgressForSim(sim.id).notes);
    setCompletion(getCompletionPercent(sim.id));
  }, [sim.id]);

  const connectBridge = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    stopWaitRef.current?.();
    stopWaitRef.current = waitForSimBridge(frame, (status) => {
      setBridgeStatus(status);
      if (status === 'ready') {
        bridgeRef.current = new SimBridge(frame);
        setIsPlaying(bridgeRef.current.isPlaying);
      }
    });
  }, []);

  useEffect(() => {
    connectBridge();
    return () => stopWaitRef.current?.();
  }, [connectBridge]);

  useEffect(() => {
    const onFsChange = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFsChange);
    return () => document.removeEventListener('fullscreenchange', onFsChange);
  }, []);

  const togglePlay = () => {
    const bridge = bridgeRef.current;
    if (!bridge || bridgeStatus !== 'ready') return;
    if (isPlaying) {
      bridge.pause();
      setIsPlaying(false);
    } else {
      bridge.play();
      setIsPlaying(true);
    }
  };
  const stepOnce = () => {
    const bridge = bridgeRef.current;
    if (!bridge || bridgeStatus !== 'ready') return;
    if (isPlaying) bridge.pause();
    bridge.step();
    setIsPlaying(false);
  };
  const resetSim = () => {
    const bridge = bridgeRef.current;
    if (!bridge || bridgeStatus !== 'ready') return;
    bridge.reset();
    setIsPlaying(true);
  };
  const toggleFullscreen = () => {
    const el = viewportRef.current;
    if (!el) return;
    if (document.fullscreenElement) void document.exitFullscreen();
    else void el.requestFullscreen().catch(() => undefined);
  };

  const toggleActivity = (actId: string) => {
    setExpandedActivities((prev) => {
      const next = new Set(prev);
      if (next.has(actId)) next.delete(actId);
      else next.add(actId);
      return next;
    });
  };

  const handleToggleComplete = (actId: string) => {
    const next = toggleActivityCompletion(sim.id, actId);
    setProgress(next[sim.id] ?? { completedActivities: [], notes: '' });
    setCompletion(getCompletionPercent(sim.id));
  };

  const handleNotesChange = (v: string) => {
    setNotes(v);
    saveNotesForSim(sim.id, v);
  };

  const sendAiMessage = () => {
    const text = aiInput.trim();
    if (!text || aiBusy) return;
    setAiInput('');
    setAiBusy(true);
    const history: ChatEntry[] =
      aiMessages.length === 0
        ? [{ role: 'user', content: aiContext.systemBlock }, { role: 'user', content: text }]
        : [...aiMessages, { role: 'user', content: text }];
    setAiMessages([...history, { role: 'assistant', content: '' }]);
    void sendGeminiStreamingMessage(
      {
        ...(tutorModels.state?.selection?.modelId ? { model: tutorModels.state.selection.modelId } : {}),
        persona: 'math_physics',
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
      },
      (chunk) => {
        setAiMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = { role: 'assistant', content: next[next.length - 1].content + chunk };
          return next;
        });
      },
      () => setAiBusy(false),
      (error) => {
        setAiBusy(false);
        setAiMessages((prev) => [...prev.slice(0, -1), { role: 'assistant', content: `⚠️ ${error}` }]);
      }
    );
  };

  const simSrc = sim.launchUrl ?? (sim.origin === 'r1' ? `/r1sims/${sim.id}/${sim.file}` : `/phet/sims/${sim.id}/${sim.file}`);
  // Bridge is optional — PhET sim remains interactive via direct iframe even when R1's Play/Pause/Reset handle is not reachable.
  // Only hard-block when phet global is definitively missing in first 5s; timeout (unsupported) still leaves iframe usable.
  const bridgeUnavailable = bridgeStatus === 'unavailable';
  const controlsDisabled = bridgeStatus !== 'ready';
  const showBridgeNotice = bridgeStatus === 'unsupported';

  return (
    <LabLTRBoundary className="flex min-h-0 flex-col">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white px-4 py-3 dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/lab"
            aria-label="Back to Simulation Library"
            className="inline-flex h-9 w-9 shrink-0 items-center justify-center rounded-[6px] border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-[15px] font-semibold tracking-tight text-slate-900 dark:text-white">{sim.title}</h1>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span>{categoryLabel(sim.category)}</span>
              <span>·</span>
              <span>{difficultyLabel(sim.difficulty)}</span>
              <span>·</span>
              <span>{sim.educationalLevel}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">PhET v{sim.version}</span>
              {sim.verified && <span className="text-[11px] text-slate-400">· Verified</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="mr-2 hidden items-center gap-2 sm:flex">
            <span className="text-xs text-slate-500">{completion}% complete</span>
            <div className="r1-meter w-20" aria-hidden="true">
              <span style={{ width: `${completion}%` }} />
            </div>
          </div>
          <Button variant={isPlaying ? 'secondary' : 'default'} size="sm" onClick={togglePlay} disabled={controlsDisabled} className={isPlaying ? undefined : 'bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200'}>
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <Button variant="outline" size="sm" onClick={stepOnce} disabled={controlsDisabled}>
            <StepForward className="h-3.5 w-3.5" /> Step
          </Button>
          <Button variant="outline" size="sm" onClick={resetSim} disabled={controlsDisabled}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          <Button variant="outline" size="icon" onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* Single scroll owner: the page (app layout main) scrolls the whole
          workspace. The side panel sticks but never scrolls internally, so
          the page and the panel can never fight over vertical scroll. */}
      <div className="grid min-h-0 flex-1 items-start gap-4 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_400px]">
        {/* Viewport + Experience below */}
        <div className="flex min-h-0 flex-col gap-4">
          <div
            ref={viewportRef}
            className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden rounded-lg border border-slate-200 bg-slate-950 dark:border-slate-800 sm:min-h-[420px]"
          >
            <div className="relative aspect-[834/504] w-full max-h-full">
              <iframe ref={iframeRef} src={simSrc} title={sim.title} onLoad={connectBridge} className="h-full w-full" allow="fullscreen" loading="eager" />
            </div>
            {bridgeStatus === 'loading' && (
              <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80 text-slate-100">
                <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-white" />
                <p className="text-sm font-medium">Starting simulation…</p>
              </div>
            )}
            {bridgeUnavailable && (
              <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 p-8 text-center text-slate-100">
                <FlaskConical className="h-8 w-8 text-slate-400" />
                <p className="text-sm font-medium">Simulation unavailable</p>
                <p className="max-w-md text-xs text-slate-400">The PhET build could not be loaded. Check that the simulation file exists in public/phet and that the production server serves it. Relaunch from the Lab.</p>
                <Link href="/lab" className="mt-2 text-xs font-semibold text-slate-100 underline underline-offset-4">
                  Back to Physics Lab
                </Link>
              </div>
            )}
            {showBridgeNotice && (
              <p className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-center gap-2 rounded-[6px] border border-slate-200 bg-white px-3 py-2 text-xs font-medium text-slate-600 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-300">
                <Info className="h-3.5 w-3.5 shrink-0" aria-hidden="true" />
                Direct simulation controls active — R1 Play/Pause is unavailable for this build.
              </p>
            )}
          </div>

          {/* Quick stats bar */}
          <div className="flex flex-wrap gap-2 rounded-lg border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Lab progress</span>
            <span className="text-slate-500">
              {progress.completedActivities.length}/{experience?.totalActivities ?? 6} activities · {experience?.estimatedTotalMinutes ?? 70} min total
            </span>
            <span className="ml-auto flex items-center gap-1.5 tabular-nums">
              <span className="h-1.5 w-1.5 rounded-full bg-primary" aria-hidden="true" /> {completion}% complete
            </span>
          </div>
        </div>

        {/* Side panel — sticks beside the viewport on desktop with its natural
            height; its content flows with the page scroll (no inner scroll
            region, no viewport-height cap). overflow-hidden only clips to
            the rounded corners. */}
        {panelOpen ? (
          <aside className="flex min-h-0 flex-col overflow-hidden rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4">
            <div className="flex items-center justify-between gap-2 border-b border-slate-200 px-3 py-2 dark:border-slate-800">
              <Tabs value={panelTab} onValueChange={(v) => setPanelTab(v as PanelTab)} className="min-w-0 flex-1 space-y-0">
                <TabsList className="gap-4 border-b-0">
                  {([
                    { id: 'overview', label: 'Overview' },
                    { id: 'lab', label: 'Lab' },
                    { id: 'notes', label: 'Notes' },
                    { id: 'ai', label: 'AI Tutor' },
                  ] as { id: PanelTab; label: string }[]).map((t) => (
                    <TabsTrigger key={t.id} value={t.id}>
                      {t.label}
                    </TabsTrigger>
                  ))}
                </TabsList>
              </Tabs>
              <button
                onClick={() => setPanelOpen(false)}
                aria-label="Hide lab panel"
                className="shrink-0 rounded-[6px] p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            {/* Panel body — flows with the page; the page is the single scroll
                owner for every tab (overview, lab, notes, AI). */}
            <div className="min-h-0 flex-1">
              {panelTab === 'overview' && (
                <div className="space-y-5 p-4">
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Introduction</h2>
                    <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">{sim.description}</p>
                    <p className="mt-2 text-[11px] text-slate-500">
                      {categoryLabel(sim.category)} · {difficultyLabel(sim.difficulty)} · PhET v{sim.version}{sim.verified && ' · Verified'}
                    </p>
                  </section>
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Learning objectives</h2>
                    <ul className="space-y-1.5">
                      {sim.objectives.map((o) => (
                        <li key={o} className="flex gap-2 text-[13px] leading-snug text-slate-600 dark:text-slate-300">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-400" />
                          {o}
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Key concepts</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {sim.subjects.map((s) => (
                        <span key={s} className="rounded-[6px] border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-600 dark:border-slate-700 dark:text-slate-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Equations</h2>
                    <div className="space-y-3">
                      {sim.equations.map((eq) => (
                        <div key={eq.latex} className="rounded-lg border border-slate-200 p-3 dark:border-slate-800">
                          <div className="overflow-x-auto text-sm" dir="ltr">
                            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>{`$$${eq.latex}$$`}</ReactMarkdown>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{eq.description}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Variables</h2>
                    <div className="grid grid-cols-2 gap-2">
                      {sim.variables.map((v) => (
                        <div key={v.symbol} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-800">
                          <p className="text-[13px] font-semibold tabular-nums" dir="ltr">{v.symbol}</p>
                          <p className="text-[11px] text-slate-500">
                            {v.name} ({v.unit})
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="r1-section-label mb-2 text-slate-400 dark:text-slate-500">Screens</h2>
                    <p className="text-xs text-slate-500">{sim.screens.join(' · ')}</p>
                    <p className="mt-1 text-[11px] tabular-nums text-slate-400" dir="ltr">Launch URL: {sim.launchUrl ?? sim.file}</p>
                  </section>
                </div>
              )}

              {panelTab === 'lab' && experience && (
                <div className="p-4">
                  <div className="mb-3 border-t-2 border-slate-900 pt-4 dark:border-slate-100">
                    <R1Meter
                      value={(progress.completedActivities.length / experience.totalActivities) * 100}
                      label="Lab activities"
                      detail={`${progress.completedActivities.length}/${experience.totalActivities}`}
                    />
                    <p className="mt-1.5 text-[11px] text-slate-500">{experience.estimatedTotalMinutes} min total · Check off as you complete</p>
                  </div>
                  <ol className="mt-1">
                    {experience.activities.map((act, ai) => {
                      const isExpanded = expandedActivities.has(act.id);
                      const isDone = progress.completedActivities.includes(act.id);
                      return (
                        <li key={act.id} className="border-t border-slate-200 py-3 last:border-b dark:border-slate-800">
                          <div className="flex w-full items-center gap-3 text-left">
                            <span
                              role="checkbox"
                              aria-checked={isDone}
                              tabIndex={0}
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleComplete(act.id);
                              }}
                              onKeyDown={(e) => {
                                if (e.key === ' ' || e.key === 'Enter') {
                                  e.preventDefault();
                                  handleToggleComplete(act.id);
                                }
                              }}
                              className={cn('flex h-4 w-4 shrink-0 cursor-pointer items-center justify-center rounded-[4px] border transition-colors', isDone ? 'border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900' : 'border-slate-300 bg-white text-transparent dark:border-slate-600 dark:bg-slate-900')}
                              aria-label={isDone ? 'Mark incomplete' : 'Mark complete'}
                            >
                              <Check className="h-3 w-3" aria-hidden="true" />
                            </span>
                            <button
                              onClick={() => toggleActivity(act.id)}
                              aria-expanded={isExpanded}
                              className="flex min-w-0 flex-1 items-center gap-3 text-left"
                            >
                              <span className="min-w-0 flex-1">
                                <span className="block truncate text-[14px] font-semibold text-slate-800 dark:text-slate-100">{act.title}</span>
                                <span className="mt-0.5 block truncate text-xs text-slate-500">
                                  {ACTIVITY_LABELS[act.kind]} · {act.estimatedMinutes} min{isDone && ' · Done'}
                                </span>
                              </span>
                              <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-300 transition', isExpanded && 'rotate-180')} aria-hidden="true" />
                            </button>
                          </div>
                          {isExpanded && (
                            <div className="mt-2 space-y-3 border-t border-slate-200 pl-7 pt-3 dark:border-slate-800">
                              <p className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">{act.description}</p>
                              {act.instructions.length > 0 && (
                                <div>
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">Instructions</h4>
                                  <ol className="list-decimal space-y-1 pl-4 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                    {act.instructions.map((inst, i) => (
                                      <li key={i}>{inst}</li>
                                    ))}
                                  </ol>
                                </div>
                              )}
                              {act.tasks.length > 0 && (
                                <div>
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">Tasks</h4>
                                  <ul className="space-y-1">
                                    {act.tasks.map((t, i) => (
                                      <li key={i} className="flex gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        <span className="mt-1 h-1 w-1 shrink-0 rounded-full bg-slate-400" />
                                        {t}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.questions && act.questions.length > 0 && (
                                <div>
                                  <h4 className="r1-section-label mb-1 text-slate-400 dark:text-slate-500">Questions</h4>
                                  <ul className="space-y-1">
                                    {act.questions.map((q, i) => (
                                      <li key={i} className="flex gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        <span className="text-[11px] tabular-nums text-slate-400">{i + 1}.</span>
                                        {q}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.challenges && act.challenges.length > 0 && (
                                <div>
                                  <h4 className="r1-section-label mb-1 text-slate-400 dark:text-slate-500">Challenges</h4>
                                  <ul className="space-y-1">
                                    {act.challenges.map((c, i) => (
                                      <li key={i} className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        • {c}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.expectedObservations && act.expectedObservations.length > 0 && (
                                <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                                  <h4 className="mb-1 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Expected observations</h4>
                                  <ul className="space-y-1">
                                    {act.expectedObservations.map((o, i) => (
                                      <li key={i} className="text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        {o}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.reflectionPrompts && act.reflectionPrompts.length > 0 && (
                                <div>
                                  <h4 className="r1-section-label mb-1 text-slate-400 dark:text-slate-500">Reflection</h4>
                                  <ul className="space-y-1">
                                    {act.reflectionPrompts.map((r, i) => (
                                      <li key={i} className="text-xs italic leading-relaxed text-slate-500">
                                        {r}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                            </div>
                          )}
                        </li>
                      );
                    })}
                  </ol>
                </div>
              )}

              {panelTab === 'notes' && (
                <div className="space-y-4 p-4">
                  <div>
                    <h2 className="r1-section-label mb-1 text-slate-400 dark:text-slate-500">Lab notes</h2>
                    <p className="text-xs text-slate-500">Record variables, measurements, observations, hypotheses, results and conclusions. Saved locally per simulation.</p>
                  </div>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {sim.variables.slice(0, 4).map((v) => (
                        <div key={v.symbol} className="rounded-lg border border-slate-200 px-3 py-2 dark:border-slate-700">
                          <p className="text-xs font-semibold tabular-nums" dir="ltr">{v.symbol}</p>
                          <p className="text-[11px] text-slate-500">{v.name}</p>
                        </div>
                      ))}
                    </div>
                    <R1Field label="Variables & controls tested" htmlFor="sim-lab-notes">
                      <R1Textarea
                        id="sim-lab-notes"
                        value={notes}
                        onChange={(e) => handleNotesChange(e.target.value)}
                        placeholder={"Example:\n- Independent: launch angle θ = 30°, 45°, 60°\n- Dependent: range R (m)\n- Controls: v₀ = 10 m/s, g = 9.8, no air resistance\n- Observations: ..."}
                        className="min-h-[220px] text-xs leading-relaxed"
                        dir="ltr"
                      />
                    </R1Field>
                    <div className="border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                      <p className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">Tip</p>
                      <p className="mt-1 text-xs leading-relaxed text-slate-600 dark:text-slate-300">Use the activities in the Lab tab as a checklist. Check off each activity when done and keep notes here for your lab report or revision.</p>
                    </div>
                  </div>
                </div>
              )}

              {/* AI mini-thread — messages flow with the page scroll; no
                  inner scroll region so the page owns vertical scroll. */}
              {panelTab === 'ai' && (
                <div className="flex flex-col p-4">
                  <p className="mb-3 text-xs leading-relaxed text-slate-500">The AI Tutor knows you are in <strong>{sim.title}</strong> and can explain its variables, equations and physics.</p>
                  {/* Shared per-feature model selector (tutor) */}
                  <div className="mb-3">
                    <ModelSelector
                      state={tutorModels.state}
                      loading={tutorModels.loading}
                      saving={tutorModels.saving}
                      select={tutorModels.select}
                      className="w-full"
                    />
                  </div>
                  <div className="space-y-3">
                    {aiMessages.length === 0 && (
                      <R1Empty
                        title="Ask anything."
                        body="E.g. “Why does range peak at 45° without air resistance?”"
                      />
                    )}
                    {aiMessages.map((m, i) => (
                      <div key={i} className={cn('rounded-lg border px-3 py-2.5 text-[13px] leading-relaxed', m.role === 'user' ? 'ml-6 border-slate-900 bg-slate-900 text-white dark:border-slate-100 dark:bg-slate-100 dark:text-slate-900' : 'mr-6 border-slate-200 bg-white text-slate-700 dark:border-slate-800 dark:bg-slate-900 dark:text-slate-300')}>
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>{m.content || '…'}</ReactMarkdown>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <Input
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) sendAiMessage();
                      }}
                      placeholder="Ask the AI Tutor…"
                      aria-label="Ask the AI Tutor"
                      className="h-10 flex-1 text-[13px]"
                    />
                    <Button size="sm" className="h-10 gap-1.5 text-xs bg-slate-900 text-white hover:bg-slate-800 dark:bg-slate-100 dark:text-slate-900 dark:hover:bg-slate-200" onClick={sendAiMessage} disabled={aiBusy || !aiInput.trim()}>
                      {aiBusy ? '…' : 'Ask'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        ) : (
          <Button variant="outline" size="sm" onClick={() => setPanelOpen(true)} className="hidden h-fit gap-1.5 text-xs lg:inline-flex">
            <Info className="h-3.5 w-3.5" aria-hidden="true" /> Show lab panel
          </Button>
        )}
      </div>
    </LabLTRBoundary>
  );
}
