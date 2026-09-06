'use client';

import React, { useEffect, useState } from 'react';
import { AlertCircle, Crown, Loader2, Lock, Medal, Swords } from 'lucide-react';
import { Card, CardContent } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useAuth } from '@/context/AuthContext';
import { TowerIcon } from '@/components/tower/TowerIcon';
import {
  getFacultyLeaderboard,
  getFacultyScores,
  getImpossibleArchive,
  getTowerLeaderboard,
  getTowerRecords,
  type FacultyScore,
  type ImpossibleEntry,
  type TowerLeaderboardRow,
  type TowerRecord,
} from '@/lib/supabase/tower';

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

function RankMedal({ rank }: { rank: number }) {
  if (rank === 1) return <Medal className="h-4 w-4 text-amber-400" />;
  if (rank === 2) return <Medal className="h-4 w-4 text-slate-300" />;
  if (rank === 3) return <Medal className="h-4 w-4 text-orange-300" />;
  return <span className="text-xs font-semibold text-slate-400 w-4 text-center">{rank}</span>;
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
  if (error) return <ErrorCard message={error} />;

  return (
    <Card>
      <CardContent className="p-4 space-y-1">
        {rows.length === 0 && (
          <p className="text-center text-sm text-slate-400 py-8">No climbers yet — be the first.</p>
        )}
        {rows.map((r) => (
          <div
            key={r.user_id}
            className={cn(
              'flex items-center gap-3 rounded-lg px-3 py-2.5',
              r.user_id === user?.id && 'bg-primary/5 ring-1 ring-primary/20',
            )}
          >
            <RankMedal rank={r.tower_rank} />
            <UserAvatar src={r.avatar_url} name={r.display_name} size="sm" className="h-8 w-8 rounded-full" />
            <div className="flex-1 min-w-0">
              <p className="text-sm font-semibold text-slate-800 dark:text-slate-200 truncate">
                {r.display_name}
                {r.user_id === user?.id && (
                  <span className="ml-1.5 text-[10px] font-bold text-primary">YOU</span>
                )}
              </p>
              <p className="text-[11px] text-slate-400 truncate">
                {r.faculty_name ?? 'No faculty'} · {r.exercises_solved} solved
              </p>
            </div>
            <div className="text-right shrink-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white">{r.tower_xp} XP</p>
              <p className="text-[11px] text-slate-400">
                Stage {r.stage ?? 1} · L{r.level ?? 1} · F{r.highest_floor}
              </p>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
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
  if (error) return <ErrorCard message={error} />;

  return (
    <div className="space-y-2">
      {rows.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-slate-400">
            No records yet. A record requires an in-order climb of the next floor.
          </CardContent>
        </Card>
      )}
      {rows.map((r) => {
        const lockLeft = formatUntil(r.locked_until);
        return (
          <Card key={r.record_id}>
            <CardContent className="p-4 space-y-2">
              <div className="flex items-center gap-3">
                <span className="flex h-10 w-10 items-center justify-center rounded-md bg-amber-500/10 text-amber-500">
                  <Crown className="h-5 w-5" />
                </span>
                <div className="flex-1 min-w-0">
                  <p className="text-sm font-bold text-slate-900 dark:text-white">
                    Floor {r.floor} · Score {r.score}
                  </p>
                  <p className="text-[11px] text-slate-400">
                    {r.holder_name}
                    {r.holder_faculty_name ? ` · ${r.holder_faculty_name}` : ''} · {formatDate(r.achieved_at)}
                  </p>
                </div>
                <Badge variant="secondary" className="text-[10px]">
                  {r.difficulty}
                </Badge>
              </div>
              {r.is_cross_faculty && (
                <p className="text-[11px] text-rose-500 flex items-center gap-1">
                  <Swords className="h-3 w-3" /> Cross-faculty takeover
                  {r.previous_floor != null &&
                    ` — beat ${r.previous_floor} @ ${r.previous_score}`}
                </p>
              )}
              {r.lock_blocks_faculty_name && (
                <p className="text-[11px] text-amber-500 flex items-center gap-1">
                  <Lock className="h-3 w-3" />
                  {r.lock_blocks_faculty_name} is locked
                  {lockLeft ? ` for ${lockLeft}` : ''} — learning stays open
                </p>
              )}
            </CardContent>
          </Card>
        );
      })}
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
  if (error) return <ErrorCard message={error} />;

  const max = Math.max(1, ...rows.map((r) => r.faculty_score));

  return (
    <div className="space-y-2">
      {rows.map((r) => (
        <Card key={r.tower_id}>
          <CardContent className="p-4 space-y-2">
            <div className="flex items-center gap-3">
              <RankMedal rank={r.faculty_rank} />
              <span
                className="relative inline-flex h-10 w-10 shrink-0 items-center justify-center bg-white dark:bg-slate-900"
                style={{ border: `1px solid ${r.color}55` }}
                aria-hidden="true"
              >
                <span className="absolute inset-[3px]" style={{ border: `1px solid ${r.color}30` }} />
                <span style={{ color: r.color }}>
                  <TowerIcon name={r.icon} className="h-4 w-4" />
                </span>
              </span>
              <div className="flex-1 min-w-0">
                <p className="text-sm font-bold text-slate-900 dark:text-white flex items-center gap-2">
                  {r.name}
                </p>
                <p className="text-[11px] text-slate-400">
                  {r.records_held} records · {r.impossible_solved} impossible · {r.cross_faculty_records} takeovers
                </p>
              </div>
              <p className="text-sm font-bold text-slate-900 dark:text-white">
                {r.faculty_score.toLocaleString()}
              </p>
            </div>
            <div className="h-1.5 rounded-full bg-slate-100 dark:bg-slate-800 overflow-hidden">
              <div
                className="h-full rounded-full transition-all"
                style={{ width: `${(r.faculty_score / max) * 100}%`, backgroundColor: r.color }}
              />
            </div>
          </CardContent>
        </Card>
      ))}
      <p className="text-xs text-slate-400 px-1">
        Faculty score = member XP + 2500/record + 5000/impossible solve + 1000/cross-faculty takeover.
      </p>
    </div>
  );
}

// ─── Impossible Archive ───────────────────────────────────────────────────────

export function ImpossibleArchivePanel() {
  const { user } = useAuth();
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
  if (error) return <ErrorCard message={error} />;

  const solved = rows.filter((r) => r.solved);

  return (
    <div className="space-y-3">
      <div className="grid grid-cols-3 gap-2 text-center">
        <div className="rounded-md bg-rose-500/5 border border-rose-500/20 p-3">
          <p className="text-xl font-black text-rose-500">{rows.length}</p>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Challenges</p>
        </div>
        <div className="rounded-md bg-emerald-500/5 border border-emerald-500/20 p-3">
          <p className="text-xl font-black text-emerald-500">{solved.length}</p>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Solved</p>
        </div>
        <div className="rounded-md bg-slate-500/5 border border-slate-500/20 p-3">
          <p className="text-xl font-black text-slate-500">
            {rows.length ? Math.round((solved.length / rows.length) * 100) : 0}%
          </p>
          <p className="text-[10px] uppercase tracking-wider text-slate-400">Solve rate</p>
        </div>
      </div>

      {rows.length === 0 && (
        <Card>
          <CardContent className="py-8 text-center text-sm text-slate-400">
            No IMPOSSIBLE challenges yet. Floors 1000+ create them permanently.
          </CardContent>
        </Card>
      )}

      {rows.map((r, i) => (
        <Card key={r.id} className={cn(r.solved && 'border-emerald-200 dark:border-emerald-900')}>
          <CardContent className="p-4 flex items-center gap-3">
            <span className="flex h-10 w-10 shrink-0 items-center justify-center rounded-md bg-rose-500/10 text-rose-500 font-black text-sm">
              {i + 1}
            </span>
            <div className="flex-1 min-w-0">
              <p className="text-sm font-bold text-slate-900 dark:text-white truncate">{r.title}</p>
              <p className="text-[11px] text-slate-400">
                {r.tower_name} · Floor {r.floor} · {formatDate(r.created_at)}
              </p>
            </div>
            {r.solved ? (
              <div className="text-right shrink-0">
                <Badge className="bg-emerald-500/10 text-emerald-600 dark:text-emerald-400 border-emerald-500/30 text-[10px]">
                  SOLVED
                </Badge>
                <p className="text-[10px] text-slate-400 mt-1">
                  {r.first_solver_name}
                  {r.solver_faculty_name ? ` (${r.solver_faculty_name})` : ''}
                </p>
              </div>
            ) : (
              <Badge variant="secondary" className="text-[10px] shrink-0">
                UNSOLVED
              </Badge>
            )}
          </CardContent>
        </Card>
      ))}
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

function ErrorCard({ message }: { message: string }) {
  return (
    <Card>
      <CardContent className="py-6 flex items-center justify-center gap-2 text-rose-500 text-sm">
        <AlertCircle className="h-4 w-4" />
        {message}
      </CardContent>
    </Card>
  );
}