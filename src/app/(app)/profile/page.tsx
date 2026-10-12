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

export default function ProfilePage() {
  const { user } = useAuth();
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
        <p className="r1-kicker text-slate-400">R1 University</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">Please sign in to view your profile.</p>
        <Link href="/auth/login" className="mt-6 inline-flex">
          <Button>Sign in</Button>
        </Link>
      </div>
    );
  }

  const xp = dbXp ?? user.xp ?? 0;
  const level = dbLevel ?? user.level ?? 1;

  const getInitials = (name: string) => {
    const parts = name.trim().split(' ');
    if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
    return name.slice(0, 2).toUpperCase();
  };

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker="R1 University · Member record"
        title={user.displayName}
        lede={user.bio || 'No bio provided yet. Update your profile settings to introduce yourself.'}
        meta={`@${user.username} · Joined ${user.joinedAt} · Level ${level} · ${xp.toLocaleString()} XP`}
        action={
          <Link href="/settings">
            <Button variant="outline" size="sm" className="gap-1.5 text-xs font-medium">
              <Edit2 className="h-3.5 w-3.5" /> Edit profile
            </Button>
          </Link>
        }
      />

      <R1Section label="Identity" hint={`${(user.role || 'student')} account`}>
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
                {(user.role || 'student')} account · Level {level}
                {user.role === 'admin' && (
                  <>
                    {' · '}
                    <Link href="/admin/users" className="font-semibold text-slate-900 underline-offset-4 hover:underline dark:text-slate-100">
                      Role management
                    </Link>
                  </>
                )}
              </p>
              <p className="mt-2 text-[13px] leading-relaxed text-slate-600 dark:text-slate-300">
                {user.bio || 'No bio provided yet. Update your profile settings to introduce yourself.'}
              </p>
              <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">@{user.username} · Joined {user.joinedAt}</p>
            </div>
          </div>
        </div>
        <div className="mt-6">
          <R1PlacementCard variant="full" />
        </div>
      </R1Section>

      <R1Section label="Standing" hint={`${xp.toLocaleString()} XP total`}>
        <dl className="grid grid-cols-2 gap-4 border-t border-slate-200 pt-4 text-center dark:border-slate-800 sm:text-left md:grid-cols-4">
          {[
            { v: xp.toLocaleString(), l: 'Total XP' },
            { v: String(user.completedLessons ?? 0), l: 'Lessons' },
            { v: `${user.avgScore ?? 0}%`, l: 'Avg quiz score' },
            { v: String(user.streak ?? 0), l: 'Day streak' },
          ].map((s) => (
            <div key={s.l}>
              <dt className="mt-1 text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-400">{s.l}</dt>
              <dd className="font-display text-[20px] tabular-nums text-slate-900 dark:text-white">{s.v}</dd>
            </div>
          ))}
        </dl>
      </R1Section>

      <R1Section label="Achievements" hint="0 unlocked">
        <R1Empty title="0 achievements unlocked." body="Complete lessons and quizzes to earn achievement badges." />
      </R1Section>
    </div>
  );
}
