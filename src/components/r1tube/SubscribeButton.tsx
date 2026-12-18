'use client';

// ─── R1Tube subscribe button ────────────────────────────────────────────────
// Toggles the real subscription row via the channel subscribe route; the
// server response (not local hope) is the source of truth for the label.
// When the caller does not already know the state, it is fetched here so the
// first click always toggles in the right direction.

import React, { useEffect, useState } from 'react';
import { useI18n } from '@/lib/i18n/provider';

export function SubscribeButton({
  teacherId,
  initialSubscribed,
  disabled,
}: {
  teacherId: string;
  initialSubscribed?: boolean;
  disabled?: boolean;
}) {
  const { t } = useI18n();
  const [subscribed, setSubscribed] = useState(initialSubscribed ?? false);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (initialSubscribed !== undefined) {
      setSubscribed(initialSubscribed);
      return;
    }
    let cancelled = false;
    void (async () => {
      try {
        const res = await fetch(`/api/r1tube/channels/${teacherId}/subscribe`, {
          credentials: 'same-origin',
        });
        if (!res.ok) return;
        const data = await res.json();
        if (!cancelled) setSubscribed(!!data.subscribed);
      } catch {
        // Non-critical: the button still toggles from the server's answer.
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [teacherId, initialSubscribed]);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const res = await fetch(`/api/r1tube/channels/${teacherId}/subscribe`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });
      if (res.ok) {
        const data = await res.json();
        setSubscribed(!!data.subscribed);
      }
    } finally {
      setBusy(false);
    }
  };

  return (
    <button
      type="button"
      onClick={() => void toggle()}
      disabled={busy || disabled}
      aria-pressed={subscribed}
      className={
        subscribed
          ? 'rounded-full border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-border-emphasized)] disabled:opacity-60'
          : 'rounded-full bg-[var(--color-accent)] px-4 py-2 text-sm font-medium text-[var(--color-on-accent)] transition-colors hover:bg-[var(--color-accent-hover)] disabled:opacity-60'
      }
    >
      {subscribed ? t('r1tube.watch.subscribed') : t('r1tube.watch.subscribe')}
    </button>
  );
}
