'use client';

import { useState } from 'react';
import { Check, ChevronLeft, ChevronRight, Play } from 'lucide-react';
import Window from './Window';
import { PaperMeter } from './paper';

/**
 * Miniature of the two authoring surfaces a learner actually lives in:
 * a lesson (`/lessons/:id`) and Presentation Studio.
 *
 * Lesson side: the Contents rail, the part pager and the completion
 * meter, all driven by real clicks — selecting a part moves the pager and
 * the meter. Studio side: the real create flow (title → Create → a deck
 * in "My presentations"), slide thumbnails and the Present action with
 * its F5 hint and "Saved hh:mm" status.
 */

const PARTS = [
  'Orientation',
  'Core idea',
  'Mechanism, step by step',
  'Worked example',
  'Practice',
  'Check yourself',
];

const SLIDE_TITLES = ['The Ottoman Empire', 'Rise, 1299–1453', 'Institutions & law'];

interface Deck {
  id: string;
  title: string;
  saved: string;
  at: string;
}

export default function LearnPreview({ className = '' }: { className?: string }) {
  const [tab, setTab] = useState<'lesson' | 'studio'>('lesson');
  const [part, setPart] = useState(4);
  const [decks, setDecks] = useState<Deck[]>([
    { id: 'd1', title: 'The Ottoman Empire', saved: 'Saved 14:02', at: '3 / 12' },
  ]);
  const [selected, setSelected] = useState('d1');
  const [title, setTitle] = useState('');
  const [slide, setSlide] = useState(1);

  const total = 12;
  const pct = Math.round((part / total) * 100);
  const activeDeck = decks.find((d) => d.id === selected) ?? decks[0];

  const create = () => {
    const t = title.trim();
    if (!t) return;
    const id = `d${Date.now()}`;
    const time = new Date().toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: false });
    setDecks((d) => [...d, { id, title: t, saved: `Saved ${time}`, at: '0 / 6' }]);
    setSelected(id);
    setTitle('');
  };

  return (
    <Window
      kicker={tab === 'lesson' ? 'R1 University · Lesson' : 'R1 University · Presentation Studio'}
      meta={<span className="hidden sm:inline">{tab === 'lesson' ? 'Biology · Stage 1' : '1 deck'}</span>}
      className={className}
      bodyClassName="flex-col overflow-hidden"
      bodyStyle={{ height: 'clamp(330px, 48vh, 480px)' }}
    >
      {/* Tabs */}
      <div className="flex items-center gap-1 border-b border-[var(--color-border)] bg-[var(--color-background-surface)] px-3 py-1.5">
        {(['lesson', 'studio'] as const).map((t) => (
          <button
            key={t}
            type="button"
            onClick={() => setTab(t)}
            className={`rounded-md px-2.5 py-1 text-[10.5px] font-semibold transition-colors ${
              tab === t
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]'
            }`}
          >
            {t === 'lesson' ? 'Lesson' : 'Presentation Studio'}
          </button>
        ))}
        <span className="ink-mono ml-auto hidden text-[9.5px] uppercase tracking-[0.14em] text-[var(--color-text-secondary)] sm:inline">
          {tab === 'lesson' ? `Part ${part} of ${total}` : 'Visual deck'}
        </span>
      </div>

      {tab === 'lesson' ? (
        <div key="lesson" className="ink-fade-in flex min-h-0 flex-1">
          {/* Contents rail */}
          <nav
            aria-label="Lesson contents"
            className="w-[136px] shrink-0 overflow-hidden border-r border-[var(--color-border)] bg-[var(--color-background-surface)] px-2.5 py-3"
          >
            <p className="paper-kicker px-1">Contents</p>
            <ol className="mt-2 space-y-0.5">
              {PARTS.map((p, i) => {
                const n = i + 1;
                const isActive = part === n;
                const done = part > n;
                return (
                  <li key={p}>
                    <button
                      type="button"
                      onClick={() => setPart(n)}
                      className={`flex w-full items-center gap-1.5 rounded-md px-1.5 py-1.5 text-left transition-colors ${
                        isActive ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]' : 'text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]'
                      }`}
                    >
                      <span
                        className={`ink-mono flex h-3.5 w-3.5 shrink-0 items-center justify-center rounded-full text-[7px] ${
                          done
                            ? isActive
                              ? 'bg-[var(--color-background-card)] text-[var(--color-text-primary)]'
                              : 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                            : isActive
                              ? 'bg-[var(--color-background-card)] text-[var(--color-text-primary)]'
                              : 'border border-[var(--color-border-emphasized)]'
                        }`}
                      >
                        {done ? <Check className="h-2 w-2" aria-hidden="true" /> : n}
                      </span>
                      <span className="truncate text-[10.5px] font-medium">{p}</span>
                    </button>
                  </li>
                );
              })}
            </ol>
            <p className="ink-mono mt-3 border-t border-[var(--color-border)] px-1 pt-2 text-[9px] text-[var(--color-text-secondary)]">
              +6 more parts
            </p>
          </nav>

          {/* Reading pane */}
          <div className="flex min-w-0 flex-1 flex-col px-4 py-3.5 sm:px-5">
            <p className="paper-kicker">Biology · Stage 1 · Level 2</p>
            <h3 className="r1-display mt-1 text-[19px] leading-tight text-[var(--color-text-primary)] sm:text-[22px]">
              Cellular Processes
            </h3>
            <div className="mt-1.5 h-0.5 w-full bg-[var(--color-text-primary)]" />

            <div className="mt-2.5 min-h-0 flex-1 overflow-hidden">
              <p className="text-[11.5px] leading-relaxed text-[var(--color-text-primary)]">
                Respiration releases the energy stored in glucose in a controlled sequence, not in
                one burst. Each step is catalysed by a specific enzyme, and the useful energy is
                captured in ATP as it is released.
              </p>
              <div className="mt-2.5 border-l-2 border-[var(--color-accent)] bg-[var(--color-background-surface)] px-3 py-2">
                <p className="paper-kicker">Key idea</p>
                <p className="mt-1 text-[11.5px] leading-relaxed text-[var(--color-text-primary)]">
                  ATP is the cell&rsquo;s immediately usable energy currency — glucose is the
                  storage.
                </p>
              </div>
              <dl className="mt-3 grid grid-cols-3 gap-3 border-t border-paper-line pt-2.5">
                {[
                  { t: 'Aerobic', d: 'with oxygen' },
                  { t: 'Anaerobic', d: 'without' },
                  { t: 'Yield', d: '~30 ATP' },
                ].map((s) => (
                  <div key={s.t}>
                    <dt className="paper-kicker">{s.t}</dt>
                    <dd className="mt-0.5 text-[11px] text-paper-ink">{s.d}</dd>
                  </div>
                ))}
              </dl>
            </div>

            {/* Pager + completion */}
            <div className="mt-2 flex flex-wrap items-center gap-3 border-t border-paper-line pt-2.5">
              <div className="flex items-center gap-1">
                <button
                  type="button"
                  aria-label="Previous part"
                  onClick={() => setPart((p) => Math.max(1, p - 1))}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-paper-line2 text-paper-ink transition-colors hover:border-paper-ink"
                >
                  <ChevronLeft className="h-3 w-3" aria-hidden="true" />
                </button>
                <span className="ink-mono w-16 text-center text-[10px] text-paper-ink">
                  Part {part} of {total}
                </span>
                <button
                  type="button"
                  aria-label="Next part"
                  onClick={() => setPart((p) => Math.min(total, p + 1))}
                  className="flex h-6 w-6 items-center justify-center rounded-full border border-paper-line2 text-paper-ink transition-colors hover:border-paper-ink"
                >
                  <ChevronRight className="h-3 w-3" aria-hidden="true" />
                </button>
              </div>
              <div className="min-w-[120px] flex-1">
                <PaperMeter value={pct} detail={`${pct}% complete`} ember />
              </div>
            </div>
          </div>
        </div>
      ) : (
        <div key="studio" className="ink-fade-in flex min-h-0 flex-1 flex-col px-4 py-3.5 sm:px-5">
          {/* Create flow */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              create();
            }}
            className="flex items-center gap-2"
          >
            <input
              value={title}
              onChange={(e) => setTitle(e.target.value)}
              placeholder='Presentation title — e.g. "The Ottoman Empire"'
              aria-label="Presentation title"
              className="min-w-0 flex-1 rounded-md border border-paper-line2 bg-white px-3 py-2 text-[11.5px] text-paper-ink placeholder:text-paper-dim focus:border-paper-ink/40 focus:outline-none"
            />
            <button
              type="submit"
              disabled={!title.trim()}
              className="shrink-0 rounded-md bg-paper-ink px-3.5 py-2 text-[11px] font-semibold text-paper transition-colors hover:bg-black disabled:opacity-35"
            >
              Create
            </button>
          </form>

          <div className="mt-3 grid min-h-0 flex-1 grid-cols-1 gap-3 sm:grid-cols-5">
            {/* My presentations */}
            <div className="min-w-0 sm:col-span-2">
              <p className="paper-kicker">My presentations</p>
              <div className="mt-1.5 h-0.5 w-full bg-paper-ink" />
              <ul className="mt-1 space-y-1">
                {decks.map((d) => (
                  <li key={d.id}>
                    <button
                      type="button"
                      onClick={() => setSelected(d.id)}
                      className={`paper-row w-full rounded-md border px-2 py-2 text-left transition-colors ${
                        selected === d.id
                          ? 'border-paper-ink bg-white'
                          : 'border-paper-line hover:border-paper-line2'
                      }`}
                    >
                      <span className="block truncate text-[11.5px] font-semibold text-paper-ink">
                        {d.title}
                      </span>
                      <span className="ink-mono mt-0.5 block text-[9.5px] text-paper-dim">
                        {d.saved} · {d.at}
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {decks.length === 0 ? (
                <p className="mt-2 text-[10.5px] text-paper-dim">
                  No presentations yet — create one above.
                </p>
              ) : null}
            </div>

            {/* Slide canvas */}
            <div className="flex min-w-0 flex-col sm:col-span-3">
              <div className="flex items-center justify-between gap-2">
                <span className="ink-mono text-[9.5px] text-paper-dim">
                  {activeDeck ? activeDeck.title : '—'}
                </span>
                <span className="flex items-center gap-2">
                  <span className="ink-mono text-[9.5px] text-paper-dim">
                    {slide + 1} / {activeDeck && activeDeck.id === 'd1' ? 12 : 6}
                  </span>
                  <span className="inline-flex items-center gap-1 rounded-md bg-paper-ink px-2 py-1 text-[9.5px] font-semibold text-paper">
                    <Play className="h-2.5 w-2.5" aria-hidden="true" />
                    Present
                  </span>
                </span>
              </div>

              <div className="mt-1.5 flex min-h-0 flex-1 flex-col overflow-hidden rounded-md border border-paper-line bg-white">
                <div className="flex items-center justify-between border-b border-paper-line px-3 py-1.5">
                  <span className="ink-mono text-[9px] text-paper-dim">
                    {activeDeck ? activeDeck.saved : 'Saved 14:02'}
                  </span>
                  <span className="ink-mono text-[9px] uppercase tracking-[0.14em] text-paper-dim">
                    F5 · Present
                  </span>
                </div>
                <div className="flex min-h-0 flex-1 flex-col justify-center px-4 py-3">
                  <p className="paper-kicker">Slide {slide + 1}</p>
                  <p className="r1-display mt-1 text-[17px] leading-tight text-paper-ink sm:text-[20px]">
                    {SLIDE_TITLES[slide] ?? activeDeck?.title ?? 'Untitled'}
                  </p>
                  <div className="mt-1.5 h-0.5 w-10 bg-[var(--color-accent)]" />
                  <p className="mt-2 text-[10.5px] leading-relaxed text-[var(--color-text-secondary)]">
                    {slide === 0
                      ? 'Canva-class visual decks with structured HTML output.'
                      : 'Edit visually — R1 owns the document state.'}
                  </p>
                </div>
                <div className="flex gap-1.5 border-t border-[var(--color-border)] px-3 py-2">
                  {SLIDE_TITLES.map((t, i) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => setSlide(i)}
                      aria-label={`Slide ${i + 1}`}
                      className={`h-8 w-12 shrink-0 rounded-sm border text-[7.5px] leading-none transition-colors ${
                        slide === i
                          ? 'border-[var(--color-accent)] bg-[var(--color-background-surface)]'
                          : 'border-[var(--color-border)] bg-[var(--color-background-card)] hover:border-[var(--color-border-emphasized)]'
                      }`}
                    >
                      <span className="block truncate px-1 pt-2 text-[var(--color-text-secondary)]">{i + 1}</span>
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        </div>
      )}
    </Window>
  );
}
