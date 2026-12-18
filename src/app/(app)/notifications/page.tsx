'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import Link from 'next/link';
import { Bell, BookOpen, CheckCheck, Loader2, Megaphone, MessageSquare, Settings2, Users } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { useAuth } from '@/context/AuthContext';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToMyNotifications,
  type CommunityNotification,
} from '@/lib/community/api';
import { formatRelative } from '@/lib/community/format';
import {
  categorizeNotification,
  categoryLabel,
  resolveNotificationHref,
  type NotificationCategory,
} from '@/lib/notifications/routes';
import { useI18n } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

type FilterTab = 'all' | 'unread' | NotificationCategory;

function CategoryIcon({ category }: { category: NotificationCategory }) {
  switch (category) {
    case 'community':
      return <Users className="h-4 w-4 text-emerald-600 dark:text-emerald-400" />;
    case 'course':
      return <BookOpen className="h-4 w-4 text-blue-600 dark:text-blue-400" />;
    case 'message':
      return <MessageSquare className="h-4 w-4 text-indigo-600 dark:text-indigo-400" />;
    case 'announcement':
      return <Megaphone className="h-4 w-4 text-amber-600 dark:text-amber-400" />;
    default:
      return <Settings2 className="h-4 w-4 text-slate-500 dark:text-slate-400" />;
  }
}

export default function NotificationsPage() {
  const { user, isAuthenticated, isLoading } = useAuth();
  const { t, locale } = useI18n();
  const [items, setItems] = useState<CommunityNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [filter, setFilter] = useState<FilterTab>('all');

  const userId = user?.id ?? null;

  const load = useCallback(async () => {
    if (!userId) {
      setItems([]);
      setLoading(false);
      return;
    }
    try {
      const list = await getMyNotifications(userId, 60);
      setItems(list);
    } catch {
      /* keep last loaded state */
    } finally {
      setLoading(false);
    }
  }, [userId]);

  useEffect(() => {
    if (isLoading) return;
    void load();
    if (!userId) return;
    const ch = subscribeToMyNotifications(userId, () => {
      void load();
    });
    return () => {
      void ch.unsubscribe();
    };
  }, [isLoading, load, userId]);

  const unreadCount = useMemo(() => items.filter((n) => !n.is_read).length, [items]);

  const filtered = useMemo(() => {
    if (filter === 'all') return items;
    if (filter === 'unread') return items.filter((n) => !n.is_read);
    return items.filter((n) => categorizeNotification(n.type, n.data) === filter);
  }, [filter, items]);

  const handleOpenItem = (n: CommunityNotification) => {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      void markNotificationRead(n.id).catch(() => {});
    }
  };

  const handleMarkAll = () => {
    if (!userId || unreadCount === 0) return;
    setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
    void markAllNotificationsRead(userId).catch(() => {});
  };

  if (!isLoading && !isAuthenticated) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-12 text-center">
        <Bell className="mx-auto h-10 w-10 text-slate-400" />
        <h1 className="mt-3 text-lg font-semibold text-slate-900 dark:text-slate-100">Notifications</h1>
        <p className="mt-1 text-sm text-slate-500">Sign in to view your notifications.</p>
        <Link href="/auth/login?next=/notifications" className="mt-4 inline-block">
          <Button size="sm">Sign in</Button>
        </Link>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-bold text-slate-900 dark:text-slate-100">Notifications</h1>
          <p className="text-xs text-slate-500 dark:text-slate-400">
            Activity across Community, courses, messages, and platform announcements.
          </p>
        </div>
        {unreadCount > 0 && (
          <Button size="sm" variant="outline" onClick={handleMarkAll} className="gap-1.5 text-xs">
            <CheckCheck className="h-3.5 w-3.5" />
            Mark all read ({unreadCount})
          </Button>
        )}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {(
          [
            ['all', 'All'],
            ['unread', `Unread (${unreadCount})`],
            ['community', 'Community'],
            ['course', 'Courses'],
            ['message', 'Messages'],
            ['announcement', 'Announcements'],
          ] as [FilterTab, string][]
        ).map(([key, label]) => (
          <button
            key={key}
            type="button"
            onClick={() => setFilter(key)}
            className={cn(
              'rounded-full border px-3 py-1 text-xs font-medium transition-colors',
              filter === key
                ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                : 'border-[var(--color-border)] bg-[var(--color-background-card)] text-[var(--color-text-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)]',
            )}
          >
            {label}
          </button>
        ))}
      </div>

      <div className="overflow-hidden rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)]">
        {loading ? (
          <div className="flex items-center justify-center py-12 text-xs text-[var(--color-text-secondary)]">
            <Loader2 className="mr-2 h-4 w-4 animate-spin" /> Loading notifications…
          </div>
        ) : filtered.length === 0 ? (
          <div className="px-6 py-12 text-center">
            <Bell className="mx-auto h-8 w-8 text-[var(--color-text-disabled)]" />
            <p className="mt-2 text-sm font-semibold text-[var(--color-text-primary)]">
              {filter === 'unread' ? 'All caught up' : 'No notifications yet'}
            </p>
            <p className="mt-1 text-xs text-[var(--color-text-secondary)]">
              New replies, course updates, messages, and announcements will appear here.
            </p>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--color-border)]">
            {filtered.map((n) => {
              const cat = categorizeNotification(n.type, n.data);
              const href = resolveNotificationHref(n.data);
              return (
                <li key={n.id}>
                  <Link
                    href={href}
                    onClick={() => handleOpenItem(n)}
                    className={cn(
                      'flex items-start gap-3 px-4 py-3.5 transition-colors hover:bg-[var(--color-overlay-hover)]',
                      !n.is_read && 'bg-[var(--color-accent-muted)]',
                    )}
                  >
                    <span className="mt-0.5 flex h-9 w-9 shrink-0 items-center justify-center rounded-[var(--radius-element,8px)] bg-[var(--color-background-surface)] border border-[var(--color-border)]">
                      <CategoryIcon category={cat} />
                    </span>
                    <div className="min-w-0 flex-1 space-y-1">
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn('truncate text-sm', !n.is_read ? 'font-bold text-[var(--color-text-primary)]' : 'font-medium text-[var(--color-text-primary)]')}>
                          {n.title}
                        </p>
                        <div className="flex shrink-0 items-center gap-2">
                          <span className="rounded bg-[var(--color-background-surface)] px-1.5 py-0.5 text-[10px] font-medium text-[var(--color-text-secondary)]">
                            {categoryLabel(cat)}
                          </span>
                          {!n.is_read && <span className="h-2 w-2 rounded-full bg-[var(--color-accent)]" aria-label="Unread" />}
                        </div>
                      </div>
                      {n.body && (
                        <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">{n.body}</p>
                      )}
                      <p className="text-[11px] text-[var(--color-text-disabled)]">{formatRelative(n.created_at, locale, t)}</p>
                    </div>
                  </Link>
                </li>
              );
            })}
          </ul>
        )}
      </div>
    </div>
  );
}
