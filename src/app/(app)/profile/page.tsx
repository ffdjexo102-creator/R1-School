// ─── R1 University: profile ─────────────────────────────────────────────────
// The member record: identity, account details, academic standing, recent
// activity and achievements. Read-only — every editable field lives in
// Settings, so this page never owns a form.
//
// The page owns the auth gate and the single XP/level fetch (the DB record is
// the source of truth, metadata is the fallback) and hands resolved data to
// the two viewports (one record, two compositions):
//   • below md  → features/profile/ProfileMobile (phone-first, Agent 2)
//   • at md+    → this desktop document in the shared editorial register.

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Award, Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import {
  getMyXpActivity,
  getProfileById,
  type XpActivity,
} from '@/lib/supabase/social';
import { UserAvatar } from '@/components/ui/UserAvatar';
import {
  R1Empty,
  R1Error,
  R1Loading,
  R1Masthead,
  R1Meter,
  R1Note,
  R1Section,
} from '@/components/r1/R1';
import { ProfileMobile } from '@/features/profile/ProfileMobile';
import {
  useI18n,
  type TranslateFn,
} from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

/** Locale-aware number formatting, kept module-level so it stays a pure helper. */
function formatNumber(n: number, intl: string): string {
  try {
    return new Intl.NumberFormat(intl).format(n);
  } catch {
    return String(n);
  }
}

/**
 * Relative time ("just now", "12m ago", "3d ago"). Locale-aware because the
 * duration units are words, and which abbreviation applies depends on the
 * interface language — the same ledger language the Dashboard speaks.
 */
function formatRelative(iso: string, t: TranslateFn, intl: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return t('time.justNow');
  if (mins < 60) return t('time.minutesAgo', { n: formatNumber(mins, intl) });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t('time.hoursAgo', { n: formatNumber(hrs, intl) });
  const days = Math.floor(hrs / 24);
  if (days < 7) return t('time.daysAgo', { n: formatNumber(days, intl) });
  return new Date(iso).toLocaleDateString(intl, { month: 'short', day: 'numeric' });
}

/**
 * Hairline ledger row — small-caps label left, value right, one rule per row.
 * `large` switches the value to the serif figure treatment the Standing
 * ledger uses; `title` gives truncatable values (handles, addresses) a native
 * tooltip instead of silent clipping.
 */
function LedgerRow({
  label,
  title,
  large,
  children,
}: {
  label: string;
  title?: string;
  large?: boolean;
  children: React.ReactNode;
}) {
  return (
    <div className="flex items-baseline justify-between gap-6 border-b border-slate-200 py-3 dark:border-slate-800">
      <dt className="shrink-0 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">
        {label}
      </dt>
      <dd
        title={title}
        className={cn(
          'min-w-0 truncate text-end',
          large
            ? 'font-display text-[19px] tabular-nums text-slate-900 dark:text-white'
            : 'text-[13px] font-medium text-slate-700 dark:text-slate-300',
        )}
      >
        {children}
      </dd>
    </div>
  );
}

export default function ProfilePage() {
  const { user } = useAuth();
  const { t, intl, formatNumber: fmt } = useI18n();
  const [dbXp, setDbXp] = useState<number | null>(null);
  const [dbLevel, setDbLevel] = useState<number | null>(null);
  const [activity, setActivity] = useState<XpActivity[]>([]);
  const [activityLoading, setActivityLoading] = useState(true);
  const [activityError, setActivityError] = useState(false);
  const [retrySeq, setRetrySeq] = useState(0);

  // DB profile is the XP/level source of truth (project grades update it live);
  // the XP transaction feed powers the Recent activity ledger. Both are
  // owner-scoped reads that fail soft: XP falls back to account metadata and
  // activity surfaces its own retryable error state.
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    setActivityLoading(true);
    setActivityError(false);
    Promise.allSettled([getProfileById(user.id), getMyXpActivity(user.id, 5)])
      .then(([profRes, actRes]) => {
        if (cancelled) return;
        if (profRes.status === 'fulfilled' && profRes.value) {
          setDbXp(profRes.value.xp_total);
          setDbLevel(profRes.value.current_level);
        }
        if (actRes.status === 'fulfilled') {
          setActivity(actRes.value);
        } else {
          setActivityError(true);
        }
        setActivityLoading(false);
      });
    return () => {
      cancelled = true;
    };
  }, [user, retrySeq]);

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">{t('profile.signInPrompt')}</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>{t('dashboard.signIn')}</Button>
        </Link>
      </div>
    );
  }

  const xp = dbXp ?? user.xp ?? 0;
  const level = dbLevel ?? user.level ?? 1;
  const role = user.role || 'student';

  // Level thresholds follow the app-wide XP curve: level N starts at
  // 100·(N−1)² and ends at 100·N², so progress accumulates quadratically.
  // Same maths as the Dashboard standing panel, one source language.
  const levelStart = 100 * (level - 1) * (level - 1);
  const levelEnd = 100 * level * level;
  const xpInto = Math.max(0, xp - levelStart);
  const xpNeeded = Math.max(0, levelEnd - xp);
  const levelPct = Math.min(100, Math.round((xpInto / Math.max(1, levelEnd - levelStart)) * 100));

  const recentActivity = [...activity]
    .sort((a, b) => new Date(b.created_at).getTime() - new Date(a.created_at).getTime())
    .slice(0, 5);

  return (
    <>
      {/* ── Phone (Agent 2) ────────────────────────────────────────────────
          The mobile member record, rendered only below `md`. It shares this
          page's data (including the XP ledger) and never issues a second
          fetch. The desktop composition below is untouched by it. */}
      <div className="md:hidden">
        <ProfileMobile
          user={user}
          xp={xp}
          level={level}
          activity={activityLoading ? null : recentActivity}
          activityError={activityError}
          onRetryActivity={() => setRetrySeq((n) => n + 1)}
        />
      </div>

      {/* ── Desktop / tablet — the document composition (≥768px). ── */}
      <div className="hidden md:block">
        <div className="mx-auto max-w-6xl space-y-10 pb-10">
          {/* ── Register: kicker → page title → lede (bio) → double rule ── */}
          <R1Masthead
            kicker={t('profile.kicker')}
            title={t('nav.profile')}
            lede={user.bio || t('profile.noBio')}
            meta={t('profile.joined', {
              username: user.username,
              date: user.joinedAt,
              level: fmt(level),
              xp: fmt(xp),
            })}
            action={
              // Integration F — the sidebar has no Progress row (seven-entry
              // spec), so the Profile is its desktop entry point. Editing stays
              // in Settings (the Account section owns the profile form); this
              // page stays read-only.
              <span className="inline-flex w-full flex-col gap-2 sm:w-auto sm:flex-row">
                <Link href="/gamification" className="w-full sm:w-auto">
                  <Button variant="outline" size="sm" className="w-full justify-center gap-1.5 text-xs font-medium sm:w-auto min-h-[44px]">
                    <Award className="h-3.5 w-3.5" /> {t('nav.progress')}
                  </Button>
                </Link>
                <Link href="/settings#account" className="w-full sm:w-auto">
                  <Button variant="outline" size="sm" className="gap-1.5 text-xs font-medium w-full sm:w-auto justify-center min-h-[44px]">
                    <Edit2 className="h-3.5 w-3.5" /> {t('profile.editProfile')}
                  </Button>
                </Link>
              </span>
            }
          />

          {/* ── Identity + academic standing share the first register band ── */}
          <div className="grid gap-10 lg:grid-cols-[minmax(0,3fr)_minmax(0,2fr)] lg:gap-12">
            {/* Identity — the member plate and its spec sheet. */}
            <R1Section label={t('profile.identity')} hint={t('profile.accountType', { role })}>
              <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                <div className="flex items-center gap-5">
                  <UserAvatar
                    src={user.avatarUrl}
                    name={user.displayName}
                    size="xl"
                    className="shrink-0 ring-1 ring-slate-200 dark:ring-slate-700"
                  />
                  <h3 className="r1-display min-w-0 break-words text-[22px] leading-tight text-slate-900 dark:text-white">
                    {user.displayName}
                  </h3>
                </div>

                <dl className="mt-6 border-t border-slate-200 dark:border-slate-800">
                  <LedgerRow label={t('settings.username')} title={user.username}>
                    @{user.username}
                  </LedgerRow>
                  {user.email && (
                    <LedgerRow label={t('settings.emailReadOnly')} title={user.email}>
                      {user.email}
                    </LedgerRow>
                  )}
                  <LedgerRow label={t('profile.joinedLabel')}>{user.joinedAt}</LedgerRow>
                  {user.phone && (
                    <LedgerRow label={t('profile.phone')} title={user.phone}>
                      {user.phone}
                    </LedgerRow>
                  )}
                  {user.role === 'admin' && (
                    <LedgerRow label={t('r1studio.settings.role')}>
                      <Link href="/admin/users" className="text-[13px] font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                        {t('profile.roleManagement')}
                      </Link>
                    </LedgerRow>
                  )}
                </dl>
              </div>
            </R1Section>

            {/* Standing — engagement figure ledger, subordinate to identity. */}
            <R1Section label={t('dashboard.standing')} hint={t('progress.rankedByXp')}>
              <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
                {/* The one progress idiom in R1: a thin meter — the emerald
                    reserved for earned progress — reading the same thresholds
                    as Dashboard, Progress and the phone record. */}
                <R1Meter
                  value={levelPct}
                  label={t('progress.levelProgress', { level: fmt(level) })}
                  detail={`${fmt(levelPct)}%`}
                  accentColor="#059669"
                />
                <p className="mt-1.5 text-[11px] tabular-nums text-slate-400 dark:text-slate-500">
                  {t('progress.xpToNext', {
                    needed: fmt(xpNeeded),
                    level: fmt(level + 1),
                    into: fmt(xpInto),
                  })}
                </p>
                <dl className="mt-5 border-t border-slate-200 dark:border-slate-800">
                  <LedgerRow large label={t('profile.totalXp')}>{fmt(xp)}</LedgerRow>
                  <LedgerRow large label={t('profile.lessons')}>{fmt(user.completedLessons ?? 0)}</LedgerRow>
                  <LedgerRow large label={t('profile.avgScore')}>{fmt(user.avgScore ?? 0)}%</LedgerRow>
                  <LedgerRow large label={t('profile.dayStreak')}>{fmt(user.streak ?? 0)}</LedgerRow>
                </dl>
                <R1Note className="mt-4">{t('dashboard.xpNote')}</R1Note>
              </div>
            </R1Section>
          </div>

          {/* ── Recent activity — real XP transactions, five newest first ── */}
          <R1Section label={t('dashboard.recentActivity')} hint={t('dashboard.latestFive')}>
            {activityLoading ? (
              <R1Loading rows={3} />
            ) : activityError ? (
              <R1Error
                message={t('error.generic')}
                onRetry={() => setRetrySeq((n) => n + 1)}
              />
            ) : recentActivity.length === 0 ? (
              <R1Empty title={t('dashboard.noRecentActivity')} body={t('dashboard.noRecentActivityBody')} />
            ) : (
              <ol>
                {recentActivity.map((a) => {
                  const label = a.description || a.source_type.replace(/_/g, ' ');
                  return (
                    <li key={a.id} className="flex items-baseline gap-4 border-b border-slate-200 py-3.5 last:border-b-0 dark:border-slate-800 sm:gap-6">
                      <time
                        dateTime={a.created_at}
                        className="w-20 shrink-0 text-xs tabular-nums text-slate-400"
                      >
                        {formatRelative(a.created_at, t, intl)}
                      </time>
                      <span className="min-w-0 flex-1 truncate text-[13.5px] font-medium text-slate-800 dark:text-slate-200" title={label}>
                        {label}
                      </span>
                      <span
                        className={cn(
                          'shrink-0 text-xs font-semibold tabular-nums',
                          a.amount > 0
                            ? 'text-emerald-700 dark:text-emerald-400'
                            : 'text-slate-400',
                        )}
                      >
                        {a.amount > 0 ? '+' : ''}
                        {t('dashboard.xp', { xp: fmt(a.amount) })}
                      </span>
                    </li>
                  );
                })}
              </ol>
            )}
          </R1Section>

          {/* ── Achievements ── */}
          <R1Section label={t('profile.achievements')} hint={t('profile.achievementsHint')}>
            <R1Empty title={t('profile.noAchievements')} body={t('profile.noAchievementsBody')} />
          </R1Section>
        </div>
      </div>
    </>
  );
}
