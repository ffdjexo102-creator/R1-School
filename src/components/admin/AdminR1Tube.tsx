// ─── R1Tube administration (moderation + reward policy + payout ledger) ─────
// Self-owned panel, same pattern as AdminPromotions / AdminLaunchAccess: it
// talks only to /api/admin/r1tube/*, which enforces requireAdmin() and the
// is_admin() RLS policies. Moderation actions run through the SECURITY
// DEFINER function so every decision lands in the audit trail.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Section, R1Empty, R1Loading, R1Error } from '@/components/r1/R1';
import { formatMad } from '@/components/r1tube/VideoCard';
import { useI18n } from '@/lib/i18n/provider';
import type { EarningRow, RewardPolicyRow, StudioVideo } from '@/lib/r1tube/types';

type QueueItem = StudioVideo & { teacherName: string | null; teacherUsername: string | null };

export default function AdminR1Tube() {
  const { t, formatNumber } = useI18n();

  const [items, setItems] = useState<QueueItem[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [reasons, setReasons] = useState<Record<string, string>>({});
  const [showArchived, setShowArchived] = useState(false);
  const [archived, setArchived] = useState<QueueItem[]>([]);

  const [policies, setPolicies] = useState<RewardPolicyRow[]>([]);
  const [policyRate, setPolicyRate] = useState('500');
  const [policyFrom, setPolicyFrom] = useState('');
  const [policyBusy, setPolicyBusy] = useState(false);
  const [policyError, setPolicyError] = useState('');

  const [earnings, setEarnings] = useState<(EarningRow & { teacherName: string | null })[]>([]);
  const [earningsBusy, setEarningsBusy] = useState<string | null>(null);
  const [earningsError, setEarningsError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    setError('');
    try {
      // Approved-but-unpublished rows also need Publish/Unpublish here — the
      // pending queue alone would strand them with no UI path forward. The
      // archived set is fetched separately so Restore has real rows to act on.
      const [pendingRes, approvedRes, archivedRes, policyRes, earningsRes] = await Promise.all([
        fetch('/api/admin/r1tube/moderation?status=pending', { credentials: 'same-origin' }),
        fetch('/api/admin/r1tube/moderation?status=approved', { credentials: 'same-origin' }),
        fetch('/api/admin/r1tube/moderation?status=archived', { credentials: 'same-origin' }),
        fetch('/api/admin/r1tube/policy', { credentials: 'same-origin' }),
        fetch('/api/admin/r1tube/earnings', { credentials: 'same-origin' }),
      ]);
      if (!pendingRes.ok) throw new Error('load_failed');
      const [pendingData, approvedData, archivedData] = await Promise.all([
        pendingRes.json(),
        approvedRes.ok ? approvedRes.json() : { items: [] },
        archivedRes.ok ? archivedRes.json() : { items: [] },
      ]);
      const pendingItems = Array.isArray(pendingData.items) ? pendingData.items : [];
      const approvedItems = Array.isArray(approvedData.items) ? approvedData.items : [];
      setItems([...pendingItems, ...approvedItems]);
      setArchived(Array.isArray(archivedData.items) ? archivedData.items : []);
      if (policyRes.ok) {
        const policyData = await policyRes.json();
        setPolicies(Array.isArray(policyData.policies) ? policyData.policies : []);
      }
      if (earningsRes.ok) {
        const earningsData = await earningsRes.json();
        setEarnings(Array.isArray(earningsData.items) ? earningsData.items : []);
      }
    } catch {
      setError(t('r1tube.error.generic'));
    } finally {
      setLoading(false);
    }
  }, [t]);

  useEffect(() => {
    void load();
  }, [load]);

  const act = async (videoId: string, action: string) => {
    const reason = (reasons[videoId] ?? '').trim();
    if ((action === 'reject' || action === 'request_changes') && !reason) return;
    setBusyId(videoId);
    try {
      const res = await fetch('/api/admin/r1tube/moderation', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ videoId, action, reason: reason || null }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setError(
          body.error === 'rejection_reason_required'
            ? t('admin.r1tube.reason')
            : t('admin.r1tube.actionFailed')
        );
      } else {
        await load();
      }
    } finally {
      setBusyId(null);
    }
  };

  const savePolicy = async () => {
    if (policyBusy) return;
    setPolicyBusy(true);
    setPolicyError('');
    try {
      const res = await fetch('/api/admin/r1tube/policy', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          rateCentsPer1000Views: Number(policyRate),
          effectiveFrom: policyFrom,
        }),
      });
      if (!res.ok) {
        const body = await res.json().catch(() => ({}));
        setPolicyError(body.error ?? t('r1tube.error.generic'));
        return;
      }
      setPolicyFrom('');
      await load();
    } catch {
      setPolicyError(t('r1tube.error.generic'));
    } finally {
      setPolicyBusy(false);
    }
  };

  const reviewEarning = async (earningId: string, action: 'approve' | 'pay' | 'void') => {
    setEarningsBusy(earningId);
    setEarningsError('');
    try {
      const res = await fetch('/api/admin/r1tube/earnings', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ earningId, action }),
      });
      if (!res.ok) {
        setEarningsError(t('admin.r1tube.earningsFailed'));
        return;
      }
      await load();
    } catch {
      setEarningsError(t('admin.r1tube.earningsFailed'));
    } finally {
      setEarningsBusy(null);
    }
  };

  const statusLabel = (status: string): string =>
    status === 'approved'
      ? t('studio.status.approved')
      : status === 'archived'
        ? t('studio.status.archived')
        : t('studio.status.pending');

  const EARNING_STATUS_KEYS: Record<string, () => string> = {
    paid: () => t('studio.earnings.statusPaid'),
    approved: () => t('studio.earnings.statusApproved'),
    pending_approval: () => t('studio.earnings.statusPending'),
    void: () => t('studio.earnings.statusVoid'),
    calculated: () => t('studio.earnings.statusCalculated'),
  };

  return (
    <div className="space-y-10">
      <R1Section label={t('admin.r1tube.title')} hint={t('admin.r1tube.queue')}>
        {loading ? (
          <R1Loading label={t('admin.r1tube.queue')} rows={3} />
        ) : error ? (
          <R1Error message={error} onRetry={() => void load()} />
        ) : items.length === 0 && archived.length === 0 ? (
          <R1Empty title={t('admin.r1tube.empty')} />
        ) : (
          <ol className="mt-1">
            {items.map((item) => (
              <li key={item.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                <div className="flex flex-wrap items-start gap-3">
                  <div className="min-w-0 flex-1">
                    <span className="block text-[14px] font-semibold text-slate-900 dark:text-white">
                      {item.title}
                      <span className="ms-2 align-middle text-[10px] font-semibold uppercase tracking-[0.12em] text-slate-500">
                        {statusLabel(item.status)}
                      </span>
                    </span>
                    <span className="mt-0.5 block text-xs text-slate-500">
                      {item.teacherName ?? item.teacherUsername ?? '—'} · {item.mediaKind} ·{' '}
                      {item.accessMode === 'paid' ? formatMad(item.priceCents) : t('studio.access.free')} ·{' '}
                      {item.subject ?? '—'}
                    </span>
                    {item.description && (
                      <span className="mt-1 block max-w-2xl text-xs leading-relaxed text-slate-400">
                        {item.description.slice(0, 280)}
                      </span>
                    )}
                  </div>

                  <div className="flex flex-wrap gap-2">
                    <Button size="sm" disabled={busyId === item.id} onClick={() => void act(item.id, 'approve')}>
                      {t('admin.r1tube.approve')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === item.id}
                      onClick={() => void act(item.id, 'publish')}
                    >
                      {t('admin.r1tube.publish')}
                    </Button>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === item.id}
                      onClick={() => void act(item.id, 'unpublish')}
                    >
                      {t('admin.r1tube.unpublish')}
                    </Button>
                  </div>
                </div>

                <div className="mt-3 flex flex-wrap items-center gap-2">
                  <Input
                    value={reasons[item.id] ?? ''}
                    onChange={(e) => setReasons((r) => ({ ...r, [item.id]: e.target.value }))}
                    placeholder={t('admin.r1tube.reason')}
                    aria-label={t('admin.r1tube.reason')}
                    className="h-9 max-w-md flex-1 text-xs"
                  />
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === item.id || !(reasons[item.id] ?? '').trim()}
                    onClick={() => void act(item.id, 'reject')}
                  >
                    {t('admin.r1tube.reject')}
                  </Button>
                  <Button
                    size="sm"
                    variant="outline"
                    disabled={busyId === item.id || !(reasons[item.id] ?? '').trim()}
                    onClick={() => void act(item.id, 'request_changes')}
                  >
                    {t('admin.r1tube.requestChanges')}
                  </Button>
                  <Button
                    size="sm"
                    variant="ghost"
                    disabled={busyId === item.id}
                    onClick={() => void act(item.id, 'archive')}
                  >
                    {t('admin.r1tube.archive')}
                  </Button>
                  {busyId === item.id && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                </div>
              </li>
            ))}
          </ol>
        )}

        {!loading && archived.length > 0 && (
          <div className="mt-6">
            <button
              type="button"
              onClick={() => setShowArchived((s) => !s)}
              aria-expanded={showArchived}
              className="text-xs font-medium text-slate-500 underline-offset-2 hover:underline focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-slate-900 dark:focus-visible:ring-slate-100"
            >
              {t('studio.status.archived')} ({formatNumber(archived.length)})
            </button>
            {showArchived && (
              <ol className="mt-2">
                {archived.map((item) => (
                  <li key={item.id} className="flex flex-wrap items-center gap-3 border-t border-slate-200 py-3 dark:border-slate-800">
                    <div className="min-w-0 flex-1">
                      <span className="block truncate text-[13px] font-medium text-slate-700 dark:text-slate-300">
                        {item.title}
                      </span>
                      <span className="block text-xs text-slate-400">
                        {item.teacherName ?? item.teacherUsername ?? '—'}
                      </span>
                    </div>
                    <Button
                      size="sm"
                      variant="secondary"
                      disabled={busyId === item.id}
                      onClick={() => void act(item.id, 'restore')}
                    >
                      {t('admin.r1tube.restore')}
                    </Button>
                  </li>
                ))}
              </ol>
            )}
          </div>
        )}
      </R1Section>

      <R1Section label={t('admin.r1tube.policy')}>
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <div className="flex flex-wrap items-end gap-3">
            <label>
              <span className="mb-1 block text-xs font-medium text-slate-500">
                {t('admin.r1tube.policyRate')}
              </span>
              <Input
                value={policyRate}
                onChange={(e) => setPolicyRate(e.target.value)}
                inputMode="numeric"
                className="h-10 w-40"
              />
            </label>
            <label>
              <span className="mb-1 block text-xs font-medium text-slate-500">
                {t('admin.r1tube.policyFrom')}
              </span>
              <Input
                value={policyFrom}
                onChange={(e) => setPolicyFrom(e.target.value)}
                placeholder="YYYY-MM-DD"
                className="h-10 w-40"
              />
            </label>
            <Button onClick={() => void savePolicy()} disabled={policyBusy || !policyFrom} className="h-10">
              {policyBusy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> : null}
              {t('admin.r1tube.policySave')}
            </Button>
          </div>
          {policyError && (
            <p className="mt-2 text-xs text-red-600 dark:text-red-400" role="alert">
              {policyError}
            </p>
          )}
          {policies.length > 0 && (
            <ul className="mt-4 space-y-1.5 text-xs text-slate-500">
              {policies.slice(0, 6).map((p) => (
                <li key={p.id} className="border-t border-slate-200 pt-1.5 tabular-nums dark:border-slate-800">
                  {formatMad(p.rate_cents_per_1000_views)}
                  {t('admin.r1tube.policyRateUnit')} ·{' '}
                  {t('admin.r1tube.policyWindowFrom', { date: p.effective_from })}
                  {p.effective_to ? ` → ${p.effective_to}` : ` → ${t('admin.r1tube.policyOpen')}`}
                </li>
              ))}
            </ul>
          )}
        </div>
      </R1Section>

      <R1Section label={t('admin.r1tube.earnings')}>
        {earningsError && (
          <p className="mb-2 text-xs text-red-600 dark:text-red-400" role="alert">
            {earningsError}
          </p>
        )}
        {earnings.length === 0 ? (
          <R1Empty title={t('studio.earnings.empty')} />
        ) : (
          <div className="overflow-x-auto border-t-2 border-slate-900 pt-4 dark:border-slate-100">
            <table className="w-full text-left text-xs">
              <thead className="text-[10px] uppercase tracking-[0.12em] text-slate-400">
                <tr>
                  <th className="py-2 pe-4">{t('studio.earnings.period')}</th>
                  <th className="py-2 pe-4">{t('studio.earnings.rate')}</th>
                  <th className="py-2 pe-4">{t('studio.earnings.views')}</th>
                  <th className="py-2 pe-4">{t('studio.earnings.amount')}</th>
                  <th className="py-2">{t('studio.earnings.status')}</th>
                </tr>
              </thead>
              <tbody className="tabular-nums">
                {earnings.map((e) => (
                  <tr key={e.id} className="border-t border-slate-200 dark:border-slate-800">
                    <td className="py-2.5 pe-4">
                      {e.teacherName ?? e.teacher_id.slice(0, 8)} · {e.period_start} → {e.period_end}
                    </td>
                    <td className="py-2.5 pe-4">{formatMad(e.rate_cents_per_1000_views)}</td>
                    <td className="py-2.5 pe-4">{formatNumber(e.eligible_views)}</td>
                    <td className="py-2.5 pe-4 font-semibold">{formatMad(e.amount_cents)}</td>
                    <td className="py-2.5">
                      <span className="me-2 uppercase tracking-[0.1em]">
                        {EARNING_STATUS_KEYS[e.status]?.() ?? e.status}
                      </span>
                      {e.status !== 'void' && (
                        <span className="inline-flex gap-1">
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            disabled={earningsBusy === e.id}
                            onClick={() => void reviewEarning(e.id, 'approve')}
                          >
                            {t('admin.r1tube.earningsApprove')}
                          </Button>
                          <Button
                            size="sm"
                            variant="outline"
                            className="h-6 px-2 text-[10px]"
                            disabled={earningsBusy === e.id}
                            onClick={() => void reviewEarning(e.id, 'pay')}
                          >
                            {t('admin.r1tube.earningsPay')}
                          </Button>
                          <Button
                            size="sm"
                            variant="ghost"
                            className="h-6 px-2 text-[10px]"
                            disabled={earningsBusy === e.id}
                            onClick={() => void reviewEarning(e.id, 'void')}
                          >
                            {t('admin.r1tube.earningsVoid')}
                          </Button>
                        </span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </R1Section>
    </div>
  );
}
