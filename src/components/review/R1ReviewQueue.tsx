'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, ClipboardCheck, Loader2, RotateCw, XCircle, MinusCircle, Clock } from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';

export interface R1ReviewItem {
  id: string;
  response: {
    answer: string | null;
    response_time_ms: number;
    attempts_count: number;
    confidence: number;
    timed_out: boolean;
    review_status: string;
    review_note: string | null;
    reviewed_at: string | null;
  };
  question: {
    id: string;
    prompt: string;
    skill_code: string;
    difficulty: number;
    question_type: string;
    grading_mode: string;
    scoring_metadata: { time_limit_seconds?: number; [key: string]: unknown } | null;
    domain_slug: string;
  };
  attempt: { id: string; user_id: string };
}

type StatusFilter = 'pending' | 'reviewed_correct' | 'reviewed_incorrect' | 'reviewed_partial';

const STATUS_LABEL: Record<string, string> = {
  pending: 'Pending review',
  reviewed_correct: 'Correct',
  reviewed_incorrect: 'Incorrect',
  reviewed_partial: 'Partial',
};

const STATUS_VARIANT: Record<string, 'warning' | 'success' | 'destructive' | 'secondary'> = {
  pending: 'warning',
  reviewed_correct: 'success',
  reviewed_incorrect: 'destructive',
  reviewed_partial: 'secondary',
};

/**
 * R1 diagnostic review queue (spec Parts 7, 24). Teachers and admins inspect
 * submitted IMPOSSIBLE (free-text) answers and issue a verdict: correct,
 * incorrect or partial. The verdict, note, reviewer and timestamp are
 * persisted server-side; auto-graded items never appear here.
 */
export default function R1ReviewQueue({ compact = false }: { compact?: boolean }) {
  const [items, setItems] = useState<R1ReviewItem[]>([]);
  const [status, setStatus] = useState<StatusFilter>('pending');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [notes, setNotes] = useState<Record<string, string>>({});

  const load = useCallback(async (s: StatusFilter) => {
    setError('');
    try {
      const res = await fetch(`/api/r1/review?status=${s}`);
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      const data = await res.json();
      setItems(data.items ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load the review queue.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load(status);
  }, [load, status]);

  const verdict = async (item: R1ReviewItem, verdict: 'correct' | 'incorrect' | 'partial') => {
    setBusyId(item.id);
    setError('');
    try {
      const res = await fetch('/api/r1/review', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ response_id: item.id, verdict, note: notes[item.id] ?? '' }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        throw new Error(body.error || `HTTP ${res.status}`);
      }
      setNotes((prev) => {
        const next = { ...prev };
        delete next[item.id];
        return next;
      });
      await load(status);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to save the verdict.');
    } finally {
      setBusyId(null);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center gap-2">
        <ClipboardCheck className="h-4 w-4 text-primary" />
        <h2 className="font-bold text-sm text-slate-900 dark:text-slate-100">R1 Diagnostic Review</h2>
        <span className="text-xs text-slate-400 ml-auto">
          {loading ? 'Loading…' : `${items.length} item${items.length === 1 ? '' : 's'}`}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['pending', 'reviewed_correct', 'reviewed_incorrect', 'reviewed_partial'] as StatusFilter[]).map((s) => (
          <button
            key={s}
            type="button"
            onClick={() => setStatus(s)}
            className={cn(
              'text-[11px] font-semibold rounded-full px-3 py-1.5 border transition-all',
              status === s
                ? 'bg-primary text-white border-primary'
                : 'bg-white dark:bg-slate-900 border-slate-200 dark:border-slate-700 text-slate-500 dark:text-slate-400'
            )}
          >
            {STATUS_LABEL[s]}
          </button>
        ))}
      </div>

      {error && (
        <div className="flex items-center gap-2 rounded-xl border border-red-200 dark:border-red-500/20 bg-red-50 dark:bg-red-500/10 px-4 py-3 text-xs font-medium text-red-700 dark:text-red-400">
          <AlertCircle className="h-4 w-4 shrink-0" /> {error}
          <button onClick={() => { setLoading(true); load(status); }} className="ml-auto inline-flex items-center gap-1 font-semibold hover:underline">
            <RotateCw className="h-3 w-3" /> Retry
          </button>
        </div>
      )}

      {loading ? (
        <div className="flex items-center justify-center gap-2 py-10 text-sm text-slate-500">
          <Loader2 className="h-5 w-5 animate-spin" /> Loading review queue…
        </div>
      ) : items.length === 0 ? (
        <div className="rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 py-10 text-center">
          <CheckCircle2 className="h-8 w-8 text-emerald-500 mx-auto mb-2" />
          <p className="text-sm font-semibold text-slate-700 dark:text-slate-300">
            {status === 'pending' ? 'No answers waiting for review' : `No ${STATUS_LABEL[status].toLowerCase()} items`}
          </p>
          <p className="text-xs text-slate-400 mt-1">
            IMPOSSIBLE-tier answers appear here the moment a learner submits them.
          </p>
        </div>
      ) : (
        <div className={cn('space-y-3', compact && 'max-h-[480px] overflow-y-auto pr-1')}>
          {items.map((item) => (
            <Card key={item.id} className="p-4 dark:bg-slate-900 dark:border-slate-800">
              <div className="flex items-center justify-between gap-2 mb-2">
                <div className="flex items-center gap-2 flex-wrap">
                  <Badge variant="ai" className="text-[9px] capitalize">{item.question.domain_slug}</Badge>
                  <Badge variant="secondary" className="text-[9px]">{item.question.skill_code}</Badge>
                  <Badge variant="secondary" className="text-[9px]">Difficulty {item.question.difficulty}/5</Badge>
                  <Badge variant={STATUS_VARIANT[item.response.review_status] ?? 'secondary'} className="text-[9px]">
                    {STATUS_LABEL[item.response.review_status] ?? item.response.review_status}
                  </Badge>
                </div>
                <span className="flex items-center gap-1 text-[10px] text-slate-400 shrink-0">
                  <Clock className="h-3 w-3" />
                  {Math.round(item.response.response_time_ms / 1000)}s • conf {item.response.confidence}/5
                  {item.response.timed_out && <span className="text-amber-600 font-semibold">timed out</span>}
                </span>
              </div>

              <p className="text-sm font-medium text-slate-900 dark:text-slate-100 leading-snug">
                {item.question.prompt}
              </p>

              <div className="mt-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-100 dark:border-slate-800 p-3">
                <p className="text-[10px] font-semibold uppercase tracking-wider text-slate-400 mb-1">
                  Learner&apos;s answer
                </p>
                <p className="text-sm text-slate-700 dark:text-slate-300 whitespace-pre-wrap leading-relaxed">
                  {item.response.answer || '(no answer submitted)'}
                </p>
              </div>

              {item.response.review_note && (
                <p className="mt-2 text-xs text-slate-500 dark:text-slate-400 italic">
                  Note: {item.response.review_note}
                </p>
              )}

              {item.response.review_status === 'pending' && (
                <div className="mt-3 space-y-2">
                  <textarea
                    value={notes[item.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    rows={2}
                    maxLength={2000}
                    placeholder="Optional review note (feedback to the learner)…"
                    className="w-full rounded-xl border-2 border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 p-3 text-xs resize-y focus:outline-none focus:border-primary/60"
                  />
                  <div className="flex items-center gap-2 flex-wrap">
                    <Button
                      size="sm"
                      className="text-xs"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'correct')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5 mr-1" /> Correct
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="text-xs"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'incorrect')}
                    >
                      <XCircle className="h-3.5 w-3.5 mr-1" /> Incorrect
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      className="text-xs"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'partial')}
                    >
                      <MinusCircle className="h-3.5 w-3.5 mr-1" /> Partial
                    </Button>
                    {busyId === item.id && <Loader2 className="h-4 w-4 animate-spin text-slate-400" />}
                  </div>
                </div>
              )}
            </Card>
          ))}
        </div>
      )}
    </div>
  );
}