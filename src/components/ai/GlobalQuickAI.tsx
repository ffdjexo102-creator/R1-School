'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Send, X, Sparkles, ExternalLink, Bot, Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { MarkdownRenderer } from '@/components/ai/MarkdownRenderer';
import { sendGeminiStreamingMessage } from '@/lib/ai/gemini';
import { detectContentDir } from '@/lib/i18n/direction';

type ChatMsg = { id: string; role: 'user' | 'assistant'; content: string };

export function GlobalQuickAI() {
  const [open, setOpen] = useState(false);
  const [messages, setMessages] = useState<ChatMsg[]>([]);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');
  const inputRef = useRef<HTMLTextAreaElement>(null);
  const scrollRef = useRef<HTMLDivElement>(null);
  const panelRef = useRef<HTMLDivElement>(null);

  const scrollToBottom = useCallback(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
  }, []);

  useEffect(() => {
    if (open) {
      scrollToBottom();
      setTimeout(() => inputRef.current?.focus(), 100);
    }
  }, [open, messages, scrollToBottom]);

  // Close on Escape
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  }, [open]);

  // Close on click outside
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      const target = e.target as Node;
      if (panelRef.current && !panelRef.current.contains(target)) {
        const fab = document.getElementById('r1-quick-ai-fab');
        if (fab && fab.contains(target)) return;
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onClick);
    return () => document.removeEventListener('mousedown', onClick);
  }, [open]);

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

    const history = [...messages, userMsg].map((m) => ({ role: m.role, content: m.content }));

    // Reuse existing AI Tutor backend — no new API, no new auth
    sendGeminiStreamingMessage(
      {
        model: 'gemini-3.5-flash-lite',
        persona: 'tutor',
        messages: history.map((m) => ({ role: m.role as any, content: m.content })),
      },
      (chunk) => {
        setMessages((prev) => prev.map((m) => (m.id === aiId ? { ...m, content: m.content + chunk } : m)));
      },
      () => {
        setLoading(false);
      },
      (err) => {
        setError(err);
        setMessages((prev) => prev.map((m) => (m.id === aiId ? { ...m, content: m.content || `Unable to respond: ${err}` } : m)));
        setLoading(false);
      }
    );
  }, [input, loading, messages]);

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
  };

  return (
    <>
      {/* FAB — desktop only, small elegant, unobtrusive */}
      <div className="hidden md:block fixed bottom-5 right-5 z-40">
        <button
          id="r1-quick-ai-fab"
          type="button"
          onClick={() => setOpen((v) => !v)}
          aria-label={open ? 'Close Quick AI Tutor' : 'Open Quick AI Tutor'}
          aria-expanded={open}
          aria-controls="r1-quick-ai-panel"
          className="flex h-[42px] w-[42px] items-center justify-center rounded-full bg-white text-slate-900 shadow-md border border-slate-200 hover:bg-slate-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 focus-visible:ring-offset-2 transition-all dark:bg-slate-900 dark:text-white dark:border-slate-700 dark:hover:bg-slate-800"
        >
          {open ? <X className="h-[18px] w-[18px]" /> : <Sparkles className="h-[18px] w-[18px]" />}
        </button>
      </div>

      {/* Panel — desktop only, compact academic */}
      {open && (
        <div
          id="r1-quick-ai-panel"
          ref={panelRef}
          role="dialog"
          aria-modal="true"
          aria-label="Quick AI Tutor"
          className="hidden md:flex fixed bottom-[76px] right-5 z-40 w-[340px] max-h-[480px] flex-col rounded-2xl border border-slate-200 bg-white shadow-xl overflow-hidden dark:border-slate-700 dark:bg-slate-900"
        >
          {/* Header — minimal, academic */}
          <div className="flex items-center justify-between h-[44px] px-3.5 border-b border-slate-100 dark:border-slate-800 shrink-0 bg-white dark:bg-slate-900">
            <div className="flex items-center gap-2.5">
              <span className="flex h-6 w-6 items-center justify-center rounded-md bg-slate-900 text-white dark:bg-white dark:text-slate-900">
                <Bot className="h-3.5 w-3.5" />
              </span>
              <div>
                <p className="text-[13px] font-semibold leading-none text-slate-900 dark:text-slate-100">Quick AI Tutor</p>
                <p className="text-[10px] leading-none text-slate-500 mt-0.5">R1 academic assistant</p>
              </div>
            </div>
            <div className="flex items-center gap-1">
              <Link href="/ai-tutor" className="inline-flex">
                <Button variant="ghost" size="sm" className="h-7 px-2 text-[11px] font-medium gap-1" title="Open full AI Tutor">
                  <ExternalLink className="h-3 w-3" />
                  Full
                </Button>
              </Link>
              <Button
                variant="ghost"
                size="sm"
                className="h-7 w-7 p-0 rounded-full"
                onClick={() => setOpen(false)}
                aria-label="Close Quick AI Tutor"
              >
                <X className="h-3.5 w-3.5" />
              </Button>
            </div>
          </div>

          {/* Messages — editorial spacing, academic bubbles */}
          <div
            ref={scrollRef}
            className="flex-1 overflow-y-auto overscroll-contain p-3 space-y-3 bg-slate-50/50 dark:bg-slate-800/20"
          >
            {messages.length === 0 && (
              <div className="rounded-xl border border-slate-200 bg-white p-4 text-center dark:border-slate-800 dark:bg-slate-900">
                <p className="text-[13px] font-semibold text-slate-900 dark:text-slate-100">Quick assistance</p>
                <p className="text-[11px] leading-relaxed text-slate-500 mt-1">Ask about the current lesson, request an example, or get a practice question. No request until you send.</p>
                <div className="mt-3 flex flex-wrap justify-center gap-1.5">
                  {['Explain this concept', 'Give an example', 'Make a practice Q'].map((s) => (
                    <button
                      key={s}
                      type="button"
                      onClick={() => setInput(s)}
                      className="rounded-full bg-white border border-slate-200 px-3 py-1 text-[11px] font-medium text-slate-700 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-300"
                    >
                      {s}
                    </button>
                  ))}
                </div>
              </div>
            )}
            {messages.map((m) => (
              <div key={m.id} className={`flex ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}>
                <div
                  dir={detectContentDir(m.content)}
                  className={`max-w-[82%] rounded-2xl px-3.5 py-2.5 text-[13px] leading-relaxed break-words ${
                    m.role === 'user'
                      ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                      : 'bg-white text-slate-800 dark:bg-slate-800 dark:text-slate-100 border border-slate-200 dark:border-slate-700 shadow-sm'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    m.content ? (
                      <div className="prose prose-sm max-w-none dark:prose-invert prose-p:leading-relaxed prose-p:text-[13px]">
                        <MarkdownRenderer content={m.content} />
                      </div>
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
            {error && (
              <p className="text-xs text-red-600 dark:text-red-400 rounded-lg border border-red-200 bg-white px-3 py-2 dark:border-red-900 dark:bg-red-950/30" role="alert">
                {error}
              </p>
            )}
          </div>

          {/* Composer — minimal, academic */}
          <div className="border-t border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-2.5 shrink-0">
            <div className="flex items-end gap-2 rounded-xl border border-slate-200 bg-slate-50 px-2 py-1.5 dark:border-slate-700 dark:bg-slate-800 focus-within:border-slate-300 dark:focus-within:border-slate-600 focus-within:bg-white dark:focus-within:bg-slate-900 transition-colors">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                placeholder="Ask about this page…"
                rows={1}
                className="flex-1 resize-none bg-transparent px-1 py-1.5 text-[13px] placeholder:text-slate-400 focus:outline-none dark:text-slate-100 max-h-[100px] overflow-y-auto leading-relaxed"
                disabled={loading}
                aria-label="Quick AI Tutor message"
              />
              <Button
                size="sm"
                onClick={handleSend}
                disabled={!input.trim() || loading}
                className="h-8 w-8 p-0 shrink-0 rounded-full"
                aria-label="Send message"
              >
                {loading ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Send className="h-3.5 w-3.5" />}
              </Button>
            </div>
            <p className="mt-1.5 text-[10px] tracking-wide text-slate-400 text-center">R1 Tutor • Gemini • Secure</p>
          </div>
        </div>
      )}
    </>
  );
}
