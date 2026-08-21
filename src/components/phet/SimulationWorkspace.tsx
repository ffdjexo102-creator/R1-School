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
  ChevronLeft,
  ChevronRight,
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
import type { SimulationDefinition } from '@/lib/phet/types';
import { categoryLabel, difficultyLabel } from '@/lib/phet/registry';
import { buildSimulationAiContext } from '@/lib/phet/aiContext';
import { SimBridge, waitForSimBridge, type BridgeStatus } from '@/lib/phet/simBridge';
import { recordSimulationLaunch } from '@/lib/phet/recent';
import { sendOpenRouterStreamingMessage } from '@/lib/ai/openrouter-framework';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { cn } from '@/lib/utils';

type PanelTab = 'overview' | 'ai';

interface ChatEntry {
  role: 'user' | 'assistant';
  content: string;
}

interface SimulationWorkspaceProps {
  sim: SimulationDefinition;
}

export function SimulationWorkspace({ sim }: SimulationWorkspaceProps) {
  const iframeRef = useRef<HTMLIFrameElement>(null);
  const viewportRef = useRef<HTMLDivElement>(null);
  const bridgeRef = useRef<SimBridge | null>(null);
  const stopWaitRef = useRef<(() => void) | null>(null);

  const [bridgeStatus, setBridgeStatus] = useState<BridgeStatus>('loading');
  const [isPlaying, setIsPlaying] = useState(true);
  const [isFullscreen, setIsFullscreen] = useState(false);
  const [panelTab, setPanelTab] = useState<PanelTab>('overview');
  const [panelOpen, setPanelOpen] = useState(true);
  const [aiMessages, setAiMessages] = useState<ChatEntry[]>([]);
  const [aiInput, setAiInput] = useState('');
  const [aiBusy, setAiBusy] = useState(false);

  const aiContext = buildSimulationAiContext(sim);

  // Record the launch in the recent-experiments store.
  useEffect(() => {
    recordSimulationLaunch(sim.id, sim.title);
  }, [sim.id, sim.title]);

  // Bridge lifecycle: re-connect whenever the iframe (re)loads.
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

  // Fullscreen change tracking.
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
    if (document.fullscreenElement) {
      void document.exitFullscreen();
    } else {
      void el.requestFullscreen().catch(() => undefined);
    }
  };

  const sendAiMessage = () => {
    const text = aiInput.trim();
    if (!text || aiBusy) return;
    setAiInput('');
    setAiBusy(true);

    // Grounding: the first user turn carries the simulation context built
    // from the registry (topic, variables, equations, level). The real
    // OpenRouter endpoint handles the conversation — nothing is faked.
    const history: ChatEntry[] =
      aiMessages.length === 0
        ? [{ role: 'user', content: aiContext.systemBlock }, { role: 'user', content: text }]
        : [...aiMessages, { role: 'user', content: text }];

    setAiMessages([...history, { role: 'assistant', content: '' }]);

    void sendOpenRouterStreamingMessage(
      {
        persona: 'math_physics',
        messages: history.map((m) => ({ role: m.role, content: m.content })),
        stream: true,
      },
      (chunk) => {
        setAiMessages((prev) => {
          const next = [...prev];
          next[next.length - 1] = {
            role: 'assistant',
            content: next[next.length - 1].content + chunk,
          };
          return next;
        });
      },
      () => setAiBusy(false),
      (error) => {
        setAiBusy(false);
        setAiMessages((prev) => [
          ...prev.slice(0, -1),
          { role: 'assistant', content: `⚠️ ${error}` },
        ]);
      }
    );
  };

  const isR1Original = sim.origin === 'r1';
  const simSrc = isR1Original
    ? `/r1sims/${sim.id}/${sim.file}`
    : `/phet/sims/${sim.id}/${sim.file}`;
  const bridgeUnavailable = bridgeStatus === 'unavailable' || bridgeStatus === 'unsupported';

  return (
    <div className="flex h-full flex-col">
      {/* ── R1 workspace header ─────────────────────────────────────────── */}
      <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Link
            href="/lab"
            aria-label="Back to Physics Lab"
            className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-800 shadow-sm transition hover:bg-slate-50 active:scale-[0.98] dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 dark:hover:bg-slate-700/60"
          >
            <ArrowLeft className="h-4 w-4" />
          </Link>
          <div className="min-w-0">
            <h1 className="truncate text-lg font-bold tracking-tight">{sim.title}</h1>
            <p className="flex items-center gap-2 text-xs text-slate-400">
              <span>{categoryLabel(sim.category)}</span>
              <span>·</span>
              <span>{difficultyLabel(sim.difficulty)}</span>
              <span>·</span>
              <span>
                {isR1Original ? 'R1 Original' : 'PhET'} v{sim.version}
              </span>
            </p>
          </div>
        </div>

        {/* Simulation controls — R1 chrome driving the PhET runtime */}
        <div className="flex items-center gap-2">
          <Button
            variant={isPlaying ? 'secondary' : 'default'}
            size="sm"
            onClick={togglePlay}
            disabled={bridgeUnavailable}
            title={isPlaying ? 'Pause the simulation' : 'Resume the simulation'}
          >
            {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
            {isPlaying ? 'Pause' : 'Play'}
          </Button>
          <Button variant="outline" size="sm" onClick={stepOnce} disabled={bridgeUnavailable} title="Step one frame">
            <StepForward className="h-3.5 w-3.5" />
            Step
          </Button>
          <Button variant="outline" size="sm" onClick={resetSim} disabled={bridgeUnavailable} title="Reset the experiment">
            <RotateCcw className="h-3.5 w-3.5" />
            Reset
          </Button>
          <Button variant="outline" size="icon" onClick={toggleFullscreen} title={isFullscreen ? 'Exit fullscreen' : 'Fullscreen'}>
            {isFullscreen ? <Minimize className="h-4 w-4" /> : <Maximize className="h-4 w-4" />}
          </Button>
        </div>
      </div>

      {/* ── Workspace grid: simulation viewport + side panel ───────────── */}
      <div className="grid min-h-0 flex-1 gap-4 lg:grid-cols-[1fr_340px] xl:grid-cols-[1fr_360px]">
        {/* Simulation viewport — keeps the sim's native aspect ratio at every
            width; the 420px floor only applies from sm up so phones render
            the full sim instead of a letterboxed, shrunken one. */}
        <div
          ref={viewportRef}
          className="relative flex min-h-[280px] sm:min-h-[420px] flex-1 items-center justify-center overflow-hidden rounded-2xl border border-slate-200 bg-slate-950 shadow-card dark:border-slate-800"
        >
          <div className="relative aspect-[834/504] w-full max-h-full">
            <iframe
              ref={iframeRef}
              src={simSrc}
              title={sim.title}
              onLoad={connectBridge}
              className="h-full w-full"
              allow="fullscreen"
              loading="eager"
            />
          </div>

          {/* Loading / status overlay */}
          {bridgeStatus === 'loading' && (
            <div className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center gap-3 bg-slate-950/80 text-slate-100">
              <div className="h-8 w-8 animate-spin rounded-full border-2 border-slate-600 border-t-white" />
              <p className="text-sm font-medium">Starting simulation…</p>
            </div>
          )}
          {bridgeUnavailable && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-slate-950/90 p-8 text-center text-slate-100">
              <FlaskConical className="h-8 w-8 text-slate-400" />
              <p className="text-sm font-medium">The simulation could not be started.</p>
              <p className="max-w-md text-xs text-slate-400">
                The PhET runtime handle is not reachable. If you are viewing this page in a
                cross-origin or privacy-restricted context, relaunch the simulation from the
                Physics Lab.
              </p>
              <Link href="/lab" className="mt-2 text-xs font-semibold text-blue-400 underline">
                Back to Physics Lab
              </Link>
            </div>
          )}
        </div>

        {/* Side panel */}
        {panelOpen && (
          <aside className="flex min-h-0 flex-col rounded-2xl border border-slate-200 bg-white shadow-card dark:border-slate-800 dark:bg-slate-900">
            <div className="flex items-center justify-between border-b border-slate-100 px-4 py-3 dark:border-slate-800">
              <div className="flex gap-1">
                <button
                  onClick={() => setPanelTab('overview')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                    panelTab === 'overview'
                      ? 'bg-blue-50 text-primary dark:bg-blue-950/60 dark:text-blue-400'
                      : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  )}
                >
                  <Info className="h-3.5 w-3.5" />
                  Experiment
                </button>
                <button
                  onClick={() => setPanelTab('ai')}
                  className={cn(
                    'flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-semibold transition',
                    panelTab === 'ai'
                      ? 'bg-blue-50 text-primary dark:bg-blue-950/60 dark:text-blue-400'
                      : 'text-slate-500 hover:bg-slate-100 dark:text-slate-400 dark:hover:bg-slate-800'
                  )}
                >
                  <Bot className="h-3.5 w-3.5" />
                  AI Tutor
                </button>
              </div>
              <button
                onClick={() => setPanelOpen(false)}
                aria-label="Hide panel"
                className="-m-1.5 flex h-8 w-8 items-center justify-center rounded-lg text-slate-400 transition hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800 dark:hover:text-slate-200"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="min-h-0 flex-1 overflow-y-auto p-4">
              {panelTab === 'overview' ? (
                <div className="space-y-5">
                  <section>
                    <h2 className="mb-1.5 text-xs font-bold uppercase tracking-wide text-slate-400">
                      Description
                    </h2>
                    <p className="text-sm leading-relaxed text-slate-600 dark:text-slate-300">
                      {sim.description}
                    </p>
                  </section>

                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                      Learning objectives
                    </h2>
                    <ul className="space-y-1.5">
                      {sim.objectives.map((o) => (
                        <li key={o} className="flex gap-2 text-sm leading-snug text-slate-600 dark:text-slate-300">
                          <span className="mt-1.5 h-1.5 w-1.5 shrink-0 rounded-full bg-primary" />
                          {o}
                        </li>
                      ))}
                    </ul>
                  </section>

                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                      Equations
                    </h2>
                    <div className="space-y-3">
                      {sim.equations.map((eq) => (
                        <div
                          key={eq.latex}
                          className="rounded-xl border border-slate-100 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-800/40"
                        >
                          <div className="overflow-x-auto">
                            <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                              {`$$${eq.latex}$$`}
                            </ReactMarkdown>
                          </div>
                          <p className="mt-1.5 text-xs text-slate-500 dark:text-slate-400">
                            {eq.description}
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section>
                    <h2 className="mb-2 text-xs font-bold uppercase tracking-wide text-slate-400">
                      Variables
                    </h2>
                    <div className="grid grid-cols-2 gap-2">
                      {sim.variables.map((v) => (
                        <div
                          key={v.symbol}
                          className="rounded-xl border border-slate-100 bg-slate-50/70 px-3 py-2 dark:border-slate-800 dark:bg-slate-800/40"
                        >
                          <p className="text-sm font-semibold text-slate-800 dark:text-slate-100">
                            {v.symbol}
                          </p>
                          <p className="text-[11px] text-slate-500 dark:text-slate-400">
                            {v.name} ({v.unit})
                          </p>
                        </div>
                      ))}
                    </div>
                  </section>

                  <section className="flex flex-wrap gap-1.5">
                    <Badge variant="secondary">{categoryLabel(sim.category)}</Badge>
                    <Badge variant="secondary">{difficultyLabel(sim.difficulty)}</Badge>
                    <Badge variant="secondary">{sim.educationalLevel}</Badge>
                    <Badge variant="outline">
                      {isR1Original ? 'R1 Original' : 'PhET'} {sim.version}
                    </Badge>
                  </section>
                </div>
              ) : (
                <div className="flex h-full flex-col">
                  <p className="mb-3 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
                    The AI Tutor knows you are working in <strong>{sim.title}</strong> and can
                    explain its variables, equations and physics.
                  </p>

                  <div className="min-h-0 flex-1 space-y-3 overflow-y-auto">
                    {aiMessages.length === 0 && (
                      <p className="rounded-xl border border-dashed border-slate-200 p-4 text-center text-xs text-slate-400 dark:border-slate-700">
                        Ask anything — for example: “Why does range double when I change the launch angle?”
                      </p>
                    )}
                    {aiMessages.map((m, i) => (
                      <div
                        key={i}
                        className={cn(
                          'rounded-xl px-3 py-2.5 text-sm leading-relaxed',
                          m.role === 'user'
                            ? 'ml-6 bg-blue-50 text-slate-800 dark:bg-blue-950/60 dark:text-slate-100'
                            : 'mr-6 bg-slate-100 text-slate-700 dark:bg-slate-800 dark:text-slate-300'
                        )}
                      >
                        <ReactMarkdown remarkPlugins={[remarkGfm, remarkMath]} rehypePlugins={[rehypeKatex]}>
                          {m.content || '…'}
                        </ReactMarkdown>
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
                      placeholder="Ask the AI Tutor about this simulation…"
                      className="h-10 flex-1 rounded-xl border border-slate-200 bg-white px-3 text-sm text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100"
                    />
                    <Button size="sm" onClick={sendAiMessage} disabled={aiBusy || !aiInput.trim()}>
                      {aiBusy ? '…' : 'Ask'}
                    </Button>
                  </div>
                </div>
              )}
            </div>
          </aside>
        )}
      </div>

      {/* Panel reopen chip */}
      {!panelOpen && (
        <button
          onClick={() => setPanelOpen(true)}
          className="mt-3 inline-flex items-center gap-1.5 self-end rounded-xl border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-600 shadow-sm transition hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
        >
          <ChevronLeft className="h-3.5 w-3.5" />
          <ChevronRight className="-ml-2 h-3.5 w-3.5" />
          Experiment panel
        </button>
      )}
    </div>
  );
}