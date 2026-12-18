'use client';

import { useState } from 'react';
import {
  ArrowRight,
  BookOpen,
  GraduationCap,
  LayoutDashboard,
  MessageSquareText,
  Presentation,
  Sparkles,
  TrendingUp,
  Users,
  Wand2,
} from 'lucide-react';
import Window from './Window';
import { PaperIndex, PaperMeter, PaperRow, PaperSection, PaperStats } from './paper';

/**
 * Miniature of `/dashboard` — the app's editorial overview at preview
 * scale, fully interactive: the collapsed rail (the product's real nav
 * order) switches between the overview and the lesson list.
 *
 * Copy and structure come from the product itself: the R1 masthead, the
 * "Up next" continuation block, the Standing ledger with its stat
 * triplet, and the divider-row lesson list are exactly what the real
 * dashboard renders — no cards, no shadows, one register rule per block.
 */

type ViewId = 'dashboard' | 'lessons';

/** The rail keeps the product's real sidebar order. */
const RAIL: {
  label: string;
  Icon: typeof LayoutDashboard;
  view?: ViewId;
  badge?: string;
}[] = [
  { label: 'Dashboard', Icon: LayoutDashboard, view: 'dashboard' },
  { label: 'Lessons', Icon: BookOpen, view: 'lessons' },
  { label: 'Course Generator', Icon: Wand2 },
  { label: 'Presentation Studio', Icon: Presentation },
  { label: 'Study Assistant', Icon: MessageSquareText, badge: 'AI' },
  { label: 'Community', Icon: Users },
  { label: 'Progress', Icon: TrendingUp },
];

const LESSONS = [
  { title: 'Cell Structure', meta: 'Biology · Stage 1 · today', pct: 100 },
  { title: 'Cellular Processes', meta: 'Biology · Stage 1 · yesterday', pct: 71 },
  { title: 'Genetics', meta: 'Biology · Stage 2 · 3 days ago', pct: 40 },
  { title: 'Ecology', meta: 'Biology · Stage 3 · last week', pct: 0 },
];

export default function DashboardPreview({ className = '' }: { className?: string }) {
  const [view, setView] = useState<ViewId>('dashboard');

  return (
    <Window
      kicker="R1 University · Dashboard"
      meta={<span className="hidden sm:inline">Academic year 2025–2026</span>}
      className={className}
      bodyClassName="flex-row overflow-hidden"
      bodyStyle={{ height: 'clamp(320px, 46vh, 470px)' }}
    >
      {/* ── Collapsed rail (the product's real order) ─────────────────── */}
      <nav
        aria-label="Dashboard preview sections"
        className="flex w-[58px] shrink-0 flex-col gap-0.5 border-r border-[var(--color-border)] bg-[var(--color-background-surface)] py-2"
      >
        {RAIL.map((item) => {
          const isActive = view === item.view;
          const enabled = Boolean(item.view);
          return (
            <button
              key={item.label}
              type="button"
              title={enabled ? item.label : `${item.label} — in the full app`}
              aria-current={isActive ? 'page' : undefined}
              onClick={() => item.view && setView(item.view)}
              className={`relative mx-1 flex flex-col items-center gap-1 rounded-md px-1 py-1.5 transition-colors duration-150 ${
                isActive ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]'
              } ${enabled ? 'cursor-pointer' : 'cursor-default opacity-55'}`}
            >
              <item.Icon className="h-3.5 w-3.5" aria-hidden="true" />
              <span className="w-full truncate text-center text-[7.5px] font-semibold uppercase tracking-[0.06em]">
                {item.label}
              </span>
              {item.badge ? (
                <span
                  className={`ink-mono absolute -top-0.5 right-0 rounded-sm px-[3px] text-[6.5px] font-bold leading-[1.4] ${
                    isActive ? 'bg-[var(--color-background-card)] text-[var(--color-text-primary)]' : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  }`}
                >
                  {item.badge}
                </span>
              ) : null}
            </button>
          );
        })}
        <span className="mt-auto flex items-center justify-center pt-2 text-paper-dim">
          <GraduationCap className="h-3.5 w-3.5" aria-hidden="true" />
        </span>
      </nav>

      {/* ── Views ─────────────────────────────────────────────────────── */}
      <div className="min-w-0 flex-1 overflow-hidden px-4 py-3.5 sm:px-5">
        {view === 'dashboard' ? (
          <div key="dashboard" className="ink-fade-in flex h-full flex-col gap-3">
            <header>
              <p className="paper-kicker">R1 University · Academic overview</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <h3 className="r1-display text-[19px] leading-none text-paper-ink sm:text-[22px]">
                  Good to see you, Amine.
                </h3>
                <p className="ink-mono text-[10px] text-paper-dim">
                  Level 4 · 1,376 XP · Academic year 2025–2026
                </p>
              </div>
              <div className="mt-1.5 h-0.5 w-full bg-paper-ink" />
            </header>

            <div className="grid min-h-0 flex-1 grid-cols-1 gap-4 sm:grid-cols-5">
              {/* Continue studying */}
              <PaperSection
                label="Continue studying"
                className="min-w-0 sm:col-span-3"
                action={<span className="ink-mono text-[9.5px] text-paper-dim">All lessons</span>}
              >
                <div className="mt-2.5">
                  <p className="paper-kicker">Up next</p>
                  <p className="r1-display mt-1 text-[17px] leading-tight text-paper-ink">
                    Cellular Processes
                  </p>
                  <p className="mt-0.5 text-[11px] text-paper-dim">Biology · Stage 1 · Level 2</p>
                  <div className="mt-3 max-w-[280px]">
                    <PaperMeter value={71} label="Stage mastery" detail="71%" ember />
                  </div>
                  <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-2">
                    <span className="inline-flex items-center gap-1.5 rounded-full bg-paper-ink px-3.5 py-1.5 text-[11px] font-semibold text-paper transition-colors hover:bg-black">
                      Continue path <ArrowRight className="h-3 w-3" aria-hidden="true" />
                    </span>
                    <span className="ink-mono text-[9.5px] text-paper-dim">Biology — Stage 1</span>
                  </div>
                </div>

                <div className="mt-3">
                  <p className="paper-kicker">Recent lessons</p>
                  <div className="mt-1.5">
                    {LESSONS.slice(0, 2).map((l, i) => (
                      <PaperRow
                        key={l.title}
                        n={i + 1}
                        title={l.title}
                        meta={l.meta}
                        trailing={`${l.pct}%`}
                      />
                    ))}
                  </div>
                </div>
              </PaperSection>

              {/* Standing */}
              <PaperSection label="Standing" className="min-w-0 sm:col-span-2">
                <div className="mt-2.5">
                  <p className="paper-kicker">Biology</p>
                  <p className="r1-display mt-1 text-[17px] leading-tight text-paper-ink">
                    Stage 1 · Level 2
                  </p>
                  <p className="mt-0.5 text-[11px] text-paper-dim">Cell Foundations</p>
                </div>
                <div className="mt-3">
                  <PaperStats
                    items={[
                      { v: '4', l: 'Lessons' },
                      { v: '2', l: 'Projects' },
                      { v: '68%', l: 'Level 4' },
                    ]}
                  />
                </div>
                <ol className="mt-3 space-y-1.5">
                  {['Genetics', 'Human Physiology', 'Ecology'].map((s, i) => (
                    <li key={s} className="flex items-baseline gap-2.5 text-[11.5px]">
                      <PaperIndex n={i + 1} />
                      <span className="min-w-0 flex-1 truncate text-paper-ink/85">{s}</span>
                      <span className="ink-mono shrink-0 text-[9.5px] text-paper-dim">
                        S{i + 1}·L{i + 1}
                      </span>
                    </li>
                  ))}
                </ol>
                <p className="mt-3 border-t border-paper-line pt-2 text-[10.5px] font-semibold text-paper-ink">
                  View learning path →
                </p>
              </PaperSection>
            </div>
          </div>
        ) : (
          <div key="lessons" className="ink-fade-in flex h-full flex-col">
            <header>
              <p className="paper-kicker">R1 University · Lessons</p>
              <div className="mt-1 flex flex-wrap items-end justify-between gap-x-4 gap-y-1">
                <h3 className="r1-display text-[19px] leading-none text-paper-ink sm:text-[22px]">
                  Recent lessons
                </h3>
                <span className="ink-mono text-[10px] text-paper-dim">4 lessons · Biology</span>
              </div>
              <div className="mt-1.5 h-0.5 w-full bg-paper-ink" />
            </header>

            <div className="mt-3 flex min-h-0 flex-1 flex-col">
              <div>
                {LESSONS.map((l, i) => (
                  <PaperRow
                    key={l.title}
                    n={i + 1}
                    title={l.title}
                    meta={l.meta}
                    trailing={`${l.pct}%`}
                  />
                ))}
              </div>

              <div className="mt-auto flex flex-wrap items-center justify-between gap-3 border-t-2 border-paper-ink pt-3">
                <p className="max-w-[36ch] text-[10.5px] leading-relaxed text-paper-dim">
                  Lessons are set to your stage and interests — R1 builds the parts, you work
                  through them.
                </p>
                <span className="inline-flex items-center gap-1.5 rounded-full border border-paper-ink/70 px-3.5 py-1.5 text-[11px] font-semibold text-paper-ink">
                  Generate lesson <Sparkles className="h-3 w-3" aria-hidden="true" />
                </span>
              </div>
            </div>
          </div>
        )}
      </div>
    </Window>
  );
}
