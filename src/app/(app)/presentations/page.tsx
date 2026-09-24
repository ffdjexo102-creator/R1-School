'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Plus, Loader2, Trash2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Masthead, R1Section } from '@/components/r1/R1';
import { createPresentationRemote, listPresentations } from '@/lib/presentations/client';
import type { PresentationRow } from '@/lib/presentations/client';

export default function PresentationsPage() {
  const [rows, setRows] = useState<PresentationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [title, setTitle] = useState('');
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState('');

  const refresh = useCallback(async () => {
    setLoading(true);
    try {
      setRows(await listPresentations());
    } catch {
      setError('Could not load presentations.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => { void refresh(); }, [refresh]);

  const create = async () => {
    if (creating) return;
    setCreating(true);
    setError('');
    try {
      const row = await createPresentationRemote(title.trim() || 'Untitled presentation');
      window.location.href = `/presentations/${row.id}`;
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not create presentation.');
      setCreating(false);
    }
  };

  const remove = async (id: string, name: string) => {
    if (!confirm(`Delete "${name}"? This cannot be undone.`)) return;
    const res = await fetch(`/api/presentations/${id}`, { method: 'DELETE' });
    if (res.ok) void refresh();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Presentation Studio"
        title="Presentations"
        lede="Canva-class visual decks with structured HTML output. Edit visually — R1 owns the document state."
      />
      <R1Section label="New presentation">
        <div className="flex flex-col gap-2.5 border-t-2 border-slate-900 pt-5 sm:flex-row sm:items-center dark:border-slate-100">
          <Input
            value={title}
            onChange={(e) => setTitle(e.target.value)}
            onKeyDown={(e) => e.key === 'Enter' && void create()}
            placeholder="Presentation title — e.g. “The Ottoman Empire”"
            aria-label="Presentation title"
            className="h-12 flex-1"
          />
          <Button onClick={() => void create()} disabled={creating} className="h-12 px-6">
            {creating ? <Loader2 className="h-4 w-4 animate-spin" /> : <Plus className="h-4 w-4" />}
            {creating ? 'Creating…' : 'Create'}
          </Button>
        </div>
        {error && <p className="mt-3 text-sm text-red-600" role="alert">{error}</p>}
      </R1Section>
      <R1Section label="My presentations" hint={loading ? undefined : `${rows.length}`}>
        {loading ? (
          <p className="border-t border-slate-200 py-8 text-sm text-slate-500 dark:border-slate-800">Loading…</p>
        ) : rows.length === 0 ? (
          <p className="border-t border-slate-200 py-8 text-sm text-slate-500 dark:border-slate-800">No presentations yet — create one above.</p>
        ) : (
          <ol className="mt-1">
            {rows.map((r) => (
              <li key={r.id} className="border-t border-slate-200 last:border-b dark:border-slate-800">
                <div className="flex items-center gap-4 py-4">
                  <Link href={`/presentations/${r.id}`} className="min-w-0 flex-1">
                    <span className="block truncate text-[14px] font-semibold hover:underline hover:underline-offset-4">{r.title}</span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      v{r.version} · {new Date(r.updated_at).toLocaleDateString([], { month: 'short', day: 'numeric' })}
                    </span>
                  </Link>
                  <button onClick={() => void remove(r.id, r.title)} className="text-slate-300 hover:text-red-500" title="Delete" aria-label={`Delete ${r.title}`}>
                    <Trash2 className="h-4 w-4" />
                  </button>
                </div>
              </li>
            ))}
          </ol>
        )}
      </R1Section>
    </div>
  );
}
