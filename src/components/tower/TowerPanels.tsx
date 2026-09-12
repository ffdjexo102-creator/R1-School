'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Loader2, Lock, Swords } from 'lucide-react';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/context/AuthContext';
import { TowerIcon } from '@/components/tower/TowerIcon';
import {
  getFacultyScores,
  getImpossibleArchive,
  getTowerLeaderboard,
  getTowerRecords,
  type FacultyScore,
  type ImpossibleEntry,
  type TowerLeaderboardRow,
  type TowerRecord,
} from '@/lib/supabase/tower';

/**
 * Curriculum panels — register ledgers, not card collections.
 * Flat rows on hairlines, tabular numerals, small-caps metadata.
 * Faculty colour appears only as a thin meter accent where it denotes
 * identity (Faculty War). Data fetching and states are unchanged.
 */

function errText(reason: unknown): string {
  if (reason instanceof Error) return reason.message;
  return 'Failed to load.';
}

function formatDate(iso: string | null): string {
  if (!iso) return '—';
  return new Date(iso).toLocaleString(undefined, {
    month: 'short',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });
}

function formatUntil(iso: string | null): string {
  if (!iso) return '';
  const diff = new Date(iso).getTime() - Date.now();
  if (diff <= 0) return '';
  const h = Math.floor(diff / 3600_000);
  const m = Math.floor((diff % 3600_000) / 60_000);
  return `${h}h ${m}m`;
}

function RankNumeral({ rank }: { rank: number }) {
  return (
    <span
      className="w-7 shrink-0 font-display text-[13px] tabular-nums text-slate-300 dark:text-slate-600"
      aria-hidden="true"
    >
      {String(rank).padStart(2, '0')}
    </span>
  );
}

// ─── Leaderboard ──────────────────────────────────────────────────────────────

export function LeaderboardPanel({ towerId }: { towerId: string }) {
  const { user } = useAuth();
  const [rows, setRows] = useState<TowerLeaderboardRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getTowerLeaderboard(towerId);
        if (!cancelled) setRows(r);
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [towerId]);

  if (loading) return <CenteredLoader />;
  if (error) return <ErrorRow message={error} />;

  return (
    <div>
      {rows.length === 0 && (
        <p className="border-t border-slate-200 py-8 text-center text-[13px] text-slate-500 dark:border-slate-800">
          No climbers yet — be the first.
        </p>
      )}
      <ol>
        {rows.map((r) => {
          const isMe = r.user_id === user?.id;
          return (
            <li
              key={r.user_id}
              className={cn(
                'flex items-center gap-3 border-t border-slate-200 py-3 last:border-b dark:border-slate-800',
                isMe && 'border-l-2 border-l-slate-900 pl-3 dark:border-l-slate-100',
              )}
            >
              <RankNumeral rank={r.tower_rank} />
              <UserAvatar src={r.avatar_url} name={r.display_name} size="sm" className="h-8 w-8 rounded-full" />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                  {r.display_name}
                  {isMe && (
                    <span className="ml-2 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                      You
                    </span>
                  )}
                </p>
                <p className="mt-0.5 truncate text-xs text-slate-500">
                  {r.faculty_name ?? 'No faculty'} · {r.exercises_solved} solved
                </p>
              </div>
              <div className="shrink-0 text-right">
                <p className="text-[14px] font-semibold tabular-nums text-slate-900 dark:text-white">
                  {r.tower_xp.toLocaleString()} XP
                </p>
                <p className="mt-0.5 text-[11px] tabular-nums text-slate-400">
                  S{r.stage ?? 1} · L{r.level ?? 1} · F{r.highest_floor}
                </p>
              </div>
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ─── Records ──────────────────────────────────────────────────────────────────

export function RecordsPanel({ towerId }: { towerId: string }) {
  const [rows, setRows] = useState<TowerRecord[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getTowerRecords();
        if (!cancelled) setRows(r.filter((x) => x.tower_id === towerId));
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [towerId]);

  if (loading) return <CenteredLoader />;
  if (error) return <ErrorRow message={error} />;

  return (
    <div>
      {rows.length === 0 && (
        <p className="border-t border-slate-200 py-8 text-center text-[13px] text-slate-500 dark:border-slate-800">
          No records yet. A record requires an in-order climb of the next floor.
        </p>
      )}
      <ol>
        {rows.map((r, i) => {
          const lockLeft = formatUntil(r.locked_until);
          return (
            <li
              key={r.record_id}
              className="border-t border-slate-200 py-3.5 last:border-b dark:border-slate-800"
            >
              <div className="flex items-baseline gap-3">
                <RankNumeral rank={i + 1} />
                <div className="min-w-0 flex-1">
                  <p className="text-[14px] font-semibold tabular-nums text-slate-900 dark:text-white">
                    Floor {r.floor} · Score {r.score}
                  </p>
                  <p className="mt-0.5 truncate text-xs text-slate-500">
                    {r.holder_name}
                    {r.holder_faculty_name ? ` · ${r.holder_faculty_name}` : ''} ·{' '}
                    {formatDate(r.achieved_at)}
                  </p>
                </div>
                <span className="shrink-0 text-[10px] font-bold uppercase tracking-[0.12em] text-slate-400">
                  {r.difficulty}
                </span>
              </div>
              {r.is_cross_faculty && (
                <p className="mt-1.5 flex items-center gap-1.5 pl-10 text-[11px] text-slate-500">
                  <Swords className="h-3 w-3 shrink-0" aria-hidden="true" />
                  Cross-faculty takeover
                  {r.previous_floor != null && ` — beat ${r.previous_floor} @ ${r.previous_score}`}
                </p>
              )}
              {r.lock_blocks_faculty_name && (
                <p className="mt-1.5 flex items-center gap-1.5 pl-10 text-[11px] text-slate-500">
                  <Lock className="h-3 w-3 shrink-0" aria-hidden="true" />
                  {r.lock_blocks_faculty_name} is locked
                  {lockLeft ? ` for ${lockLeft}` : ''} — learning stays open
                </p>
              )}
            </li>
          );
        })}
      </ol>
    </div>
  );
}

// ─── Faculty War ──────────────────────────────────────────────────────────────

export function FacultyWarPanel() {
  const [rows, setRows] = useState<FacultyScore[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getFacultyScores();
        if (!cancelled) setRows(r);
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <CenteredLoader />;
  if (error) return <ErrorRow message={error} />;

  const max = Math.max(1, ...rows.map((r) => r.faculty_score));

  return (
    <div>
      <ol>
        {rows.map((r) => (
          <li
            key={r.tower_id}
            className="border-t border-slate-200 py-3.5 last:border-b dark:border-slate-800"
          >
            <div className="flex items-center gap-3">
              <RankNumeral rank={r.faculty_rank} />
              <span style={{ color: r.color }} aria-hidden="true" className="shrink-0">
                <TowerIcon name={r.icon} className="h-4 w-4" />
              </span>
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-white">
                  {r.name}
                </p>
                <p className="mt-0.5 truncate text-xs tabular-nums text-slate-500">
                  {r.records_held} records · {r.impossible_solved} impossible ·{' '}
                  {r.cross_faculty_records} takeovers
                </p>
              </div>
              <p className="shrink-0 text-[14px] font-semibold tabular-nums text-slate-900 dark:text-white">
                {r.faculty_score.toLocaleString()}
              </p>
            </div>
            <div className="r1-meter ml-10 mt-2.5" aria-hidden="true">
              <span
                style={{
                  width: `${(r.faculty_score / max) * 100}%`,
                  backgroundColor: r.color,
                }}
              />
            </div>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
        Faculty score = member XP + 2500/record + 5000/impossible solve + 1000/cross-faculty
        takeover.
      </p>
    </div>
  );
}

// ─── Impossible Archive ───────────────────────────────────────────────────────

export function ImpossibleArchivePanel() {
  const [rows, setRows] = useState<ImpossibleEntry[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let cancelled = false;
    (async () => {
      try {
        const r = await getImpossibleArchive();
        if (!cancelled) setRows(r);
      } catch (err) {
        if (!cancelled) setError(errText(err));
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, []);

  if (loading) return <CenteredLoader />;
  if (error) return <ErrorRow message={error} />;

  const solved = rows.filter((r) => r.solved);

  return (
    <div>
      <dl className="grid grid-cols-3 gap-6">
        {[
          { v: String(rows.length), l: 'Challenges' },
          { v: String(solved.length), l: 'Solved' },
          { v: `${rows.length ? Math.round((solved.length / rows.length) * 100) : 0}%`, l: 'Solve rate' },
        ].map((s) => (
          <div key={s.l} className="border-t-2 border-slate-900 pt-2.5 dark:border-slate-100">
            <dt className="text-[10px] font-bold uppercase tracking-[0.14em] text-slate-400">
              {s.l}
            </dt>
            <dd className="mt-1 font-display text-[26px] tabular-nums leading-none text-slate-900 dark:text-white">
              {s.v}
            </dd>
          </div>
        ))}
      </dl>

      {rows.length === 0 && (
        <p className="mt-6 border-t border-slate-200 py-8 text-center text-[13px] text-slate-500 dark:border-slate-800">
          No IMPOSSIBLE challenges yet. Floors 1000+ create them permanently.
        </p>
      )}

      {rows.length > 0 && (
        <ol className="mt-6">
          {rows.map((r, i) => (
            <li
              key={r.id}
              className="flex items-baseline gap-3 border-t border-slate-200 py-3 last:border-b dark:border-slate-800"
            >
              <RankNumeral rank={i + 1} />
              <div className="min-w-0 flex-1">
                <p className="truncate text-[14px] font-semibold text-slate-900 dark:text-white">
                  {r.title}
                </p>
                <p className="mt-0.5 truncate text-xs tabular-nums text-slate-500">
                  {r.tower_name} · Floor {r.floor} · {formatDate(r.created_at)}
                </p>
                {r.solved && (
                  <p className="mt-0.5 truncate text-[11px] text-slate-400">
                    Solved by {r.first_solver_name}
                    {r.solver_faculty_name ? ` · ${r.solver_faculty_name}` : ''}
                  </p>
                )}
              </div>
              <span
                className={cn(
                  'shrink-0 text-[10px] font-bold uppercase tracking-[0.12em]',
                  r.solved
                    ? 'text-emerald-700 dark:text-emerald-400'
                    : 'text-slate-400 dark:text-slate-500',
                )}
              >
                {r.solved ? 'Solved' : 'Open'}
              </span>
            </li>
          ))}
        </ol>
      )}
    </div>
  );
}

// ─── Shared bits ──────────────────────────────────────────────────────────────

function CenteredLoader() {
  return (
    <div className="flex items-center justify-center py-16 text-slate-400">
      <Loader2 className="h-5 w-5 animate-spin" />
    </div>
  );
}

function ErrorRow({ message }: { message: string }) {
  return (
    <div
      className="flex items-center gap-2 border-t border-slate-200 py-6 text-[13px] text-red-700 dark:border-slate-800 dark:text-red-300"
      role="alert"
    >
      <AlertCircle className="h-4 w-4 shrink-0" aria-hidden="true" />
      {message}
    </div>
  );
}
