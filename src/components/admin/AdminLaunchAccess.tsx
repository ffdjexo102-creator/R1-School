'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Section, R1Error, R1Loading, R1Empty } from '@/components/r1/R1';
import { R1Field, R1Checkbox, R1Switch } from '@/components/r1/R1Forms';
import { Loader2 } from 'lucide-react';
import { PLANS, type PlanId } from '@/lib/plans/config';
import { deriveLaunchStatus, formatRemaining } from '@/lib/launch-access/status';
import type { LaunchAccessState, LaunchAccessStatus } from '@/lib/launch-access/types';

/**
 * Admin Launch Access panel.
 *
 * There is deliberately NO client-side authorization here: every request hits
 * `/api/admin/launch-access`, which re-checks `requireAdmin()` server-side
 * underneath the `is_admin()` RLS policies. This panel only edits a form and
 * shows what the server reports — status, remaining time and the active-user
 * count are all derived from the stored row plus the server clock, never
 * guessed locally.
 */

interface AuditEntry {
  id: string;
  enabled: boolean;
  startAt: string;
  endAt: string;
  planIds: PlanId[];
  changedBy: string | null;
  changedAt: string;
}

interface ViewState {
  launchAccess: LaunchAccessState;
  activeUsers: number | null;
  audit: AuditEntry[];
}

const STATUS_STYLES: Record<LaunchAccessStatus, string> = {
  active: 'border-emerald-300 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300',
  scheduled: 'border-blue-300 text-blue-700 dark:border-blue-900 dark:text-blue-300',
  expired: 'border-amber-300 text-amber-700 dark:border-amber-900 dark:text-amber-300',
  disabled: 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400',
};

const STATUS_LABEL: Record<LaunchAccessStatus, string> = {
  active: 'Active',
  scheduled: 'Scheduled',
  expired: 'Expired',
  disabled: 'Disabled',
};

const PAID_PLANS: PlanId[] = ['MAX', 'X-MAX', 'ULTRA MAX'];

/** ISO timestamp -> value for <input type="datetime-local">, in local time. */
function toLocalInput(iso: string): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

/** datetime-local value -> ISO. Returns null when unusable. */
function fromLocalInput(value: string): string | null {
  if (!value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

/**
 * Same instant, to the minute. Comparing the raw strings is wrong: the stored
 * value arrives as `...T13:18:00+00:00` while `fromLocalInput` produces
 * `...T13:18:00.000Z`, and `datetime-local` keeps no seconds — so a naive
 * string compare reports every freshly loaded window as unsaved changes.
 */
export function sameMinuteInstant(localValue: string | null, savedIso: string): boolean {
  const a = localValue ? Date.parse(localValue) : NaN;
  const b = Date.parse(savedIso);
  if (Number.isNaN(a) || Number.isNaN(b)) return false;
  return Math.floor(a / 60000) === Math.floor(b / 60000);
}

function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '—';
  return d.toLocaleString(undefined, {
    year: 'numeric',
    month: 'short',
    day: '2-digit',
    hour: '2-digit',
    minute: '2-digit',
  });
}

interface FormState {
  enabled: boolean;
  startAt: string;
  endAt: string;
  planIds: PlanId[];
}

export default function AdminLaunchAccess() {
  const [view, setView] = useState<ViewState | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [form, setForm] = useState<FormState | null>(null);
  const [serverNow, setServerNow] = useState<number>(Date.now());

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/launch-access', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || `Failed to load launch access (${res.status})`);
      const state = j.launchAccess as LaunchAccessState;
      setView({ launchAccess: state, activeUsers: j.activeUsers ?? null, audit: j.audit ?? [] });
      const serverMs = Date.parse(state.now) || Date.now();
      setServerNow(serverMs);
      setTimeOrigin({ server: serverMs, browser: Date.now() });
      setForm({
        enabled: state.enabled,
        startAt: toLocalInput(state.startAt),
        endAt: toLocalInput(state.endAt),
        planIds: state.planIds,
      });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load launch access.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  // Server clock for this page load + how long ago it was taken, so the
  // countdown tracks the SERVER's clock rather than the browser's.
  const [timeOrigin, setTimeOrigin] = useState<{ server: number; browser: number } | null>(null);
  const [tick, setTick] = useState(0);

  const status = useMemo<LaunchAccessStatus | null>(() => {
    if (!view || !form) return null;
    return deriveLaunchStatus(
      {
        enabled: form.enabled,
        startAt: fromLocalInput(form.startAt) ?? view.launchAccess.startAt,
        endAt: fromLocalInput(form.endAt) ?? view.launchAccess.endAt,
      },
      new Date(serverNowMs())
    );
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, form, tick]);

  const isLive = view?.launchAccess.status === 'active';
  useEffect(() => {
    if (!isLive) return;
    const id = setInterval(() => setTick((t) => t + 1), 1000);
    return () => clearInterval(id);
  }, [isLive]);

  function serverNowMs(): number {
    if (!timeOrigin) return serverNow;
    return timeOrigin.server + (Date.now() - timeOrigin.browser);
  }

  const remainingSeconds = useMemo(() => {
    if (!view || view.launchAccess.status !== 'active') return 0;
    const end = Date.parse(view.launchAccess.endAt);
    if (Number.isNaN(end)) return 0;
    return Math.max(0, Math.floor((end - serverNowMs()) / 1000));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [view, tick, timeOrigin]);

  const dirty = useMemo(() => {
    if (!view || !form) return false;
    const saved = view.launchAccess;
    return (
      form.enabled !== saved.enabled ||
      !sameMinuteInstant(fromLocalInput(form.startAt), saved.startAt) ||
      !sameMinuteInstant(fromLocalInput(form.endAt), saved.endAt) ||
      form.planIds.join('|') !== saved.planIds.join('|')
    );
  }, [view, form]);

  const flash = useCallback((message: string) => {
    setSuccess(message);
    setTimeout(() => setSuccess(''), 4000);
  }, []);

  const toggleEnabled = (next: boolean) => {
    if (!form) return;
    const question = next
      ? 'Enable Global Free Launch Access now?\n\nUsers will be able to activate the selected plans for 0 MAD with no payment method until the end date.'
      : 'Disable Global Free Launch Access?\n\nExisting launch entitlements keep their own expiry and are NOT revoked.';
    if (!window.confirm(question)) return;
    setForm({ ...form, enabled: next });
  };

  const togglePlan = (plan: PlanId) => {
    if (!form) return;
    setForm({
      ...form,
      planIds: form.planIds.includes(plan)
        ? form.planIds.filter((p) => p !== plan)
        : [...form.planIds, plan],
    });
  };

  const handleSave = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form) return;
    setFormError('');
    setSaving(true);
    try {
      const payload: Record<string, unknown> = {
        enabled: form.enabled,
        startAt: fromLocalInput(form.startAt),
        endAt: fromLocalInput(form.endAt),
        planIds: form.planIds,
      };
      if (!payload.startAt || !payload.endAt) {
        throw new Error('Both a start and an end date/time are required.');
      }

      const res = await fetch('/api/admin/launch-access', {
        method: 'PUT',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const details = Array.isArray(j.details)
          ? j.details.map((d: any) => `${d.field}: ${d.message}`).join(' · ')
          : '';
        throw new Error(j.error || details || 'Failed to save launch access.');
      }

      const state = j.launchAccess as LaunchAccessState;
      setView({ launchAccess: state, activeUsers: j.activeUsers ?? null, audit: j.audit ?? [] });
      const serverMs = Date.parse(state.now) || Date.now();
      setServerNow(serverMs);
      setTimeOrigin({ server: serverMs, browser: Date.now() });
      setForm({
        enabled: state.enabled,
        startAt: toLocalInput(state.startAt),
        endAt: toLocalInput(state.endAt),
        planIds: state.planIds,
      });
      flash(state.active ? 'Launch Access enabled.' : 'Launch Access saved.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Failed to save launch access.');
    } finally {
      setSaving(false);
    }
  };

  if (loading) return <R1Loading label="Loading launch access" rows={3} />;
  if (error) return <R1Error message={error} onRetry={() => { setLoading(true); load(); }} />;
  if (!view || !form || !status) {
    return <R1Empty title="Launch Access unavailable" body="The launch access schema has not been deployed yet." />;
  }

  const saved = view.launchAccess;

  return (
    <div className="space-y-6">
      <R1Section
        label="Launch Access"
        hint="Global free access to paid plans"
        action={
          <span
            className={`inline-flex items-center rounded-full border px-2.5 py-0.5 text-[11px] font-bold uppercase tracking-[0.12em] ${STATUS_STYLES[saved.status]}`}
          >
            {STATUS_LABEL[saved.status]}
          </span>
        }
      >
        <div className="border-t border-slate-200 pt-4 dark:border-slate-800">
          <div className="flex flex-wrap items-start justify-between gap-4">
            <div className="space-y-1">
              <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400">
                {saved.status === 'active'
                  ? 'Live now — included plans activate for 0 MAD, no card required.'
                  : saved.status === 'scheduled'
                    ? `Scheduled to open ${formatDateTime(saved.startAt)}.`
                    : saved.status === 'expired'
                      ? `Closed ${formatDateTime(saved.endAt)} — paid plans require payment again.`
                      : 'Off — normal pricing and payment apply to every plan.'}
              </p>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Window: {formatDateTime(saved.startAt)} → {formatDateTime(saved.endAt)}
              </p>
              {saved.status === 'active' && (
                <p className="text-xs font-semibold tabular-nums text-slate-700 dark:text-slate-300">
                  {formatRemaining(remainingSeconds)} remaining
                </p>
              )}
            </div>

            <div className="text-right">
              <p className="text-[26px] font-bold leading-7 tracking-tight tabular-nums text-slate-900 dark:text-white">
                {view.activeUsers === null ? '—' : view.activeUsers.toLocaleString('en-US')}
              </p>
              <p className="text-[11px] uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
                users on launch access
              </p>
            </div>
          </div>

          <form onSubmit={handleSave} className="mt-5 space-y-4">
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-lg border border-slate-200 bg-white p-3 dark:border-slate-800 dark:bg-slate-900/40">
              <div>
                <p className="text-[13px] font-semibold text-slate-900 dark:text-white">
                  Global Free Access
                </p>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Overrides payment only while the window below is open.
                </p>
              </div>
              <R1Switch
                checked={form.enabled}
                onCheckedChange={toggleEnabled}
                ariaLabel="Enable global free launch access"
                label={form.enabled ? 'Enabled' : 'Disabled'}
              />
            </div>

            <div className="grid gap-4 sm:grid-cols-2">
              <R1Field label="Start date & time" htmlFor="launch-start" required>
                <Input
                  id="launch-start"
                  type="datetime-local"
                  value={form.startAt}
                  onChange={(e) => setForm({ ...form, startAt: e.target.value })}
                />
              </R1Field>
              <R1Field label="End date & time" htmlFor="launch-end" required>
                <Input
                  id="launch-end"
                  type="datetime-local"
                  value={form.endAt}
                  onChange={(e) => setForm({ ...form, endAt: e.target.value })}
                />
              </R1Field>
            </div>

            <fieldset>
              <legend className="mb-1.5 block text-xs font-semibold text-slate-700 dark:text-slate-300">
                Included plans
              </legend>
              <div className="flex flex-wrap gap-x-5 gap-y-2">
                {PAID_PLANS.map((plan) => (
                  <R1Checkbox
                    key={plan}
                    id={`launch-plan-${plan}`}
                    label={`${PLANS[plan].displayName} — ${PLANS[plan].monthlyCents / 100} DH/mo`}
                    checked={form.planIds.includes(plan)}
                    onChange={() => togglePlan(plan)}
                  />
                ))}
              </div>
            </fieldset>

            {formError && <R1Error message={formError} />}

            <div className="flex flex-wrap items-center gap-3">
              <Button type="submit" disabled={saving || !dirty}>
                {saving && <Loader2 className="mr-2 h-4 w-4 animate-spin" aria-hidden />}
                Save launch access
              </Button>
              <Button type="button" variant="outline" disabled={saving || !dirty} onClick={() => {
                setForm({
                  enabled: saved.enabled,
                  startAt: toLocalInput(saved.startAt),
                  endAt: toLocalInput(saved.endAt),
                  planIds: saved.planIds,
                });
                setFormError('');
              }}>
                Discard changes
              </Button>
              {dirty && (
                <span className="text-xs font-medium text-amber-700 dark:text-amber-400">
                  Unsaved changes
                </span>
              )}
              {success && (
                <span role="status" className="text-xs font-medium text-emerald-700 dark:text-emerald-400">
                  {success}
                </span>
              )}
            </div>
          </form>
        </div>
      </R1Section>

      <R1Section label="Change log" hint="Who enabled, disabled or reconfigured">
        {view.audit.length === 0 ? (
          <R1Empty title="No changes recorded" body="Every save appends an audit entry with the admin who made it." />
        ) : (
          <ul className="border-t border-slate-200 dark:border-slate-800">
            {view.audit.map((entry) => (
              <li
                key={entry.id}
                className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-1 border-b border-slate-100 py-2.5 text-[13px] dark:border-slate-800/70"
              >
                <span className="font-medium text-slate-800 dark:text-slate-200">
                  {entry.enabled ? 'Enabled' : 'Disabled'} ·{' '}
                  {entry.planIds.map((p) => PLANS[p]?.displayName ?? p).join(', ') || '—'}
                </span>
                <span className="tabular-nums text-slate-500 dark:text-slate-400">
                  {formatDateTime(entry.changedAt)}
                </span>
                <span className="w-full text-xs text-slate-400 dark:text-slate-500">
                  {formatDateTime(entry.startAt)} → {formatDateTime(entry.endAt)}
                  {entry.changedBy ? ` · by ${entry.changedBy.slice(0, 8)}` : ''}
                </span>
              </li>
            ))}
          </ul>
        )}
      </R1Section>
    </div>
  );
}
