'use client';

import React from 'react';
import { Badge } from '@/components/ui/badge';
import { cn } from '@/lib/utils';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import type { ProcessingState, VideoStatus } from '@/lib/r1tube/types';

const STATUS_TONE: Record<VideoStatus, { badge: string; labelKey: MessageKey }> = {
  draft: { badge: 'secondary', labelKey: 'studio.status.draft' },
  pending: { badge: 'warning', labelKey: 'studio.status.pending' },
  approved: { badge: 'ai', labelKey: 'studio.status.approved' },
  published: { badge: 'success', labelKey: 'studio.status.published' },
  rejected: { badge: 'destructive', labelKey: 'studio.status.rejected' },
  archived: { badge: 'outline', labelKey: 'studio.status.archived' },
};

export function StatusBadge({ status, className }: { status: VideoStatus; className?: string }) {
  const { t } = useI18n();
  const tone = STATUS_TONE[status] ?? STATUS_TONE.draft;
  return (
    <Badge variant={tone.badge as never} className={cn('uppercase tracking-[0.06em]', className)}>
      {t(tone.labelKey)}
    </Badge>
  );
}

/**
 * Processing state. `pending` is a real state the DB owns — there is no
 * fabricated progress bar, because nothing in the pipeline reports a
 * percentage. `failed` is surfaced loudly so the creator can re-upload.
 */
export function ProcessingBadge({ state }: { state: ProcessingState }) {
  const { t } = useI18n();
  if (state === 'ready') return null;
  return (
    <Badge variant={state === 'failed' ? 'destructive' : 'secondary'} className="uppercase tracking-[0.06em]">
      {state === 'failed' ? t('r1studio.processing.failed') : t('r1studio.processing.pending')}
    </Badge>
  );
}
