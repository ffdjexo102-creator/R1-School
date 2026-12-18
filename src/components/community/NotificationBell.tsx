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
        className="relative inline-flex h-11 w-11 items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border)] bg-[var(--color-background-surface)] sm:h-9 sm:w-9 text-[var(--color-icon-secondary)] hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-icon-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
      >
        <Bell className="h-4 w-4" />
        {unread > 0 && (
          <span className="absolute -top-0.5 -end-0.5 flex h-5 min-w-5 items-center justify-center rounded-[var(--radius-full)] bg-[var(--color-error)] px-1 text-[10px] font-bold text-[var(--color-on-error)]">
            {unread > 9 ? '9+' : unread}
          </span>
        )}
      </button>

      {open && (
        <div
          role="dialog"
          aria-label="Notifications"
          className="absolute left-1/2 z-40 mt-2 max-h-[min(20rem,55dvh)] w-[min(22rem,calc(100vw-1.25rem))] -translate-x-1/2 overflow-hidden rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] shadow-[var(--shadow-high)] sm:left-auto sm:end-0 sm:w-[min(22rem,calc(100vw-2rem))] sm:translate-x-0"
        >
          <div className="flex items-center justify-between border-b border-[var(--color-border)] px-4 py-3">
            <p className="text-[11px] font-semibold uppercase tracking-[0.12em] text-[var(--color-text-secondary)]">
              Notifications
            </p>
            {unread > 0 && (
              <button
                type="button"
                onClick={() => {
                  setItems((prev) => prev.map((x) => ({ ...x, is_read: true })));
                  markAllNotificationsRead(userId).catch(() => {});
                }}
                className="inline-flex min-h-[44px] items-center gap-1 text-[11px] font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline sm:min-h-0"
              >
                <CheckCheck className="h-3 w-3" /> Mark all read
              </button>
            )}
          </div>
          <ul className="r1-scroll-none max-h-[calc(100dvh*0.45)] overflow-y-auto divide-y divide-[var(--color-border)]">
            {loading ? (
              <li className="flex items-center justify-center py-8 text-xs text-[var(--color-text-secondary)]">
                <Loader2 className="h-4 w-4 animate-spin me-2" /> Loading…
              </li>
            ) : items.length === 0 ? (
              <li className="px-4 py-8 text-center">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">No notifications yet</p>
                <p className="text-[11px] text-[var(--color-text-secondary)] mt-1">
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
                        'block px-4 py-3 space-y-0.5 hover:bg-[var(--color-overlay-hover)]',
                        !n.is_read && 'bg-[var(--color-accent-muted)]',
                      )}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className={cn('text-xs truncate', !n.is_read ? 'font-bold text-[var(--color-text-primary)]' : 'font-semibold text-[var(--color-text-secondary)]')}>
                          {n.title}
                        </p>
                        <span className="shrink-0 rounded-[var(--radius-inner,4px)] bg-[var(--color-background-muted)] px-1.5 py-0.5 text-[9.5px] font-medium uppercase tracking-wide text-[var(--color-text-secondary)]">
                          {categoryLabel(category)}
                        </span>
                      </div>
                      {n.body && (
                        <p className="text-[11px] text-[var(--color-text-secondary)] line-clamp-2">{n.body}</p>
                      )}
                      <p className="text-[10px] text-[var(--color-text-disabled)]">{formatRelative(n.created_at, locale, t)}</p>
                    </Link>
                  </li>
                );
              })
            )}
          </ul>
          <div className="border-t border-[var(--color-border)] px-4 py-2 text-center">
            <Link
              href="/notifications"
              onClick={() => setOpen(false)}
              className="text-xs font-semibold text-[var(--color-text-accent)] hover:underline"
            >
              View all notifications
            </Link>
          </div>
        </div>
      )}
    </div>
  );
}
