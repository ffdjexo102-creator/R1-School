'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { CheckCircle2, Loader2, XCircle, MinusCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Empty, R1Loading, R1Error } from '@/components/r1/R1';
import { R1Textarea } from '@/components/r1/R1Forms';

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

/**
 * R1 diagnostic review queue (spec Parts 7, 24). Teachers and admins inspect
 * submitted IMPOSSIBLE (free-text) answers and issue a verdict: correct,
 * incorrect or partial. The verdict, note, reviewer and timestamp are
 * persisted server-side; auto-graded items never appear here.
 */
export default function R1ReviewQueue() {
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
      <div className="flex items-baseline gap-2">
        <h2 className="r1-section-label text-slate-500 dark:text-slate-400">R1 Diagnostic Review</h2>
        <span className="ml-auto text-[11px] tabular-nums text-slate-400">
          {loading ? 'Loading…' : `${items.length} item${items.length === 1 ? '' : 's'}`}
        </span>
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(['pending', 'reviewed_correct', 'reviewed_incorrect', 'reviewed_partial'] as StatusFilter[]).map((s) => (
          <Button
            key={s}
            size="sm"
            variant={status === s ? 'default' : 'outline'}
            onClick={() => setStatus(s)}
            className="text-[11px]"
          >
            {STATUS_LABEL[s]}
          </Button>
        ))}
      </div>

      {error && <R1Error message={error} onRetry={() => { setLoading(true); load(status); }} />}

      {/* The queue always flows with the page scroll — never a fixed-height
          inner scroll box. The page (app layout main) is the single
          vertical scroll owner. */}
      {loading ? (
        <R1Loading label="Loading review queue" rows={2} />
      ) : items.length === 0 ? (
        <R1Empty
          title={status === 'pending' ? 'No answers waiting for review.' : `No ${STATUS_LABEL[status].toLowerCase()} items.`}
          body="IMPOSSIBLE-tier answers appear here the moment a learner submits them."
        />
      ) : (
        <ol className="mt-1">
          {items.map((item, i) => (
            <li key={item.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
              <p className="text-[11px] uppercase tracking-[0.12em] text-slate-400">
                {item.question.domain_slug} · {item.question.skill_code} · Difficulty {item.question.difficulty}/5 · {STATUS_LABEL[item.response.review_status] ?? item.response.review_status}
              </p>
              <p className="mt-1.5 text-[14px] font-semibold leading-snug text-slate-900 dark:text-slate-100">
                {item.question.prompt}
              </p>
              <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                {Math.round(item.response.response_time_ms / 1000)}s · confidence {item.response.confidence}/5
                {item.response.timed_out && ' · timed out'}
              </p>

              <div className="mt-2.5 border-l-2 border-slate-200 pl-3 dark:border-slate-700">
                <p className="text-[10px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                  Learner&apos;s answer
                </p>
                <p className="mt-1 whitespace-pre-wrap text-[13px] leading-relaxed text-slate-700 dark:text-slate-300">
                  {item.response.answer || '(no answer submitted)'}
                </p>
              </div>

              {item.response.review_note && (
                <p className="mt-2 text-xs italic leading-relaxed text-slate-500 dark:text-slate-400">
                  Note: {item.response.review_note}
                </p>
              )}

              {item.response.review_status === 'pending' && (
                <div className="mt-3 space-y-2">
                  <R1Textarea
                    value={notes[item.id] ?? ''}
                    onChange={(e) => setNotes((prev) => ({ ...prev, [item.id]: e.target.value }))}
                    rows={2}
                    maxLength={2000}
                    placeholder="Optional review note (feedback to the learner)…"
                    aria-label={`Review note for answer ${i + 1}`}
                    className="text-xs"
                  />
                  <div className="flex items-center gap-2 flex-wrap r1-list-actions">
                    <Button
                      size="sm"
                      className="gap-1 text-xs min-h-[44px]"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'correct')}
                    >
                      <CheckCircle2 className="h-3.5 w-3.5" aria-hidden="true" /> Correct
                    </Button>
                    <Button
                      size="sm"
                      variant="destructive"
                      className="gap-1 text-xs min-h-[44px]"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'incorrect')}
                    >
                      <XCircle className="h-3.5 w-3.5" aria-hidden="true" /> Incorrect
                    </Button>
                    <Button
                      size="sm"
                      variant="outline"
                      className="gap-1 text-xs min-h-[44px]"
                      disabled={busyId === item.id}
                      onClick={() => verdict(item, 'partial')}
                    >
                      <MinusCircle className="h-3.5 w-3.5" aria-hidden="true" /> Partial
                    </Button>
                    {busyId === item.id && <Loader2 className="h-4 w-4 animate-spin text-slate-400" aria-hidden="true" />}
                  </div>
                </div>
              )}
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}