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
  Bot,
  ChevronDown,
  CheckCircle2,
  Circle,
  FlaskConical,
  Info,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  StepForward,
  X,
  BookOpen,
  Target,
  Lightbulb,
  FileText,
  ClipboardList,
} from 'lucide-react';
import type { SimulationDefinition, LabActivity } from '@/lib/phet/types';
import { categoryLabel, difficultyLabel } from '@/lib/phet/registry';
import { getExperienceForSim, getProgressForSim, toggleActivityCompletion, saveNotesForSim, getCompletionPercent } from '@/lib/phet/experiences';
import { buildSimulationAiContext } from '@/lib/phet/aiContext';
import { SimBridge, waitForSimBridge, type BridgeStatus } from '@/lib/phet/simBridge';
import { recordSimulationLaunch } from '@/lib/phet/recent';
import { sendGeminiStreamingMessage } from '@/lib/ai/gemini';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type PanelTab = 'overview' | 'lab' | 'notes' | 'ai';

interface ChatEntry {
  role: 'user' | 'assistant';
  content: string;
}

const ACTIVITY_ICONS: Record<LabActivity['kind'], React.ReactNode> = {
  exploration: <BookOpen className="h-3.5 w-3.5" />,
  guided: <FlaskConical className="h-3.5 w-3.5" />,
  challenge: <Target className="h-3.5 w-3.5" />,
  investigation: <Lightbulb className="h-3.5 w-3.5" />,
  questions: <ClipboardList className="h-3.5 w-3.5" />,
  conclusion: <FileText className="h-3.5 w-3.5" />,
};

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

  const isExternal = sim.launchUrl?.startsWith('https://') ?? false;

  const connectBridge = useCallback(() => {
    const frame = iframeRef.current;
    if (!frame) return;
    // External (cheerpj/cdn) sims are cross-origin — no bridge, but still interactive via direct iframe interaction
    if (isExternal) {
      setBridgeStatus('unsupported');
      return;
    }
    stopWaitRef.current?.();
    stopWaitRef.current = waitForSimBridge(frame, (status) => {
      setBridgeStatus(status);
      if (status === 'ready') {
        bridgeRef.current = new SimBridge(frame);
        setIsPlaying(bridgeRef.current.isPlaying);
      }
    });
  }, [isExternal]);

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
      { persona: 'math_physics', messages: history.map((m) => ({ role: m.role, content: m.content })), stream: true },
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
  const bridgeUnavailable = !isExternal && bridgeStatus === 'unavailable';
  const controlsDisabled = isExternal || bridgeStatus !== 'ready';
  const showBridgeNotice = !isExternal && bridgeStatus === 'unsupported';

  return (
    <div className="flex min-h-0 flex-col">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3 rounded-xl border border-slate-200 bg-white px-4 py-3 shadow-sm dark:border-slate-800 dark:bg-slate-900">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/lab"
            aria-label="Back to Simulation Library"
            className="inline-flex h-9 w-9 items-center justify-center rounded-lg border border-slate-200 bg-white text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-base font-bold tracking-tight text-slate-900 dark:text-white">{sim.title}</h1>
            <p className="flex flex-wrap items-center gap-1.5 text-xs text-slate-500">
              <span>{categoryLabel(sim.category)}</span>
              <span>·</span>
              <span>{difficultyLabel(sim.difficulty)}</span>
              <span>·</span>
              <span>{sim.educationalLevel}</span>
              <span className="hidden sm:inline">·</span>
              <span className="hidden sm:inline">PhET v{sim.version}</span>
              {sim.verified && <span className="inline-flex items-center gap-1 rounded-full bg-emerald-50 px-2 py-0.5 text-[10px] font-semibold text-emerald-700 dark:bg-emerald-950/40">Verified</span>}
            </p>
          </div>
        </div>
        <div className="flex items-center gap-2">
          <div className="mr-2 hidden items-center gap-2 sm:flex">
            <span className="text-xs text-slate-500">{completion}% complete</span>
            <div className="h-1.5 w-20 overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
              <div className="h-full bg-emerald-500 transition-all" style={{ width: `${completion}%` }} />
            </div>
          </div>
          <Button variant={isPlaying ? 'secondary' : 'default'} size="sm" onClick={togglePlay} disabled={controlsDisabled}>
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <Button variant="outline" size="sm" onClick={stepOnce} disabled={controlsDisabled}>
            <StepForward className="h-3.5 w-3.5" /> Step
          </Button>
          <Button variant="outline" size="sm" onClick={resetSim} disabled={controlsDisabled}>
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </Button>
          {isExternal && <span className="hidden sm:inline text-xs text-slate-400">External · use sim controls</span>}
          <Button variant="outline" size="icon" onClick={toggleFullscreen}>
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_380px] xl:grid-cols-[1fr_400px]">
        {/* Viewport + Experience below */}
        <div className="flex min-h-0 flex-col gap-4">
          <div
            ref={viewportRef}
            className="relative flex min-h-[280px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-sm dark:border-slate-800 sm:min-h-[420px]"
          >
            <div className="relative aspect-[834/504] w-full max-h-full">
              <iframe ref={iframeRef} src={simSrc} title={sim.title} onLoad={connectBridge} className="h-full w-full" allow="fullscreen" loading="eager" />
            </div>
            {!isExternal && bridgeStatus === 'loading' && (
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
                <Link href="/lab" className="mt-2 text-xs font-semibold text-blue-400 underline">
                  Back to Physics Lab
                </Link>
              </div>
            )}
            {showBridgeNotice && (
              <div className="pointer-events-none absolute bottom-3 left-3 right-3 flex items-center justify-center gap-2 rounded-lg bg-amber-500/95 px-3 py-2 text-xs font-medium text-white shadow">
                <Info className="h-3.5 w-3.5" />
                Direct simulation controls active — R1 Play/Pause is unavailable for this build.
              </div>
            )}
          </div>

          {/* Quick stats bar */}
          <div className="flex flex-wrap gap-2 rounded-xl border border-slate-200 bg-white px-4 py-3 text-xs dark:border-slate-800 dark:bg-slate-900">
            <span className="font-semibold text-slate-700 dark:text-slate-200">Lab progress</span>
            <span className="text-slate-500">
              {progress.completedActivities.length}/{experience?.totalActivities ?? 6} activities · {experience?.estimatedTotalMinutes ?? 70} min total
            </span>
            <span className="ml-auto flex items-center gap-1.5">
              <span className="h-2 w-2 rounded-full bg-emerald-500" /> {completion}% complete
            </span>
          </div>
        </div>

        {/* Side panel */}
        {panelOpen ? (
          <aside className="flex min-h-0 max-h-[calc(100vh-140px)] flex-col overflow-hidden rounded-2xl border border-slate-200 bg-white shadow-sm dark:border-slate-800 dark:bg-slate-900 lg:sticky lg:top-4">
            <div className="flex items-center justify-between border-b border-slate-100 px-3 py-2 dark:border-slate-800">
              <div className="flex gap-1">
                {[
                  { id: 'overview', label: 'Overview', icon: Info },
                  { id: 'lab', label: 'Lab', icon: FlaskConical },
                  { id: 'notes', label: 'Notes', icon: FileText },
                  { id: 'ai', label: 'AI Tutor', icon: Bot },
                ].map((t) => (
                  <button
                    key={t.id}
                    onClick={() => setPanelTab(t.id as PanelTab)}
                    className={cn(
                      'inline-flex items-center gap-1.5 rounded-lg px-2.5 py-1.5 text-xs font-semibold transition',
                      panelTab === t.id ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'text-slate-500 hover:bg-slate-100 dark:hover:bg-slate-800'
                    )}
                  >
                    <t.icon className="h-3.5 w-3.5" />
                    {t.label}
                  </button>
                ))}
              </div>
              <button onClick={() => setPanelOpen(false)} className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800">
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto">
              {panelTab === 'overview' && (
                <div className="space-y-5 p-4">
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Introduction</h2>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">{sim.description}</p>
                    <div className="mt-3 flex flex-wrap gap-1.5">
                      <Badge variant="secondary">{categoryLabel(sim.category)}</Badge>
                      <Badge variant="secondary">{difficultyLabel(sim.difficulty)}</Badge>
                      <Badge variant="outline">PhET v{sim.version}</Badge>
                      {sim.verified && <Badge className="bg-emerald-600">Verified</Badge>}
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Learning objectives</h2>
                    <ul className="space-y-1.5">
                      {sim.objectives.map((o) => (
                        <li key={o} className="flex gap-2 text-sm leading-snug text-slate-600 dark:text-slate-300">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-slate-900 dark:bg-white" />
                          {o}
                        </li>
                      ))}
                    </ul>
                  </section>
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Key concepts</h2>
                    <div className="flex flex-wrap gap-1.5">
                      {sim.subjects.map((s) => (
                        <span key={s} className="rounded-full bg-slate-100 px-2.5 py-1 text-xs font-medium text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                          {s}
                        </span>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Equations</h2>
                    <div className="space-y-3">
                      {sim.equations.map((eq) => (
                        <div key={eq.latex} className="rounded-xl border border-slate-100 bg-slate-50 p-3 dark:border-slate-800 dark:bg-slate-800/40">
                          <div className="overflow-x-auto text-sm">
                            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>{`$$${eq.latex}$$`}</ReactMarkdown>
                          </div>
                          <p className="mt-1 text-xs text-slate-500">{eq.description}</p>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Variables</h2>
                    <div className="grid grid-cols-2 gap-2">
                      {sim.variables.map((v) => (
                        <div key={v.symbol} className="rounded-xl border border-slate-100 bg-slate-50 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40">
                          <p className="font-mono text-sm font-semibold">{v.symbol}</p>
                          <p className="text-[11px] text-slate-500">
                            {v.name} ({v.unit})
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>
                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-widest text-slate-400">Screens</h2>
                    <p className="text-xs text-slate-500">{sim.screens.join(' · ')}</p>
                    <p className="mt-1 text-xs text-slate-400">Launch URL: <span className="font-mono">{sim.launchUrl ?? sim.file}</span></p>
                  </section>
                </div>
              )}

              {panelTab === 'lab' && experience && (
                <div className="p-3">
                  <div className="mb-3 rounded-xl bg-slate-50 p-3 dark:bg-slate-800/40">
                    <div className="flex items-center justify-between">
                      <p className="text-xs font-semibold text-slate-700 dark:text-slate-200">Lab activities</p>
                      <span className="text-xs text-slate-500">
                        {progress.completedActivities.length}/{experience.totalActivities}
                      </span>
                    </div>
                    <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-slate-200 dark:bg-slate-700">
                      <div className="h-full bg-emerald-500 transition-all" style={{ width: `${(progress.completedActivities.length / experience.totalActivities) * 100}%` }} />
                    </div>
                    <p className="mt-1 text-[11px] text-slate-500">{experience.estimatedTotalMinutes} min total · Check off as you complete</p>
                  </div>
                  <div className="space-y-2">
                    {experience.activities.map((act) => {
                      const isExpanded = expandedActivities.has(act.id);
                      const isDone = progress.completedActivities.includes(act.id);
                      return (
                        <div key={act.id} className={cn('overflow-hidden rounded-xl border bg-white dark:bg-slate-900', isDone ? 'border-emerald-200 dark:border-emerald-900' : 'border-slate-200 dark:border-slate-800')}>
                          <button
                            onClick={() => toggleActivity(act.id)}
                            className="flex w-full items-center gap-3 px-3 py-3 text-left"
                          >
                            <button
                              onClick={(e) => {
                                e.stopPropagation();
                                handleToggleComplete(act.id);
                              }}
                              className={cn('flex h-5 w-5 shrink-0 items-center justify-center rounded-full border', isDone ? 'border-emerald-500 bg-emerald-500 text-white' : 'border-slate-300 bg-white text-slate-400')}
                              aria-label={isDone ? 'Mark incomplete' : 'Mark complete'}
                            >
                              {isDone ? <CheckCircle2 className="h-3.5 w-3.5" /> : <Circle className="h-3.5 w-3.5" />}
                            </button>
                            <span className="flex h-7 w-7 shrink-0 items-center justify-center rounded-lg bg-slate-100 text-slate-600 dark:bg-slate-800 dark:text-slate-300">
                              {ACTIVITY_ICONS[act.kind]}
                            </span>
                            <div className="min-w-0 flex-1">
                              <p className="truncate text-sm font-semibold leading-none text-slate-800 dark:text-slate-100">{act.title}</p>
                              <p className="truncate text-xs text-slate-500">
                                {ACTIVITY_LABELS[act.kind]} · {act.estimatedMinutes} min
                              </p>
                            </div>
                            <ChevronDown className={cn('h-4 w-4 shrink-0 text-slate-400 transition', isExpanded && 'rotate-180')} />
                          </button>
                          {isExpanded && (
                            <div className="space-y-3 border-t border-slate-100 bg-slate-50/50 px-3 py-3 dark:border-slate-800 dark:bg-slate-800/20">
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
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">Questions</h4>
                                  <ul className="space-y-1">
                                    {act.questions.map((q, i) => (
                                      <li key={i} className="flex gap-2 text-xs leading-relaxed text-slate-600 dark:text-slate-300">
                                        <span className="font-mono text-[10px] text-slate-400">{i + 1}.</span>
                                        {q}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.challenges && act.challenges.length > 0 && (
                                <div>
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-amber-600">Challenges</h4>
                                  <ul className="space-y-1">
                                    {act.challenges.map((c, i) => (
                                      <li key={i} className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">
                                        • {c}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.expectedObservations && act.expectedObservations.length > 0 && (
                                <div className="rounded-lg bg-blue-50 p-2.5 dark:bg-blue-950/30">
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-blue-600">Expected observations</h4>
                                  <ul className="space-y-1">
                                    {act.expectedObservations.map((o, i) => (
                                      <li key={i} className="text-xs leading-relaxed text-blue-700 dark:text-blue-300">
                                        {o}
                                      </li>
                                    ))}
                                  </ul>
                                </div>
                              )}
                              {act.reflectionPrompts && act.reflectionPrompts.length > 0 && (
                                <div>
                                  <h4 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">Reflection</h4>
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
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {panelTab === 'notes' && (
                <div className="space-y-4 p-4">
                  <div>
                    <h2 className="mb-1 text-xs font-bold uppercase tracking-widest text-slate-400">Lab notes</h2>
                    <p className="text-xs text-slate-500">Record variables, measurements, observations, hypotheses, results and conclusions. Saved locally per simulation.</p>
                  </div>
                  <div className="space-y-3">
                    <div className="grid grid-cols-2 gap-2">
                      {sim.variables.slice(0, 4).map((v) => (
                        <div key={v.symbol} className="rounded-lg border border-slate-200 bg-slate-50 px-3 py-2 dark:border-slate-700 dark:bg-slate-800/40">
                          <p className="font-mono text-xs font-semibold">{v.symbol}</p>
                          <p className="text-[11px] text-slate-500">{v.name}</p>
                        </div>
                      ))}
                    </div>
                    <label className="block">
                      <span className="mb-1 block text-xs font-semibold text-slate-600 dark:text-slate-300">Variables & controls tested</span>
                      <textarea
                        value={notes}
                        onChange={(e) => handleNotesChange(e.target.value)}
                        placeholder={"Example:\n- Independent: launch angle θ = 30°, 45°, 60°\n- Dependent: range R (m)\n- Controls: v₀ = 10 m/s, g = 9.8, no air resistance\n- Observations: ..."}
                        className="min-h-[220px] w-full rounded-xl border border-slate-200 bg-white p-3 font-mono text-xs leading-relaxed text-slate-800 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-slate-900 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                      />
                    </label>
                    <div className="rounded-xl bg-amber-50 p-3 dark:bg-amber-950/20">
                      <p className="text-xs font-semibold text-amber-800 dark:text-amber-300">Tip</p>
                      <p className="text-xs leading-relaxed text-amber-700 dark:text-amber-400">Use the activities in the Lab tab as a checklist. Check off each activity when done and keep notes here for your lab report or revision.</p>
                    </div>
                  </div>
                </div>
              )}

              {panelTab === 'ai' && (
                <div className="flex h-full flex-col p-4">
                  <p className="mb-3 text-xs leading-relaxed text-slate-500">The AI Tutor knows you are in <strong>{sim.title}</strong> and can explain its variables, equations and physics.</p>
                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
                    {aiMessages.length === 0 && (
                      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-slate-700">
                        Ask anything — e.g., “Why does range peak at 45° without air resistance?”
                      </p>
                    )}
                    {aiMessages.map((m, i) => (
                      <div key={i} className={cn('rounded-xl px-3 py-2.5 text-sm leading-relaxed', m.role === 'user' ? 'ml-6 bg-slate-900 text-white dark:bg-white dark:text-slate-900' : 'mr-6 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300')}>
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>{m.content || '…'}</ReactMarkdown>
                      </div>
                    ))}
                  </div>
                  <div className="mt-3 flex gap-2">
                    <input
                      value={aiInput}
                      onChange={(e) => setAiInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && !e.shiftKey) sendAiMessage();
                      }}
                      placeholder="Ask the AI Tutor…"
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm focus:outline-none focus:ring-2 focus:ring-slate-900 dark:border-slate-700 dark:bg-slate-800"
                    />
                    <Button size="sm" onClick={sendAiMessage} disabled={aiBusy || !aiInput.trim()}>
                      {aiBusy ? '…' : 'Ask'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        ) : (
          <button onClick={() => setPanelOpen(true)} className="hidden h-fit items-center gap-1.5 rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold shadow-sm hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 lg:inline-flex">
            <Info className="h-3.5 w-3.5" /> Show lab panel
          </button>
        )}
      </div>
    </div>
  );
}
