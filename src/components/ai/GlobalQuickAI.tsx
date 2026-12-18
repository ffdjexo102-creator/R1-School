'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Send, X, Sparkles, ExternalLink, Bot, Loader2, GripVertical } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Error } from '@/components/r1/R1';
import { R1Textarea } from '@/components/r1/R1Forms';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { ModelSelector } from '@/components/ai/ModelSelector';
import { useModelSelection } from '@/lib/ai/use-model-selection';
import {
  sendGeminiStreamingMessage,
  trimChatHistoryForInference,
  type StreamDoneMeta,
  type TruncationReason,
} from '@/lib/ai/gemini';
import { detectContentDir } from '@/lib/i18n/direction';
import { useI18n } from '@/lib/i18n/provider';

const CONTINUE_GENERATING_PROMPT =
  'Continue directly from where you stopped without repeating previous text.';
const QUICK_AI_WIDTH_KEY = 'r1-quick-ai-width';
const QUICK_AI_DEFAULT_WIDTH = 360;
const QUICK_AI_MIN_WIDTH = 300;
const QUICK_AI_MAX_WIDTH = 520;

function clampQuickAiWidth(value: number): number {
  if (!Number.isFinite(value)) return QUICK_AI_DEFAULT_WIDTH;
  return Math.min(QUICK_AI_MAX_WIDTH, Math.max(QUICK_AI_MIN_WIDTH, Math.round(value)));
}

function loadQuickAiWidth(): number {
  if (typeof window === 'undefined' || typeof window.localStorage?.getItem !== 'function') {
    return QUICK_AI_DEFAULT_WIDTH;
  }
  try {
    const raw = window.localStorage.getItem(QUICK_AI_WIDTH_KEY);
    return raw ? clampQuickAiWidth(Number(raw)) : QUICK_AI_DEFAULT_WIDTH;
  } catch {
    return QUICK_AI_DEFAULT_WIDTH;
  }
}

function saveQuickAiWidth(width: number): void {
  if (typeof window === 'undefined' || typeof window.localStorage?.setItem !== 'function') {
    return;
  }
  try {
    window.localStorage.setItem(QUICK_AI_WIDTH_KEY, String(clampQuickAiWidth(width)));
  } catch {
    /* ignore storage quota failures */
  }
}

type ChatMsg = {
  id: string;
  role: 'user' | 'assistant';
  content: string;
  truncated?: boolean;
  truncationReason?: TruncationReason;
};

export function GlobalQuickAI() {
  const { t, isRtl } = useI18n();
  const tutorModels = useModelSelection('tutor');
  const [open, setOpen] = useState(false);
  const [width, setWidth] = useState(QUICK_AI_DEFAULT_WIDTH);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLElement>(null);
  const resizeRef = useRef<{ startX: number; startW: number } | null>(null);
  const widthRef = useRef(QUICK_AI_DEFAULT_WIDTH);
  widthRef.current = width;

  useEffect(() => {
    setWidth(loadQuickAiWidth());
  }, []);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);

  useEffect(() => {
    if (open) {
      window.dispatchEvent(new CustomEvent('r1-panel:opened', { detail: 'quick-ai' }));
      scrollToBottom();
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, messages, scrollToBottom]);

  useEffect(() => {
    const onOtherPanelOpened = (e: Event) => {
      if ((e as CustomEvent<string>).detail === 'quick-note') {
        setOpen(false);
      }
    };
    window.addEventListener('r1-panel:opened', onOtherPanelOpened);
    return () => window.removeEventListener('r1-panel:opened', onOtherPanelOpened);
  }, []);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  const startResize = useCallback(
    (e: React.PointerEvent<HTMLDivElement>) => {
      e.preventDefault();
      resizeRef.current = { startX: e.clientX, startW: widthRef.current };
      const onMove = (ev: PointerEvent) => {
        if (!resizeRef.current) return;
        const dx = isRtl
          ? ev.clientX - resizeRef.current.startX
          : resizeRef.current.startX - ev.clientX;
        const next = clampQuickAiWidth(resizeRef.current.startW + dx);
        widthRef.current = next;
        setWidth(next);
      };
      const onUp = () => {
        resizeRef.current = null;
        saveQuickAiWidth(widthRef.current);
        window.removeEventListener('pointermove', onMove);
        window.removeEventListener('pointerup', onUp);
      };
      window.addEventListener('pointermove', onMove);
      window.addEventListener('pointerup', onUp);
    },
    [isRtl],
  );

  const streamForMessage = useCallback(
    (
      targetMsgId: string,
      rawHistory: Array<{ role: 'user' | 'assistant'; content: string }>,
      preserveExistingOnError: boolean,
    ) => {
      const history = trimChatHistoryForInference(rawHistory);
      let pendingDelta = '';
      let rafId: number | null = null;
      let renderedFirstChunk = false;

      const flushPending = () => {
        if (rafId !== null && typeof cancelAnimationFrame === 'function') {
          cancelAnimationFrame(rafId);
          rafId = null;
        }
        if (!pendingDelta) return;
        const delta = pendingDelta;
        pendingDelta = '';
        setMessages((prev) => prev.map((m) => (m.id === targetMsgId ? { ...m, content: m.content + delta } : m)));
      };

      // Reuse existing AI Tutor backend — no new API, no new auth.
      // Model: the account's "tutor" selection (omitted → server resolves it).
      const selectedModel = tutorModels.state?.selection?.modelId;
      sendGeminiStreamingMessage(
        {
          ...(selectedModel ? { model: selectedModel } : {}),
          persona: 'tutor',
          messages: history,
        },
        (chunk) => {
          pendingDelta += chunk;
          if (!renderedFirstChunk || typeof requestAnimationFrame !== 'function') {
            renderedFirstChunk = true;
            flushPending();
            return;
          }
          if (rafId === null) {
            rafId = requestAnimationFrame(() => {
              rafId = null;
              flushPending();
            });
          }
        },
        (_model, meta?: StreamDoneMeta) => {
          flushPending();
          setMessages((prev) =>
            prev.map((m) =>
              m.id === targetMsgId
                ? {
                    ...m,
                    truncated: meta?.truncated === true,
                    truncationReason: meta?.truncationReason,
                  }
                : m,
            ),
          );
          setLoading(false);
        },
        (err) => {
          flushPending();
          setError(err);
          setMessages((prev) =>
            prev.map((m) => {
              if (m.id !== targetMsgId) return m;
              if (m.content.trim()) {
                return {
                  ...m,
                  truncated: true,
                  truncationReason: 'stream_interrupted',
                };
              }
              return preserveExistingOnError
                ? { ...m, truncated: true, truncationReason: 'stream_interrupted' }
                : { ...m, content: `Unable to respond: ${err}` };
            }),
          );
          setLoading(false);
        },
      );
    },
    [tutorModels.state],
  );

  const handleSend = useCallback(() => {
    const text = input.trim();
    if (!text || loading) return;
    setError('');
    const userMsg: ChatMsg = { id: `u_${Date.now()}`, role: 'user', content: text };
    const aiId = `a_${Date.now()}`;
    const aiMsg: ChatMsg = { id: aiId, role: 'assistant', content: '' };
    setMessages((prev) => [...prev, userMsg, aiMsg]);
    setInput('');
    setLoading(true);

    streamForMessage(
      aiId,
      [...messages, userMsg].map((m) => ({ role: m.role, content: m.content })),
      false,
    );
  }, [input, loading, messages, streamForMessage]);

  const handleContinue = useCallback(
    (targetMsgId: string) => {
      if (loading) return;
      const targetIdx = messages.findIndex((m) => m.id === targetMsgId);
      if (targetIdx < 0) return;

      setError('');
      setLoading(true);
      setMessages((prev) =>
        prev.map((m) =>
          m.id === targetMsgId ? { ...m, truncated: false, truncationReason: undefined } : m,
        ),
      );

      const history = [
        ...messages.slice(0, targetIdx + 1).map((m) => ({ role: m.role, content: m.content })),
        { role: 'user' as const, content: CONTINUE_GENERATING_PROMPT },
      ];
      streamForMessage(targetMsgId, history, true);
    },
    [loading, messages, streamForMessage],
  );

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* Edge rail tab — desktop only, aligned below QuickNote edge tab */}
      {!open && (
        <div className="hidden md:block fixed end-0 top-[5.75rem] z-40">
          <button
            data-testid="quick-ai-rail-open"
            type="button"
            onClick={() => setOpen(true)}
            aria-label={t('quickAi.open')}
            aria-expanded={false}
            aria-controls="r1-quick-ai-panel"
            title={t('quickAi.open')}
            className="flex h-7 w-6 items-center justify-center rounded-s-[var(--radius-inner,4px)] border border-e-0 border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] text-[var(--color-icon-secondary)] shadow-[var(--shadow-low)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] rtl:rounded-e-[var(--radius-inner,4px)] rtl:rounded-s-none"
          >
            <Sparkles className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </div>
      )}

      {/* Docked side panel — desktop only, full workspace height, resizable inline-start edge */}
      {open && (
        <aside
          id="r1-quick-ai-panel"
          ref={panelRef}
          role="dialog"
          aria-modal="false"
          aria-label={t('quickAi.title')}
          data-testid="quick-ai-sidebar"
          style={{ width }}
          className="hidden md:flex relative h-full shrink-0 flex-col border-s border-[var(--color-border)] bg-[var(--color-background-surface)]"
        >
          {/* Resize grip on inner edge */}
          <div
            data-testid="quick-ai-resize-handle"
            role="separator"
            aria-orientation="vertical"
            aria-label="Resize AI assistant panel"
            aria-valuenow={width}
            aria-valuemin={QUICK_AI_MIN_WIDTH}
            aria-valuemax={QUICK_AI_MAX_WIDTH}
            tabIndex={0}
            onPointerDown={startResize}
            onKeyDown={(e) => {
              if (e.key === 'ArrowLeft' || e.key === 'ArrowRight') {
                e.preventDefault();
                const step = e.key === 'ArrowLeft' ? (isRtl ? -16 : 16) : (isRtl ? 16 : -16);
                const next = clampQuickAiWidth(widthRef.current + step);
                setWidth(next);
                saveQuickAiWidth(next);
              }
            }}
            className="group absolute inset-y-0 start-0 z-20 flex w-2 -translate-x-1/2 cursor-col-resize items-center justify-center focus-visible:outline-none rtl:translate-x-1/2"
          >
            <span className="flex h-8 w-3 items-center justify-center rounded-[var(--radius-inner,4px)] bg-[var(--color-background-muted)] text-[var(--color-icon-secondary)] opacity-0 transition-opacity group-hover:opacity-100 group-focus-visible:opacity-100">
              <GripVertical className="h-3 w-3" aria-hidden="true" />
            </span>
          </div>

          {/* Header — Astryx surface */}
          <div className="flex h-[44px] shrink-0 items-center justify-between border-b border-[var(--color-border)] bg-[var(--color-background-surface)] px-3.5">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-[var(--radius-inner,4px)] bg-[var(--color-accent)] text-[var(--color-on-accent)]">
                <Bot className="h-3.5 w-3.5" aria-hidden="true" />
              </span>
              <div>
                <p className="text-[13px] font-semibold leading-none text-[var(--color-text-primary)]">Study Assistance</p>
                <p className="mt-0.5 text-[11px] leading-none text-[var(--color-text-secondary)]">R1 University</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link href="/ai-tutor" className="inline-flex">
                <Button variant="ghost" size="sm" className="h-7 gap-1 px-2 text-[11px] font-medium" title="Open full Study Assistance">
                  <ExternalLink className="h-3 w-3" aria-hidden="true" />
                  Full
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0"
                onClick={() => setOpen(false)}
                aria-label={t('quickAi.close')}
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Model choice — the shared per-feature selector (tutor) */}
          <div className="shrink-0 border-b border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-2">
            <ModelSelector
              state={tutorModels.state}
              loading={tutorModels.loading}
              saving={tutorModels.saving}
              select={tutorModels.select}
              className="w-full"
            />
          </div>

          {/* Messages */}
          <div
            ref={scrollRef}
            className="flex-1 space-y-3 overflow-y-auto overscroll-contain bg-[var(--color-background-body)] p-3"
          >
            {messages.length === 0 && (
              <div className="border-t border-[var(--color-border)] py-4 text-center">
                <p className="text-[13px] font-medium text-[var(--color-text-primary)]">{t('quickAi.title')}</p>
                <p className="mx-auto mt-1 max-w-[26ch] text-[11px] leading-relaxed text-[var(--color-text-secondary)]">
                  {t('quickAi.body')}
                </p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {['Explain this concept', 'Give an example', 'Make a practice Q'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setInput(s)}
                      className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-1 text-[11px] font-medium text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m, idx) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  dir={detectContentDir(m.content)}
                  className={`max-w-[82%] break-words rounded-[var(--radius-container,12px)] border px-3.5 py-2.5 text-[13px] leading-relaxed ${
                    m.role === 'user'
                      ? 'border-transparent bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                      : 'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-primary)]'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    m.content ? (
                      <>
                        <div className="prose prose-sm max-w-none dark:prose-invert prose-p:leading-relaxed prose-p:text-[13px]">
                          <MarkdownRenderer content={m.content} />
                        </div>
                        {m.truncated && !loading && idx === messages.length - 1 && (
                          <div className="mt-2 flex flex-wrap items-center justify-between gap-2 border-t border-slate-200/80 pt-2 dark:border-slate-800">
                            <span className="text-[11px] text-amber-700 dark:text-amber-300">
                              {m.truncationReason === 'max_tokens'
                                ? 'Response reached the length limit.'
                                : 'Response was interrupted.'}
                            </span>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              onClick={() => handleContinue(m.id)}
                              className="h-6 px-2 text-[11px]"
                            >
                              Continue generating
                            </Button>
                          </div>
                        )}
                      </>
                    ) : loading ? (
                      <span className="inline-flex items-center gap-1.5 text-xs text-slate-500">
                        <Loader2 className="h-3 w-3 animate-spin" /> Thinking…
                      </span>
                    ) : null
                  ) : (
                    <span dir={detectContentDir(m.content)} className="whitespace-pre-wrap break-words">
                      {m.content}
                    </span>
                  )}
                </div>
              </div>
            ))}
            {error && <R1Error message={error} />}
          </div>

          {/* Composer */}
          <div className="shrink-0 border-t border-[var(--color-border)] bg-[var(--color-background-surface)] p-2.5">
            <div className="flex items-end gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-2 py-1.5 transition-colors focus-within:border-[var(--color-accent)] focus-within:shadow-[var(--shadow-inset-selected)]">
              <R1Textarea
                ref={inputRef as React.RefObject<HTMLTextAreaElement>}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder={t('quickAi.placeholder')}
                rows={1}
                className="max-h-[100px] min-h-0 flex-1 resize-none border-0 bg-transparent px-1 py-1.5 shadow-none focus-visible:ring-0"
                disabled={loading}
                aria-label={t('quickAi.message')}
              />
              <Button
                size="sm"
                onClick={handleSend}
                disabled={!input.trim() || loading}
                className="h-8 w-8 shrink-0 p-0"
                aria-label={t('quickAi.send')}
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" /> : <Send className="h-3.5 w-3.5" aria-hidden="true" />}
              </Button>
            </div>
            <p className="mt-1.5 text-center text-[11px] text-[var(--color-text-secondary)]">R1 University · Study Assistance</p>
          </div>
        </aside>
      )}
    </>
  );
}
