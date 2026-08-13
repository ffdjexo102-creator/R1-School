'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { Trophy, BookOpen, Users, Edit2, Sparkles, Medal } from 'lucide-react';
import { Card, CardHeader, CardTitle, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Badge } from '@/components/ui/badge';
import { useAuth } from '@/context/AuthContext';
import { getProfileById } from '@/lib/supabase/social';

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
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500 dark:text-slate-400">Please sign in to view your profile.</p>
        <Link href="/auth/login">
          <Button>Sign In</Button>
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
    <div className="max-w-5xl mx-auto space-y-8 pb-16 pt-2">
      {/* Profile Header Card (Clean layout, no blue banner) */}
      <Card className="p-8 dark:bg-slate-900 dark:border-slate-800">
        <div className="flex flex-col md:flex-row md:items-center justify-between gap-6">
          <div className="flex items-center gap-5">
            {user.avatarUrl ? (
              <img 
                src={user.avatarUrl} 
                alt={user.displayName} 
                className="h-20 w-20 rounded-2xl object-cover border-2 border-slate-200 dark:border-slate-700 shadow-sm" 
              />
            ) : (
              <div className="h-20 w-20 rounded-2xl bg-primary text-white font-bold text-2xl flex items-center justify-center shadow-sm shrink-0">
                {getInitials(user.displayName)}
              </div>
            )}
            
            <div className="space-y-1">
              <div className="flex items-center gap-3 flex-wrap">
                <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-100">{user.displayName}</h1>
                <Badge
                  variant={user.role === 'admin' ? 'ai' : user.role === 'teacher' ? 'warning' : 'default'}
                  className="text-[10px] capitalize"
                >
                  {(user.role || 'student')} Account
                </Badge>
                {user.role === 'admin' && (
                  <Link href="/admin/users">
                    <Badge variant="outline" className="text-[10px] hover:bg-slate-100 dark:hover:bg-slate-800 cursor-pointer">
                      Role Management
                    </Badge>
                  </Link>
                )}
                <Badge variant="success" className="text-[10px] gap-1"><Sparkles className="h-2.5 w-2.5" /> Level {level}</Badge>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">@{user.username} • Joined {user.joinedAt}</p>
              <p className="text-xs text-slate-600 dark:text-slate-300 pt-1 max-w-xl">
                {user.bio || 'No bio provided yet. Update your profile settings to introduce yourself.'}
              </p>
            </div>
          </div>

          <Link href="/settings">
            <Button variant="outline" className="gap-1.5 font-semibold text-xs dark:border-slate-700 dark:text-slate-200">
              <Edit2 className="h-4 w-4" /> Edit Profile & Settings
            </Button>
          </Link>
        </div>
      </Card>

      {/* Stats Grid */}
      <div className="grid grid-cols-2 md:grid-cols-4 gap-4">
        <Card className="p-5 text-center space-y-1 dark:bg-slate-900 dark:border-slate-800">
          <Sparkles className="h-5 w-5 text-amber-500 mx-auto" />
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{xp.toLocaleString()}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Total XP</p>
        </Card>
        <Card className="p-5 text-center space-y-1 dark:bg-slate-900 dark:border-slate-800">
          <BookOpen className="h-5 w-5 text-primary mx-auto" />
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{user.completedLessons ?? 0}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Lessons Completed</p>
        </Card>
        <Card className="p-5 text-center space-y-1 dark:bg-slate-900 dark:border-slate-800">
          <Trophy className="h-5 w-5 text-emerald-500 mx-auto" />
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{user.avgScore ?? 0}%</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Avg Quiz Score</p>
        </Card>
        <Card className="p-5 text-center space-y-1 dark:bg-slate-900 dark:border-slate-800">
          <Users className="h-5 w-5 text-indigo-500 mx-auto" />
          <p className="text-2xl font-bold text-slate-900 dark:text-slate-100">{user.streak ?? 0}</p>
          <p className="text-xs text-slate-500 dark:text-slate-400 font-medium">Day Streak</p>
        </Card>
      </div>

      <div className="grid grid-cols-1 lg:grid-cols-3 gap-8">
        {/* Achievements (Clean state without fake unlocked achievements) */}
        <Card className="dark:bg-slate-900 dark:border-slate-800">
          <CardHeader>
            <CardTitle className="flex items-center gap-2 text-lg font-bold dark:text-slate-100">
              <Medal className="h-5 w-5 text-amber-500" /> Achievements
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="p-6 text-center space-y-2 rounded-2xl border border-dashed border-slate-200 dark:border-slate-800 bg-slate-50/50 dark:bg-slate-800/50">
              <Medal className="h-7 w-7 text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-900 dark:text-slate-100">0 Achievements Unlocked</p>
              <p className="text-[11px] text-slate-500 dark:text-slate-400">
                Complete lessons and quizzes to earn achievement badges.
              </p>
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  );
}
