'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import Link from 'next/link';
import { Bell, CheckCheck, Loader2 } from 'lucide-react';
import { cn } from '@/lib/utils';
import {
  getMyNotifications,
  markAllNotificationsRead,
  markNotificationRead,
  subscribeToMyNotifications,
  type CommunityNotification,
} from '@/lib/community/api';
import { formatRelative } from '@/lib/community/format';
import { categorizeNotification, categoryLabel, resolveNotificationHref } from '@/lib/notifications/routes';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Community notifications (comments, replies, faculty responses, report
 * outcomes). Rows are created server-side by DB triggers; this component
 * only reads and marks them read.
 */
export default function NotificationBell({ userId }: { userId: string }) {
  const { t, locale } = useI18n();
  const [open, setOpen] = useState(false);
  const [items, setItems] = useState<CommunityNotification[]>([]);
  const [loading, setLoading] = useState(false);
  const containerRef = useRef<HTMLDivElement>(null);

  const load = useCallback(async () => {
    try {
      setItems(await getMyNotifications(userId));
    } catch {
      /* transient — keep last known list */
    }
  }, [userId]);

  useEffect(() => {
    load();
    try {
      const channel = subscribeToMyNotifications(userId, () => load());
      return () => {
        void channel.unsubscribe();
      };
    } catch {
      return undefined;
    }
  }, [load, userId]);

  // Close on outside click / Escape.
  useEffect(() => {
    if (!open) return;
    const onClick = (e: MouseEvent) => {
      if (!containerRef.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => e.key === 'Escape' && setOpen(false);
    document.addEventListener('mousedown', onClick);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onClick);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const unread = items.filter((n) => !n.is_read).length;

  const openPanel = async () => {
    setOpen((o) => !o);
    if (!open) {
      setLoading(true);
      await load();
      setLoading(false);
    }
  };

  const onItemClick = async (n: CommunityNotification) => {
    if (!n.is_read) {
      setItems((prev) => prev.map((x) => (x.id === n.id ? { ...x, is_read: true } : x)));
      markNotificationRead(n.id).catch(() => {});
    }
    setOpen(false);
  };

  return (
    <div className="relative" ref={containerRef}>
      <button
        type="button"
        onClick={openPanel}
        aria-expanded={open}
        aria-haspopup="dialog"
        aria-label={`Notifications${unread > 0 ? ` (${unread} unread)` : ''}`}
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-full border border-slate-200 sm:h-9 sm:w-9 dark:border-slate-700 text-slate-600 dark:text-slate-300 hover:bg-slate-50 dark:hover:bg-slate-800 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-red-500 px-1 text-[10px] font-bold text-white">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          // Centre on a phone (the bell can land mid-row after the masthead
          // action wraps and anchoring with right-0 then left the panel
          // extending off-screen). max-h follows the viewport, the list scrolls.
          className="absolute left-1/2 z-40 mt-2 max-h-[min(20rem,55dvh)] w-[min(22rem,calc(100vw-1.25rem))] -translate-x-1/2 overflow-hidden rounded-xl border border-slate-200 bg-white sm:left-auto sm:right-0 sm:w-[min(22rem,calc(100vw-2rem))] sm:translate-x-0 dark:border-slate-700 dark:bg-slate-900"
        >
          <div className="flex items-center justify-between border-b border-slate-200 px-4 py-3 dark:border-slate-800">
            <p className="r1-section-label text-slate-400 dark:text-slate-500">
              Notifications
            </p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => {
                  setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
                  markAllNotificationsRead(userId).catch(() => {});
                }}
                className="inline-flex min-h-[44px] items-center gap-1 text-[11px] font-semibold text-slate-900 underline-offset-4 hover:underline sm:min-h-0 dark:text-slate-100"
              >
                <CheckCheck className="h-3 w-3" /> Mark all read
              </button>
            )}
          </div>
          <ul className="r1-scroll-none max-h-[calc(100dvh*0.45)] overflow-y-auto divide-y divide-slate-100 dark:divide-slate-800">
            {loading ? (
              <li className="flex items-center justify-center py-8 text-xs text-slate-400">
                <Loader2 className="h-4 w-4 animate-spin mr-2" /> Loading…
              </li>
            ) : items.length === 0 ? (
              <li className="px-4 py-8 text-center">
                <p className="text-xs font-semibold text-slate-600 dark:text-slate-300">No notifications yet</p>
                <p className="text-[11px] text-slate-400 mt-1">
                  Comments, replies and faculty responses to your work appear here.
                </p>
              </li>
            ) : (
              items.map((n) => {
                const href = resolveNotificationHref(n.data);
                const category = categorizeNotification(n.type, n.data);
                return (
                  <li key={n.id}>
                    <Link
                      href={href}
                      onClick={() => onItemClick(n)}
                      className={cn(
                        'block px-4 py-3 space-y-0.5 hover:bg-slate-50 dark:hover:bg-slate-800/60',
                        !n.is_read && 'bg-primary/[0.04] dark:bg-primary/10',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn('text-xs truncate', !n.is_read ? 'font-bold text-slate-900 dark:text-slate-100' : 'font-semibold text-slate-700 dark:text-slate-300')}>
                          {n.title}
                        </p>
                        <span className="shrink-0 rounded bg-slate-100 px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide text-slate-500 dark:bg-slate-800 dark:text-slate-400">
                          {categoryLabel(category)}
                        </span>
                      </div>
                      {n.body && (
                        <p className="text-[11px] text-slate-500 dark:text-slate-400 line-clamp-2">{n.body}</p>
                      )}
                      <p className="text-[10px] text-slate-400">{formatRelative(n.created_at, locale, t)}</p>
                    </Link>
                  </li>
                );
              })
            )}
          </ul>
          <div className="border-t border-slate-200 px-4 py-2 text-center dark:border-slate-800">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-primary hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
