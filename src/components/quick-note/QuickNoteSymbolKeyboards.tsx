'use client';

/**
 * R1 University — Quick Note math / physics symbol keyboards.
 *
 * Compact category-based popover: a Math/Physics tab pair plus one category
 * selector, rendering a small grid of symbol buttons. Structural symbols
 * insert LaTeX (rendered by the existing KaTeX stack); single symbols insert
 * as plain characters.
 */

import { useState } from 'react';
import { useQuickNote } from '@/context/QuickNoteContext';
import { getSymbolGroups, type SymbolTab } from '@/components/quick-note/symbols';
import { cn } from '@/lib/utils';
import { Select } from '@/components/ui/select';

export function QuickNoteSymbolKeyboards() {
  const { insertSymbol } = useQuickNote();
  const [tab, setTab] = useState<SymbolTab>('math');
  const groups = getSymbolGroups(tab);
  const [groupId, setGroupId] = useState(groups[0].id);
  const active = groups.find((g) => g.id === groupId) ?? groups[0];

  const switchTab = (t: SymbolTab) => {
    setTab(t);
    const next = getSymbolGroups(t);
    setGroupId(next[0].id);
  };

  return (
    <div
      className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-2"
      aria-label="Symbol keyboard"
    >
      <div className="flex items-center gap-1.5" role="tablist" aria-label="Symbol categories">
        {(['math', 'physics'] as SymbolTab[]).map((t) => (
          <button
            key={t}
            type="button"
            role="tab"
            aria-selected={tab === t}
            onClick={() => switchTab(t)}
            className={cn(
              'h-7 rounded-[6px] px-2.5 text-xs font-semibold transition-colors',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
              tab === t
                ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)] shadow-[var(--shadow-low)]'
                : 'text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)]',
            )}
          >
            {t === 'math' ? 'Math' : 'Physics'}
          </button>
        ))}
        <label className="sr-only" htmlFor="qn-symbol-group">
          Symbol group
        </label>
        <Select
          id="qn-symbol-group"
          size="xs"
          aria-label="Symbol group"
          value={active.id}
          onChange={(e) => setGroupId(e.target.value)}
          className="ms-auto w-auto max-w-[148px]"
        >
          {groups.map((g) => (
            <option key={g.id} value={g.id}>
              {g.label}
            </option>
          ))}
        </Select>
      </div>

      <div className="mt-2 grid grid-cols-7 gap-1" role="group" aria-label={active.label}>
        {active.entries.map((entry) => (
          <button
            key={`${active.id}-${entry.display}-${entry.insert}`}
            type="button"
            onClick={() => insertSymbol(entry)}
            title={entry.hint}
            aria-label={`Insert ${entry.hint}`}
            className={cn(
              'flex h-8 items-center justify-center rounded-[6px] border text-[13px]',
              'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)]',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]',
            )}
          >
            {entry.display}
          </button>
        ))}
      </div>
    </div>
  );
}
