// ─── R1 University: profile ─────────────────────────────────────────────────
// The member record: identity, academic standing, achievements. Read-only —
// every editable field lives in Settings, so this page never owns a form.

'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Edit2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import { getProfileById } from '@/lib/supabase/social';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { R1PlacementCard } from '@/components/r1/R1PlacementCard';
import { R1Masthead, R1Section, R1Empty } from '@/components/r1/R1';
import { useI18n } from '@/lib/i18n/provider';

export default function ProfilePage() {
  const { user } = useAuth();
  const { t, formatNumber } = useI18n();
  const [dbXp, setDbXp] = useState<number | null>(null);
  const [dbLevel, setDbLevel] = useState<number | null>(null);

  // DB profile is the XP/level source of truth (project grades update it live).
  useEffect(() => {
    if (!user) return;
    let cancelled = false;
    getProfileById(user.id)
      .then((p) => {
        if (cancelled || !p) return;
        setDbXp(p.xp_total);
        setDbLevel(p.current_level);
      })
      .catch(() => { /* metadata fallback stays */ });
    return () => {
      cancelled = true;
    };
  }, [user]);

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

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('profile.kicker')}
        title={user.displayName}
        lede={user.bio || t('profile.noBio')}
        meta={t('profile.joined', {
          username: user.username,
          date: user.joinedAt,
          level: formatNumber(level),
          xp: formatNumber(xp),
        })}
        action={
          <Link href="/settings">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs font-medium">
              <Edit2 className="h-3.5 w-3.5" /> {t('profile.editProfile')}
            </Button>
          </Link>
        }
      />

      <R1Section label={t('profile.identity')} hint={t('profile.accountType', { role })}>
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <div className="flex flex-col gap-5 sm:flex-row sm:items-center">
            <UserAvatar
              src={user.avatarUrl}
              name={user.displayName}
              size="xl"
              className="border border-slate-200 dark:border-slate-700"
            />
            <div className="min-w-0 flex-1">
              <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">
                {t('profile.accountType', { role })}{' '}
                {t('lessons.levelOf', { level: formatNumber(level) })}
                {user.role === 'admin' && (
                  <>
                    {' '}
                    <span aria-hidden>·</span>{' '}
                    <Link href="/admin/users" className="font-semibold normal-case tracking-normal text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                      {t('profile.roleManagement')}
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                {user.bio || t('profile.noBio')}
              </p>
<p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
                {t('profile.joinedShort', { username: user.username, date: user.joinedAt })}
              </p>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <R1PlacementCard variant="full" />
        </div>
      </R1Section>

      <R1Section label={t('dashboard.standing')} hint={t('profile.totalXp') + ' · ' + formatNumber(xp)}>
        <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-center dark:border-slate-800 sm:text-start md:grid-cols-4">
          {[
            { v: formatNumber(xp), l: t('profile.totalXp') },
            { v: formatNumber(user.completedLessons ?? 0), l: t('profile.lessons') },
            { v: `${formatNumber(user.avgScore ?? 0)}%`, l: t('profile.avgScore') },
            { v: formatNumber(user.streak ?? 0), l: t('profile.dayStreak') },
          ].map((s) => (
            <div key={s.l}>
              <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{s.l}</dt>
              <dd className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">{s.v}</dd>
            </div>
          ))}
        </dl>
      </R1Section>

      <R1Section label={t('profile.achievements')} hint={t('profile.achievementsHint')}>
        <R1Empty title={t('profile.noAchievements')} body={t('profile.noAchievementsBody')} />
      </R1Section>
    </div>
  );
}