// ─── R1 University: mobile Profile (Agent 2) ────────────────────────────────
// The phone's member record. A single column, phone-first composition:
// identity → standing (with the level meter) → recent activity →
// achievements → account actions. It is deliberately NOT a compressed
// desktop dashboard: no nested cards, no sidebar-shaped navigation, no
// controls below the thumb line.
//
// Ownership: this component renders ONLY below `md` (the page gates it with
// `md:hidden`); the desktop record in `(app)/profile/page.tsx` belongs to the
// desktop composition and is not restyled here. Every value — including the
// XP ledger — arrives as a prop from the page, so the phone never issues a
// second fetch for data the page already holds.
//
// Design language: R1 editorial — kicker + register rule, serif display,
// hairline dividers, one ivory surface for identity, emerald reserved for
// progress (level meter, earned XP).

'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import {
  Award,
  ChevronRight,
  Edit2,
  LogOut,
  Mail,
  Settings as SettingsIcon,
  ShieldCheck,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { ConfirmDialog } from '@/components/ui/ConfirmDialog';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { R1Empty, R1Error, R1Loading, R1Meter, R1Section } from '@/components/r1/R1';
import { useAuth, type UserProfile } from '@/context/AuthContext';
import type { XpActivity } from '@/lib/supabase/social';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';
import { labelTapTarget, WRAP_ANYWHERE } from '@/lib/touch-targets';

/** Emerald accent token for progress meters. */
const EMERALD = 'var(--color-success)';
/** The phone ledger stays short: three events, not five. */
const MOBILE_ACTIVITY_COUNT = 3;

const CHIP =
  'inline-flex items-center rounded-full border px-2.5 py-[3px] text-[11px] font-semibold';
const ROW =
  'flex min-h-[52px] w-full items-center gap-3 border-t border-[var(--color-border)] py-3.5 text-start';

export interface ProfileMobileProps {
  /** The signed-in member (the page owns the auth gate). */
  user: UserProfile;
  /** XP/level resolved from the DB record with the metadata fallback applied. */
  xp: number;
  level: number;
  /** The page-owned XP ledger: newest first, `null` while it is loading. */
  activity: XpActivity[] | null;
  /** The ledger read failed — offer the page's retry instead of silence. */
  activityError?: boolean;
  onRetryActivity?: () => void;
}

export function ProfileMobile({
  user,
  xp,
  level,
  activity,
  activityError = false,
  onRetryActivity,
}: ProfileMobileProps) {
  const { t, intl, formatNumber, formatDate } = useI18n();
  const { signOut } = useAuth();
  const router = useRouter();
  const [confirmSignOut, setConfirmSignOut] = useState(false);

  const role = user.role || 'student';
  const roleKey =
    role === 'teacher'
      ? 'profile.roleTeacher'
      : role === 'admin'
        ? 'profile.roleAdmin'
        : 'profile.roleStudent';

  // `joinedAt` arrives as a fixed en-US month/year label. Re-render it in the
  // interface language when it parses; otherwise keep the stored label.
  const joinedLabel = (() => {
    const parsed = new Date(user.joinedAt);
    if (Number.isNaN(parsed.getTime())) return user.joinedAt;
    try {
      return new Intl.DateTimeFormat(intl, { month: 'long', year: 'numeric' }).format(parsed);
    } catch {
      return user.joinedAt;
    }
  })();

  // Level thresholds mirror Dashboard/Progress (100 · level²) so the meter
  // tells the same story as every other surface.
  const levelStart = 100 * (level - 1) * (level - 1);
  const levelEnd = 100 * level * level;
  const intoXp = Math.max(0, xp - levelStart);
  const toNextXp = Math.max(0, levelEnd - xp);
  const levelPct =
    levelEnd > levelStart ? Math.min(100, Math.round((intoXp / (levelEnd - levelStart)) * 100)) : 0;

  // Same exit path as the desktop header and Settings → Account.
  const handleSignOut = async () => {
    setConfirmSignOut(false);
    await signOut();
    router.push('/auth/login');
  };

  const stats = [
    { v: formatNumber(xp), l: t('profile.totalXp') },
    { v: formatNumber(user.completedLessons ?? 0), l: t('profile.lessons') },
    { v: `${formatNumber(user.avgScore ?? 0)}%`, l: t('profile.avgScore') },
    { v: formatNumber(user.streak ?? 0), l: t('profile.dayStreak') },
  ];

  const recent = activity ? activity.slice(0, MOBILE_ACTIVITY_COUNT) : null;

  return (
    <div className="space-y-7">
      {/* Document header — the R1 register: kicker, then the double rule. */}
      <header>
        <p className="r1-kicker text-[var(--color-text-secondary)]">{t('profile.kicker')}</p>
        <div className="mt-3 space-y-[3px]" aria-hidden="true">
          <div className="r1-rule" />
          <div className="r1-rule-sub" />
        </div>
      </header>

      {/* Identity — elevated surface card: avatar, name, handle, standing
          chips, biography, and the two primary profile actions. */}
      <section
        aria-label={t('profile.identity')}
        className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]"
      >
        <div className="flex items-start gap-4">
          <span className="shrink-0 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-1">
            <UserAvatar
              src={user.avatarUrl}
              name={user.displayName}
              size="xl"
              className="h-[72px] w-[72px] rounded-xl"
              fallbackClassName="bg-[var(--color-accent)] text-[var(--color-on-accent)]"
            />
          </span>
          <div className="min-w-0 flex-1 pt-0.5">
            <h1
              className={cn(
                'r1-display text-[22px] leading-[1.2] text-[var(--color-text-primary)]',
                WRAP_ANYWHERE,
              )}
            >
              {user.displayName}
            </h1>
            {user.username ? (
              <p className="mt-1 truncate text-[13px] text-[var(--color-text-secondary)]">
                <bdi dir="ltr">@{user.username}</bdi>
              </p>
            ) : null}
            <ul className="mt-2.5 flex flex-wrap gap-1.5">
              <li>
                <span
                  className={cn(
                    CHIP,
                    'capitalize border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]',
                  )}
                >
                  {t('profile.accountType', { role: t(roleKey) })}
                </span>
              </li>
              <li>
                <span
                  className={cn(
                    CHIP,
                    'border-[var(--color-border)] bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]',
                  )}
                >
                  {t('lessons.levelOf', { level: formatNumber(level) })}
                </span>
              </li>
              <li>
                <span
                  className={cn(
                    CHIP,
                    'border-[var(--color-border)] bg-[var(--color-background-surface)] text-[var(--color-text-secondary)]',
                  )}
                >
                  {t('profile.joinedDate', { date: joinedLabel })}
                </span>
              </li>
            </ul>
          </div>
        </div>

        <p
          className={cn(
            'mt-4 border-t border-[var(--color-border)] pt-4 text-[13.5px] leading-relaxed',
            WRAP_ANYWHERE,
            user.bio
              ? 'whitespace-pre-line text-[var(--color-text-primary)]'
              : 'text-[var(--color-text-secondary)]',
          )}
        >
          {user.bio || t('profile.noBio')}
        </p>

        <div className="mt-4 flex flex-wrap gap-2">
          <Link href="/settings#account" className={labelTapTarget('min-w-[136px] flex-1')}>
            <Button className="h-11 w-full gap-1.5 px-3 text-[13px] font-semibold">
              <Edit2 className="h-4 w-4" aria-hidden="true" />
              {t('profile.editProfile')}
            </Button>
          </Link>
          <Link href="/gamification" className={labelTapTarget('min-w-[136px] flex-1')}>
            <Button variant="outline" className="h-11 w-full gap-1.5 px-3 text-[13px] font-semibold">
              <Award className="h-4 w-4" aria-hidden="true" />
              {t('nav.progress')}
            </Button>
          </Link>
        </div>
      </section>

      {/* Standing — the four numbers every surface reports, plus the level
          meter (the one progress idiom in R1). */}
      <R1Section
        label={t('dashboard.standing')}
        hint={t('progress.levelReached', { level: formatNumber(level) })}
      >
        <dl className="grid grid-cols-2 border-t border-[var(--color-border)]">
          {stats.map((s, i) => (
            <div
              key={s.l}
              className={cn(
                'py-4',
                i % 2 === 1 && 'border-s border-[var(--color-border)] ps-5',
                i >= 2 && 'border-t border-[var(--color-border)]',
              )}
            >
              <dt className="text-[10px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
                {s.l}
              </dt>
              <dd className="mt-1.5 r1-display text-[26px] leading-none tabular-nums text-[var(--color-text-primary)]">
                {s.v}
              </dd>
            </div>
          ))}
        </dl>
        <div className="mt-4">
          <R1Meter
            value={levelPct}
            label={t('progress.levelProgress', { level: formatNumber(level) })}
            detail={`${formatNumber(levelPct)}%`}
            accentColor={EMERALD}
          />
          <p className="mt-1.5 text-[11px] tabular-nums text-[var(--color-text-secondary)]">
            {t('progress.xpToNext', {
              needed: formatNumber(toNextXp),
              level: formatNumber(level + 1),
              into: formatNumber(intoXp),
            })}
          </p>
        </div>
      </R1Section>

      {/* Recent activity — the newest events from the page's XP ledger. */}
      <R1Section label={t('dashboard.recentActivity')}>
        {recent === null ? (
          <R1Loading rows={2} />
        ) : activityError ? (
          <R1Error message={t('error.generic')} onRetry={onRetryActivity} />
        ) : recent.length === 0 ? (
          <R1Empty
            title={t('dashboard.noRecentActivity')}
            body={t('dashboard.noRecentActivityBody')}
          />
        ) : (
          <ol
            className="border-t border-[var(--color-border)]"
            aria-label={t('dashboard.recentActivity')}
          >
            {recent.map((a) => (
              <li key={a.id} className="border-b border-[var(--color-border)] py-3">
                <div className="flex items-baseline justify-between gap-3">
                  <p className="min-w-0 flex-1 truncate text-[13px] font-medium text-[var(--color-text-primary)]">
                    {a.description || a.source_type.replace(/_/g, ' ')}
                  </p>
                  <span
                    className={cn(
                      'shrink-0 text-xs font-semibold tabular-nums',
                      a.amount > 0
                        ? 'text-[var(--color-on-success-muted)]'
                        : 'text-[var(--color-text-disabled)]',
                    )}
                  >
                    {a.amount > 0 ? '+' : ''}
                    {formatNumber(a.amount)} XP
                  </span>
                </div>
                <p className="mt-0.5 text-[11px] tabular-nums text-[var(--color-text-secondary)]">
                  {formatDate(a.created_at)}
                </p>
              </li>
            ))}
          </ol>
        )}
      </R1Section>

      {/* Achievements — honest empty state until the achievement system ships. */}
      <R1Section label={t('profile.achievements')} hint={t('profile.achievementsHint')}>
        <R1Empty title={t('profile.noAchievements')} body={t('profile.noAchievementsBody')} />
      </R1Section>

      {/* Account — who is signed in, where their controls live, and the way
          out. Every row is a ≥52px target; the chevron mirrors under RTL. */}
      <R1Section label={t('nav.section.account')}>
        <div className="border-t border-[var(--color-border)]">
          <div className="flex items-center gap-3 py-3.5">
            <Mail className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" aria-hidden="true" />
            <div className="min-w-0 flex-1">
              <p className="truncate text-[13px] font-medium text-[var(--color-text-primary)]">
                <bdi dir="ltr">{user.email}</bdi>
              </p>
              <p className="truncate text-[11px] text-[var(--color-text-secondary)]">
                {t('settings.provider', { provider: user.provider || 'email' })}
              </p>
            </div>
          </div>

          <Link href="/settings" className={ROW}>
            <SettingsIcon className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" aria-hidden="true" />
            <span className="flex-1 text-[13.5px] font-medium text-[var(--color-text-primary)]">
              {t('nav.settings')}
            </span>
            <ChevronRight
              className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)] rtl:rotate-180"
              aria-hidden="true"
            />
          </Link>

          {user.role === 'admin' && (
            <Link href="/admin/users" className={ROW}>
              <ShieldCheck className="h-4 w-4 shrink-0 text-[var(--color-text-secondary)]" aria-hidden="true" />
              <span className="flex-1 text-[13.5px] font-medium text-[var(--color-text-primary)]">
                {t('profile.roleManagement')}
              </span>
              <ChevronRight
                className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)] rtl:rotate-180"
                aria-hidden="true"
              />
            </Link>
          )}

          <button
            type="button"
            onClick={() => setConfirmSignOut(true)}
            className={ROW}
            aria-haspopup="dialog"
          >
            <LogOut
              className="h-4 w-4 shrink-0 text-[var(--color-text-error)]"
              aria-hidden="true"
            />
            <span className="flex-1 text-[13.5px] font-medium text-[var(--color-text-error)]">
              {t('account.signOut')}
            </span>
          </button>
        </div>
      </R1Section>

      <ConfirmDialog
        open={confirmSignOut}
        title={t('account.signOut')}
        message={t('settings.signOutConfirm')}
        confirmLabel={t('account.signOut')}
        onCancel={() => setConfirmSignOut(false)}
        onConfirm={handleSignOut}
      />
    </div>
  );
}
