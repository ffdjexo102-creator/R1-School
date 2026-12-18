'use client';

import { useEffect, useRef, useState } from 'react';
import { ChevronDown, Copy, Check, SendHorizonal } from 'lucide-react';
import Window from './Window';

/**
 * Miniature of `/ai-tutor` — the Study Assistant, running for real inside
 * the preview. The greeting, composer placeholder, persona labels, power
 * presets and model names are the product's own strings; the exchange is
 * a scripted stand-in for Gemini inference (this is a landing page — no
 * network, no key).
 *
 * Interactive: pick a power preset, switch model, type and press Enter —
 * the message lands, the three-dot indicator runs, the reply arrives.
 */

const MODELS = [
  'Gemini 4 Hydrogen',
  'Gemini 3.8 Flash',
  'Gemini 3.5 Flash-Lite',
];

const PRESETS = ['Low', 'Unstable', 'Medium', 'Stable', 'High', 'Max'];

const PERSONAS = ['R1 AI Tutor', 'Math & Science Specialist', 'Socratic Mentor'];

const REPLIES = [
  'Aerobic respiration runs in three stages: glycolysis, the Krebs cycle, then the electron transport chain — that last one produces most of the ATP. Want the equation for each step?',
  'Start by writing what you already know about the problem, then tell me which step stalls. I will ask one question at a time until the method clicks.',
  'Genetics punnett reasoning: cross Bb × Bb, place the alleles on each axis, and read the four boxes — 3 out of 4 show the dominant phenotype on average.',
];

interface Msg {
  id: number;
  role: 'user' | 'assistant';
  text: string;
  time: string;
}

const now = () =>
  new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });

// The seeded conversation shows a fixed clock. Calling `now()` while
// rendering would produce different strings on the server and at
// hydration (a minute apart is enough), and React would throw away the
// whole server-rendered landing page. Visitor-sent messages use `now()`.
const INITIAL_TIME = '14:20';

export default function TutorPreview({ className = '' }: { className?: string }) {
  const [model, setModel] = useState(MODELS[0]);
  const [modelOpen, setModelOpen] = useState(false);
  const [preset, setPreset] = useState('Stable');
  const [persona, setPersona] = useState(PERSONAS[0]);
  const [draft, setDraft] = useState('');
  const [thinking, setThinking] = useState(false);
  const [copied, setCopied] = useState<number | null>(null);
  const [messages, setMessages] = useState<Msg[]>([
    {
      id: 1,
      role: 'assistant',
      text: 'Hello Amine! I am your R1 University Study Assistant powered by Google Gemini.\n\nSelect your persona or model in the composer below and ask any academic question.',
      time: INITIAL_TIME,
    },
    {
      id: 2,
      role: 'user',
      text: 'Why does the electron transport chain produce the most ATP?',
      time: INITIAL_TIME,
    },
    {
      id: 3,
      role: 'assistant',
      text: REPLIES[0],
      time: INITIAL_TIME,
    },
  ]);
  const scrollRef = useRef<HTMLDivElement>(null);
  const replyIndex = useRef(0);

  useEffect(() => {
    const el = scrollRef.current;
    if (el) el.scrollTop = el.scrollHeight;
  }, [messages, thinking]);

  const send = () => {
    const text = draft.trim();
    if (!text || thinking) return;
    setDraft('');
    setMessages((m) => [...m, { id: Date.now(), role: 'user', text, time: now() }]);
    setThinking(true);
    window.setTimeout(() => {
      const reply = REPLIES[replyIndex.current % REPLIES.length];
      replyIndex.current += 1;
      setThinking(false);
      setMessages((m) => [...m, { id: Date.now() + 1, role: 'assistant', text: reply, time: now() }]);
    }, 850);
  };

  const copy = (m: Msg) => {
    navigator.clipboard?.writeText(m.text).catch(() => {});
    setCopied(m.id);
    window.setTimeout(() => setCopied((c) => (c === m.id ? null : c)), 1400);
  };

  return (
    <Window
      kicker="R1 University · Study Assistant"
      meta={<span className="hidden sm:inline">{model}</span>}
      className={className}
      bodyClassName="flex-col overflow-hidden"
      bodyStyle={{ height: 'clamp(330px, 48vh, 480px)' }}
    >
      {/* ── Header: title, persona, power preset row ───────────────────── */}
      <div className="border-b border-paper-line px-4 py-2.5 sm:px-5">
        <div className="flex items-center justify-between gap-3">
          <p className="r1-display text-[15px] leading-none text-paper-ink">Study Assistant</p>
          <div className="relative">
            <button
              type="button"
              onClick={() => setModelOpen((o) => !o)}
              className="ink-mono flex items-center gap-1 rounded-full border border-paper-line2 px-2.5 py-1 text-[9.5px] text-paper-ink transition-colors hover:border-paper-ink/40"
              aria-expanded={modelOpen}
            >
              {model}
              <ChevronDown className="h-3 w-3" aria-hidden="true" />
            </button>
            {modelOpen ? (
              <ul className="ink-fade-in absolute right-0 top-7 z-20 w-44 overflow-hidden rounded-md border border-paper-line2 bg-white py-1 shadow-lg">
                {MODELS.map((m) => (
                  <li key={m}>
                    <button
                      type="button"
                      onClick={() => {
                        setModel(m);
                        setModelOpen(false);
                      }}
                      className={`w-full px-3 py-1.5 text-left text-[11px] transition-colors hover:bg-black/[0.04] ${
                        m === model ? 'font-semibold text-paper-ink' : 'text-paper-dim'
                      }`}
                    >
                      {m}
                    </button>
                  </li>
                ))}
              </ul>
            ) : null}
          </div>
        </div>

        <div className="mt-2 flex flex-wrap items-center gap-1.5">
          <span className="paper-kicker mr-0.5">Power</span>
          {PRESETS.map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => setPreset(p)}
              className={`rounded-full border px-2 py-[3px] text-[9.5px] font-semibold transition-colors ${
                preset === p
                  ? 'border-paper-ink bg-paper-ink text-paper'
                  : 'border-paper-line2 text-paper-dim hover:border-paper-ink/40 hover:text-paper-ink'
              }`}
            >
              {p}
            </button>
          ))}
          <span className="paper-kicker ml-auto hidden sm:inline">Persona</span>
          <button
            type="button"
            onClick={() => {
              const i = PERSONAS.indexOf(persona);
              setPersona(PERSONAS[(i + 1) % PERSONAS.length]);
            }}
            className="hidden rounded-full border border-paper-line2 px-2.5 py-[3px] text-[9.5px] font-semibold text-paper-ink transition-colors hover:border-paper-ink/40 sm:inline-block"
            title="Switch persona"
          >
            {persona}
          </button>
        </div>
      </div>

      {/* ── Thread ─────────────────────────────────────────────────────── */}
      <div ref={scrollRef} className="min-h-0 flex-1 space-y-3 overflow-y-auto px-4 py-3.5 sm:px-5">
        {messages.map((m) => (
          <div key={m.id} className={`flex gap-2.5 ${m.role === 'user' ? 'flex-row-reverse' : ''}`}>
            <span
              className={`ink-mono mt-0.5 flex h-6 w-6 shrink-0 items-center justify-center rounded-full text-[8.5px] font-bold ${
                m.role === 'user' ? 'bg-[var(--color-text-primary)] text-[var(--color-background-card)]' : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
              }`}
              aria-hidden="true"
            >
              {m.role === 'user' ? 'AM' : 'R1'}
            </span>
            <div className={`min-w-0 max-w-[86%] ${m.role === 'user' ? 'text-right' : ''}`}>
              <div
                className={`whitespace-pre-wrap break-words rounded-lg px-3 py-2 text-left text-[11.5px] leading-relaxed ${
                  m.role === 'user'
                    ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                    : 'border border-[var(--color-border)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)]'
                }`}
              >
                {m.text}
              </div>
              <div className="mt-1 flex items-center gap-2 text-[9px] text-paper-dim">
                <span className="ink-mono">{m.time}</span>
                <button
                  type="button"
                  onClick={() => copy(m)}
                  className="inline-flex items-center gap-1 transition-colors hover:text-paper-ink"
                >
                  {copied === m.id ? (
                    <Check className="h-2.5 w-2.5" aria-hidden="true" />
                  ) : (
                    <Copy className="h-2.5 w-2.5" aria-hidden="true" />
                  )}
                  {copied === m.id ? 'Copied' : 'Copy'}
                </button>
              </div>
            </div>
          </div>
        ))}

        {thinking ? (
          <div className="flex items-center gap-2.5">
            <span
              className="ink-mono flex h-6 w-6 shrink-0 items-center justify-center rounded-full bg-[var(--color-accent)] text-[8.5px] font-bold text-[var(--color-on-accent)]"
              aria-hidden="true"
            >
              R1
            </span>
            <span className="flex items-center gap-1 rounded-lg border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-2.5">
              {[0, 1, 2].map((i) => (
                <span
                  key={i}
                  className="h-1.5 w-1.5 animate-bounce rounded-full bg-[var(--color-text-secondary)]"
                  style={{ animationDelay: `${i * 120}ms` }}
                />
              ))}
            </span>
          </div>
        ) : null}
      </div>

      {/* ── Composer ───────────────────────────────────────────────────── */}
      <div className="border-t border-[var(--color-border)] bg-[var(--color-background-surface)] px-4 py-2.5 sm:px-5">
        <form
          onSubmit={(e) => {
            e.preventDefault();
            send();
          }}
          className="flex items-center gap-2"
        >
          <input
            value={draft}
            onChange={(e) => setDraft(e.target.value)}
            placeholder={`Ask Gemini (${persona})...`}
            aria-label="Ask Gemini"
            className="min-w-0 flex-1 rounded-full border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-3.5 py-2 text-[11.5px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:border-[var(--color-accent)] focus:outline-none"
          />
          <button
            type="submit"
            aria-label="Send message"
            className="flex h-8 w-8 shrink-0 items-center justify-center rounded-full bg-paper-ink text-paper transition-colors hover:bg-black disabled:opacity-40"
            disabled={!draft.trim() || thinking}
          >
            <SendHorizonal className="h-3.5 w-3.5" aria-hidden="true" />
          </button>
        </form>
      </div>
    </Window>
  );
}
