/**
 * SubscribeButton — the channel toggle shared by the watch page and the
 * channel page.
 *
 * The mounted state always starts from a server verdict (`channel.subscribed`).
 * Both callers therefore render this only once the channel request has landed,
 * which is why there is no prop-syncing effect: a later refresh that disagrees
 * arrives as a different `key`/mount on the channel route, and after a toggle
 * the server response is already the new truth here.
 *
 * Nothing is flipped optimistically: the label changes only after the server
 * confirms, so a failed request can never leave "Subscribed" on screen.
 */

import React, { useState } from 'react';

import { Button } from '@/design/components';
import { useI18n } from '@/lib/i18n/provider';

import { toggleSubscription } from '../r1tube-api';
import type { SubscriptionState } from '../types';

export interface SubscribeButtonProps {
  teacherId: string;
  initialSubscribed: boolean;
  size?: 'md' | 'lg';
  /** Receives the confirmed state (including the updated count). */
  onChange?: (state: SubscriptionState) => void;
  onError?: () => void;
}

export function SubscribeButton({
  teacherId,
  initialSubscribed,
  size = 'md',
  onChange,
  onError,
}: SubscribeButtonProps) {
  const { t } = useI18n();
  const [subscribed, setSubscribed] = useState(initialSubscribed);
  const [busy, setBusy] = useState(false);

  const toggle = async () => {
    if (busy) return;
    setBusy(true);
    try {
      const next = await toggleSubscription(teacherId);
      setSubscribed(next.subscribed);
      onChange?.(next);
    } catch {
      // The button keeps the last confirmed label; the host screen decides how
      // to surface the failure.
      onError?.();
    } finally {
      setBusy(false);
    }
  };

  return (
    <Button
      label={subscribed ? t('r1tube.watch.subscribed') : t('r1tube.watch.subscribe')}
      variant={subscribed ? 'secondary' : 'primary'}
      icon={subscribed ? 'checkmark' : 'add'}
      size={size}
      loading={busy}
      fullWidth={false}
      onPress={() => void toggle()}
    />
  );
}
