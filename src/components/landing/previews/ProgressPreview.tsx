'use client';

import { useState } from 'react';
import Window from './Window';
import { PaperMeter, PaperSection, PaperStats } from './paper';

/**
 * Miniature of the Progress surface: the level ledger, the leaderboard and
 * the XP activity feed. Real strings from the product — "Ranked by earned
 * XP", "{n} XP to Level {n+1}", the excluded-teachers note — and a real
 * three-way switch between them.
 */

type Tab = 'standing' | 'leaderboard' | 'activity';

const TABS: { id: Tab; label: string }[] = [
  { id: 'standing', label: 'Standing' },
  { id: 'leaderboard', label: 'Leaderboard' },
  { id: 'activity', label: 'XP activity' },
];

const BOARD = [
  { name: 'Yasmine B.', level: 5, xp: '2,480' },
  { name: 'Mehdi A.', level: 5, xp: '2,115' },
  { name: 'Amine K.', level: 4, xp: '1,376', me: true },
  { name: 'Salma R.', level: 4, xp: '1,290' },
  { name: 'Omar T.', level: 3, xp: '980' },
];

const EVENTS = [
  { label: 'Cellular Processes — lesson complete', amount: 40, at: 'Today 09:42' },
  { label: 'Cell Structure quiz — 92/100', amount: 35, at: 'Yesterday' },
  { label: 'Project submitted — Genetics', amount: 60, at: 'Mon' },
  { label: 'Daily streak — 6 days', amount: 15, at: 'Mon' },
];

export default function ProgressPreview({ className = '' }: { className?: string }) {
  const [tab, setTab] = useState<Tab>('leaderboard');

  return (
    <Window
      kicker="R1 University · Progress"
      meta={<span className="hidden sm:inline">Ranked by earned XP</span>}
      className={className}
      bodyClassName="flex-col overflow-hidden"
      bodyStyle={{ height: 'clamp(330px, 48vh, 470px)' }}
    >
      {/* Segmented control */}
      <div className="flex items-center gap-1 border-b border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-1.5">
        {TABS.map((t) => (
          <button
            key={t.id}
            type="button"
            onClick={() => setTab(t.id)}
            className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
              tab === t.id
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {t.label}
          </button>
        ))}
        <span className="ink-mono ml-auto hidden text-[9.5px] uppercase tracking-[0.14em] text-[var(--color-text-secondary)] sm:inline">
          Level 4 · Rank 3
        </span>
      </div>

      <div className="min-h-0 flex-1 overflow-hidden px-4 py-3.5 sm:px-5">
        {tab === 'standing' && (
          <div key="standing" className="ink-fade-in flex h-full flex-col">
            <PaperSection label="Standing" hint="1,376 XP · Rank 3 · 2 projects">
              <div className="mt-3 grid gap-4 sm:grid-cols-2">
                <div>
                  <p className="paper-kicker">Current level</p>
                  <p className="r1-display mt-1 text-[34px] leading-none text-paper-ink">Level 4</p>
                  <p className="ink-mono mt-1.5 text-[10px] text-paper-dim">1,376 XP total</p>
                  <div className="mt-3">
                    <PaperMeter
                      value={68}
                      label="68% into this level"
                      detail="224 XP to Level 5"
                      ember
                    />
                  </div>
                </div>
                <div className="flex flex-col justify-between gap-3">
                  <div className="rounded-md border border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-2.5">
                    <p className="paper-kicker">This week</p>
                    <p className="mt-1 text-[13px] font-semibold text-[var(--color-text-primary)]">
                      185 XP · 6 day streak
                    </p>
                    <p className="mt-0.5 text-[10.5px] text-[var(--color-text-secondary)]">
                      Lessons, quizzes and projects award XP automatically.
                    </p>
                  </div>
                  <PaperStats
                    items={[
                      { v: '4', l: 'Lessons' },
                      { v: '2', l: 'Projects' },
                      { v: '3', l: 'Rank' },
                    ]}
                  />
                </div>
              </div>
            </PaperSection>
            <p className="mt-4 border-t border-paper-line pt-2.5 text-[10.5px] leading-relaxed text-paper-dim">
              XP reflects engagement; your stage and level are the academic placement.
            </p>
          </div>
        )}

        {tab === 'leaderboard' && (
          <div key="leaderboard" className="ink-fade-in flex h-full flex-col">
            <PaperSection
              label="Leaderboard"
              hint="Ranked by earned XP"
              action={<span className="ink-mono text-[9.5px] text-paper-dim">Refresh</span>}
            >
              <p className="mt-2.5 text-[10.5px] leading-relaxed text-paper-dim">
                Healthy academic competition — every learner ranked by earned XP. Teachers and
                admins are excluded.
              </p>

              <ol className="mt-2">
                {BOARD.map((p, i) => (
                  <li
                    key={p.name}
                    className="paper-row flex items-center gap-3 border-t border-paper-line py-2.5 last:border-b"
                  >
                    <span className="ink-mono w-5 shrink-0 text-[10px] text-paper-dim">
                      {String(i + 1).padStart(2, '0')}
                    </span>
                    <span
                      className={`ink-mono flex h-7 w-7 shrink-0 items-center justify-center rounded-full text-[9px] font-bold ${
                        p.me ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'bg-[var(--color-background-surface)] text-[var(--color-text-secondary)] border border-[var(--color-border)]'
                      }`}
                      aria-hidden="true"
                    >
                      {p.name
                        .split(' ')
                        .map((s) => s[0])
                        .join('')
                        .slice(0, 2)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span
                        className={`block truncate text-[12.5px] text-paper-ink ${
                          p.me ? 'font-bold' : 'font-semibold'
                        }`}
                      >
                        {p.name}
                        {p.me ? ' · You' : ''}
                      </span>
                      <span className="ink-mono block text-[9.5px] text-paper-dim">
                        Level {p.level}
                      </span>
                    </span>
                    <span className="ink-mono shrink-0 text-[11px] font-semibold tabular-nums text-paper-ink">
                      {p.xp} XP
                    </span>
                  </li>
                ))}
              </ol>
            </PaperSection>
          </div>
        )}

        {tab === 'activity' && (
          <div key="activity" className="ink-fade-in flex h-full flex-col">
            <PaperSection label="XP activity" hint="Recent events">
              <ol className="mt-2.5">
                {EVENTS.map((e) => (
                  <li
                    key={e.label}
                    className="paper-row flex items-center gap-3 border-t border-paper-line py-2.5 last:border-b"
                  >
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-[12px] font-semibold text-paper-ink">
                        {e.label}
                      </span>
                      <span className="ink-mono block text-[9.5px] text-paper-dim">{e.at}</span>
                    </span>
                    <span className="ink-mono shrink-0 text-[11px] font-semibold tabular-nums text-paper-ink">
                      +{e.amount} XP
                    </span>
                  </li>
                ))}
              </ol>

              <div className="mt-4 grid gap-3 border-t-2 border-paper-ink pt-3 sm:grid-cols-3">
                {[
                  { v: '71%', l: 'Stage mastery' },
                  { v: '6', l: 'Day streak' },
                  { v: '42%', l: 'Lesson done' },
                ].map((s) => (
                  <div key={s.l}>
                    <p className="paper-kicker">{s.l}</p>
                    <p className="r1-display mt-1 text-[22px] leading-none text-paper-ink">
                      {s.v}
                    </p>
                  </div>
                ))}
              </div>
            </PaperSection>
          </div>
        )}
      </div>
    </Window>
  );
}
