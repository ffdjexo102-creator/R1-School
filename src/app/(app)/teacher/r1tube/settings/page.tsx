// ─── R1Tube Studio — Settings ───────────────────────────────────────────────
// Read-mostly account screen: who you are in the studio, what the moderation
// and privacy rules are (explained, not toggled — those are server policy),
// and the earnings ledger with a recompute action for closed months.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { R1Loading, R1Error, R1Empty } from '@/components/r1/R1';
import { formatMad } from '@/components/r1tube/VideoCard';
import { useI18n } from '@/lib/i18n/provider';
import { useAuth } from '@/context/AuthContext';
import type { EarningRow, PartnerStatus } from '@/lib/r1tube/types';

const EARNINGS_STATUS_KEYS = {
  paid: 'studio.earnings.statusPaid',
  approved: 'studio.earnings.statusApproved',
  pending_approval: 'studio.earnings.statusPending',
  void: 'studio.earnings.statusVoid',
  calculated: 'studio.earnings.statusCalculated',
} as const;

function InfoPanel({
  title,
  body,
}: {
  title: string;
  body: string;
}) {
  return (
    <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
      <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
        {title}
      </h2>
      <p className="mt-2 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">{body}</p>
    </div>
  );
}

export default function StudioSettingsPage() {
  const { t, formatNumber } = useI18n();
  const { user } = useAuth();
  const roles = user?.roles ?? (user?.role ? [user.role] : []);

  const [partner, setPartner] = useState<PartnerStatus | null>(null);
  const [earnings, setEarnings] = useState<EarningRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [recomputing, setRecomputing] = useState(false);
  const [note, setNote] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      const res = await fetch('/api/r1tube/studio/earnings', { credentials: 'same-origin' });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setPartner(data.partner ?? null);
      setEarnings(Array.isArray(data.earnings) ? data.earnings : []);
    } catch {
      setError(t('r1studio.error'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const recompute = async () => {
    if (recomputing) return;
    setRecomputing(true);
    setNote('');
    try {
      const last = new Date();
      last.setUTCDate(0); // any closed month; the RPC validates it has ended
      const periodStart = `${last.getUTCFullYear()}-${String(last.getUTCMonth() + 1).padStart(2, '0')}-01`;
      const res = await fetch('/api/r1tube/studio/earnings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ periodStart }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setNote(body.error === 'period_not_closed' ? t('r1studio.analytics.earningsNote') : t('r1studio.error'));
        return;
      }
      await load();
    } catch {
      setNote(t('r1studio.error'));
    } finally {
      setRecomputing(false);
    }
  };

  return (
    <div className="space-y-6 pb-12">
      <StudioHeader title={t('r1studio.nav.settings')} description={t('r1studio.settings.lede')} />

      {/* Account */}
      <section className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.settings.account')}
        </h2>
        <dl className="mt-3 flex flex-wrap items-center gap-3 text-[13px]">
          <dt className="text-[var(--color-text-secondary)]">{t('r1studio.settings.role')}</dt>
          <dd className="flex flex-wrap gap-1.5">
            {(roles.length ? roles : ['teacher']).map((r: string) => (
              <Badge key={r} variant={r === 'admin' ? 'default' : 'secondary'}>
                {r}
              </Badge>
            ))}
          </dd>
        </dl>
        <p className="mt-3 text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
          {t('r1studio.settings.studioAccessNote')}
        </p>
        <p className="mt-1 text-[13px] font-medium text-[var(--color-text-primary)]">
          {t('r1studio.settings.studioAccess')}: {t('r1studio.nav.dashboard')}
        </p>
      </section>

      {/* Policy panels — these are server rules, so they are explained rather
          than offered as toggles. */}
      <div className="grid gap-4 lg:grid-cols-2">
        <InfoPanel title={t('r1studio.settings.moderation')} body={t('r1studio.settings.moderationNote')} />
        <InfoPanel title={t('r1studio.settings.data')} body={t('r1studio.settings.dataNote')} />
      </div>

      {/* Partner status */}
      {partner && (
        <section className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
            {t('studio.partner.title')}
          </h2>
          <div className="mt-3 grid gap-3 sm:grid-cols-2">
            <div>
              <p className="text-[22px] font-semibold tabular-nums text-[var(--color-text-primary)]">
                {formatNumber(partner.subscribers)} / {formatNumber(partner.subscriberThreshold + 1)}
              </p>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                {t('studio.partner.subscribers')}
              </p>
            </div>
            <div>
              <p className="text-[22px] font-semibold tabular-nums text-[var(--color-text-primary)]">
                {formatNumber(partner.eligibleViews)} / {formatNumber(partner.viewThreshold)}
              </p>
              <p className="text-[11px] uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
                {t('studio.partner.views')}
              </p>
            </div>
          </div>
          <p className="mt-3 text-[13px] font-medium text-[var(--color-text-primary)]">
            {partner.state === 'approved'
              ? t('studio.partner.approved')
              : partner.state === 'pending_review'
                ? t('studio.partner.pending')
                : partner.state === 'eligible'
                  ? t('studio.partner.eligible')
                  : partner.state === 'suspended'
                    ? t('studio.partner.suspended')
                    : t('studio.partner.notYet')}
          </p>
        </section>
      )}

      {/* Earnings */}
      <section className="space-y-3">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
            {t('r1studio.settings.earnings')}
          </h2>
          <Button size="sm" variant="secondary" disabled={recomputing} onClick={() => void recompute()}>
            {t('studio.earnings.recompute')}
          </Button>
        </div>
        <p className="text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.settings.earningsNote')}</p>

        {loading ? (
          <R1Loading label={t('r1studio.loading')} rows={3} />
        ) : error ? (
          <R1Error message={error} onRetry={() => void load()} />
        ) : earnings.length === 0 ? (
          <R1Empty
            title={t('studio.earnings.empty')}
            action={
              <Button size="sm" variant="secondary" disabled={recomputing} onClick={() => void recompute()}>
                {t('studio.earnings.recompute')}
              </Button>
            }
          />
        ) : (
          <div className="r1-table-scroll overflow-x-auto rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-card)] shadow-[var(--shadow-low)]">
            <table className="w-full min-w-[560px] text-left text-xs">
              <thead className="text-[10px] uppercase tracking-[0.12em] text-[var(--color-text-disabled)]">
                <tr>
                  <th className="px-3 py-2.5">{t('studio.earnings.period')}</th>
                  <th className="px-3 py-2.5">{t('studio.earnings.views')}</th>
                  <th className="px-3 py-2.5">{t('studio.earnings.rate')}</th>
                  <th className="px-3 py-2.5">{t('studio.earnings.amount')}</th>
                  <th className="px-3 py-2.5">{t('studio.earnings.status')}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {earnings.map((e) => (
                  <tr key={e.id} className="border-t border-[var(--color-border)]">
                    <td className="px-3 py-2.5">
                      {e.period_start} → {e.period_end}
                    </td>
                    <td className="px-3 py-2.5">{formatNumber(e.eligible_views)}</td>
                    <td className="px-3 py-2.5">{formatMad(e.rate_cents_per_1000_views)}</td>
                    <td className="px-3 py-2.5 font-semibold">{formatMad(e.amount_cents)}</td>
                    <td className="px-3 py-2.5">{t(EARNINGS_STATUS_KEYS[e.status] ?? 'studio.earnings.statusCalculated')}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}

        {note && (
          <p className="text-xs text-[var(--color-text-secondary)]" role="status">
            {note}
          </p>
        )}
      </section>

      {/* A flex row, not inline links inside a <p>: `min-height` does not apply to
          inline boxes, so inline anchors kept an ~16px tap target. */}
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[11px] text-[var(--color-text-disabled)]">
          <Link href="/teacher/r1tube/analytics" className="font-medium text-[var(--color-accent)] hover:underline">
            {t('r1studio.nav.analytics')}
          </Link>
          <span aria-hidden>·</span>
          <Link href="/teacher/r1tube/comments" className="font-medium text-[var(--color-accent)] hover:underline">
            {t('r1studio.nav.comments')}
          </Link>
        </div>
    </div>
  );
}
