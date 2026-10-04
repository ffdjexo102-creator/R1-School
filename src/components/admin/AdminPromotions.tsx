'use client';

import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { R1Section, R1Empty, R1Loading, R1Error, R1Index, R1Meter } from '@/components/r1/R1';
import { R1Field, R1Checkbox, R1Switch, R1Textarea } from '@/components/r1/R1Forms';
import { Loader2, Plus, Pencil, Trash2 } from 'lucide-react';
import { PLAN_IDS, PLANS, formatPrice, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { describeDiscount, listDiscountTypes } from '@/lib/promotions/discounts';
import {
  deriveAnalytics,
  PROMOTION_STATUSES,
  type PromotionStatus,
} from '@/lib/promotions/status';
import type { Promotion, PromotionAnalytics, PromotionTotals } from '@/lib/promotions/types';

/**
 * Admin promotion management.
 *
 * There is deliberately NO client-side authorization here. This component is
 * reachable only from the `/admin` tab (already gated by `getServerRoles()`
 * and the middleware), and every action it performs hits an API route that
 * re-checks `requireAdmin()` server-side with the RLS `is_admin()` policies
 * underneath. Removing this tab from the UI would not grant anyone anything.
 *
 * Status, remaining redemptions and percentages used are derived from the row
 * plus server-aggregated redemption counts (`deriveAnalytics`) — nothing on
 * screen is a stored guess, and no figure is invented locally.
 */

interface FormState {
  name: string;
  code: string;
  description: string;
  discountType: string;
  discountValue: string;
  eligiblePlans: PlanId[];
  maxRedemptions: string;
  perUserLimit: string;
  startsAt: string;
  endsAt: string;
  isActive: boolean;
}

const BILLING_PERIODS: BillingPeriod[] = ['monthly', '3months', 'yearly'];

const STATUS_STYLES: Record<PromotionStatus, string> = {
  draft: 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400',
  scheduled: 'border-blue-300 text-blue-700 dark:border-blue-900 dark:text-blue-300',
  active: 'border-emerald-300 text-emerald-700 dark:border-emerald-900 dark:text-emerald-300',
  expired: 'border-amber-300 text-amber-700 dark:border-amber-900 dark:text-amber-300',
  exhausted: 'border-orange-400 text-orange-700 dark:border-orange-900 dark:text-orange-300',
  disabled: 'border-slate-300 text-slate-500 dark:border-slate-700 dark:text-slate-400',
};

/** ISO timestamp -> value for <input type="datetime-local">, in local time. */
function toLocalInput(iso: string | null): string {
  if (!iso) return '';
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return '';
  const pad = (n: number) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(
    d.getMinutes()
  )}`;
}

/** datetime-local value -> ISO. Empty string -> null (meaning "no end date"). */
function fromLocalInput(value: string): string | null {
  if (!value.trim()) return null;
  const d = new Date(value);
  return Number.isNaN(d.getTime()) ? null : d.toISOString();
}

function formatDateTime(iso: string | null): string {
  if (!iso) return '—';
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

function emptyForm(): FormState {
  return {
    name: '',
    code: '',
    description: '',
    discountType: 'percentage',
    discountValue: '20',
    eligiblePlans: ['MAX', 'X-MAX'],
    maxRedemptions: '',
    perUserLimit: '1',
    startsAt: toLocalInput(new Date().toISOString()),
    endsAt: '',
    isActive: false,
  };
}

/** The subset of a promotion row the edit form reads. */
type PromotionFormSource = Pick<
  Promotion,
  | 'name'
  | 'code'
  | 'description'
  | 'discount_type'
  | 'discount_value'
  | 'eligible_plans'
  | 'max_redemptions'
  | 'per_user_limit'
  | 'starts_at'
  | 'ends_at'
  | 'is_active'
>;

/** The subset needed to activate/deactivate or delete a row. */
type PromotionRowRef = Pick<Promotion, 'id' | 'name' | 'code' | 'is_active'>;

function formFromRow(row: PromotionFormSource): FormState {
  return {
    name: row.name,
    code: row.code,
    description: row.description ?? '',
    discountType: row.discount_type,
    discountValue: String(row.discount_value),
    eligiblePlans: row.eligible_plans ?? [],
    maxRedemptions: row.max_redemptions === null ? '' : String(row.max_redemptions),
    perUserLimit: String(row.per_user_limit ?? 1),
    startsAt: toLocalInput(row.starts_at),
    endsAt: toLocalInput(row.ends_at),
    isActive: row.is_active,
  };
}

export default function AdminPromotions() {
  const [rows, setRows] = useState<PromotionAnalytics[]>([]);
  const [totals, setTotals] = useState<PromotionTotals | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');

  const [showForm, setShowForm] = useState(false);
  const [editing, setEditing] = useState<Promotion | null>(null);
  const [form, setForm] = useState<FormState>(emptyForm);
  const [submitting, setSubmitting] = useState(false);
  const [formError, setFormError] = useState('');
  const [busyId, setBusyId] = useState('');

  const load = useCallback(async () => {
    setError('');
    try {
      const res = await fetch('/api/admin/promotions', { cache: 'no-store' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        throw new Error(j.error || `Failed to load promotions (${res.status})`);
      }
      setRows(Array.isArray(j.promotions) ? j.promotions : []);
      setTotals(j.totals ?? null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Failed to load promotions.');
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    load();
  }, [load]);

  const derived = useMemo(() => rows.map((row) => ({ row, view: deriveAnalytics(row) })), [rows]);

  const flash = useCallback((message: string) => {
    setSuccess(message);
    setTimeout(() => setSuccess(''), 3000);
  }, []);

  const openAdd = () => {
    setEditing(null);
    setForm(emptyForm());
    setFormError('');
    setShowForm(true);
  };

  const openEdit = (row: PromotionAnalytics) => {
    setEditing(row as unknown as Promotion);
    setForm(formFromRow(row));
    setFormError('');
    setShowForm(true);
  };

  const closeForm = () => {
    setShowForm(false);
    setEditing(null);
    setFormError('');
  };

  const togglePlan = (plan: PlanId) => {
    setForm((f) => ({
      ...f,
      eligiblePlans: f.eligiblePlans.includes(plan)
        ? f.eligiblePlans.filter((p) => p !== plan)
        : [...f.eligiblePlans, plan],
    }));
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setFormError('');
    setSubmitting(true);
    try {
      const payload: Record<string, unknown> = {
        name: form.name.trim(),
        code: form.code.trim().toUpperCase().replace(/\s+/g, ''),
        description: form.description.trim() || null,
        discountType: form.discountType,
        // Sent as a raw string; the server parses and range-checks it. The
        // browser's opinion is irrelevant — the API re-validates.
        discountValue: form.discountValue.trim(),
        eligiblePlans: form.eligiblePlans,
        maxRedemptions: form.maxRedemptions.trim() === '' ? null : form.maxRedemptions.trim(),
        perUserLimit: form.perUserLimit.trim() === '' ? 1 : form.perUserLimit.trim(),
        startsAt: fromLocalInput(form.startsAt),
        endsAt: fromLocalInput(form.endsAt),
        isActive: form.isActive,
      };

      const url = editing ? `/api/admin/promotions/${editing.id}` : '/api/admin/promotions';
      const method = editing ? 'PATCH' : 'POST';
      const res = await fetch(url, {
        method,
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) {
        const details = Array.isArray(j.details)
          ? `: ${j.details.map((d: { message: string }) => d.message).join(', ')}`
          : '';
        throw new Error((j.error || 'Failed to save') + details);
      }
      closeForm();
      await load();
      flash(editing ? 'Promotion updated.' : 'Promotion created.');
    } catch (err) {
      setFormError(err instanceof Error ? err.message : 'Save failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const toggleActive = async (row: PromotionRowRef) => {
    setBusyId(row.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/promotions/${row.id}`, {
        method: 'PATCH',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ isActive: !row.is_active }),
      });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Failed to update');
      await load();
      flash(`${row.code} ${row.is_active ? 'disabled' : 'activated'}.`);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Update failed.');
    } finally {
      setBusyId('');
    }
  };

  const handleDelete = async (row: PromotionRowRef) => {
    if (
      !confirm(
        `Delete promotion "${row.name}" (${row.code})? Promotions with redemptions cannot be deleted — deactivate them instead.`
      )
    ) {
      return;
    }
    setBusyId(row.id);
    setError('');
    try {
      const res = await fetch(`/api/admin/promotions/${row.id}`, { method: 'DELETE' });
      const j = await res.json().catch(() => ({}));
      if (!res.ok) throw new Error(j.error || 'Failed to delete');
      await load();
      flash('Promotion deleted.');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Delete failed.');
    } finally {
      setBusyId('');
    }
  };

  if (loading) {
    return <R1Loading label="Loading promotions" rows={3} />;
  }

  const discountTypes = listDiscountTypes();
  const activeCount = derived.filter((d) => d.view.status === 'active').length;

  return (
    <div className="space-y-8">
      {/* Overview — all figures server-derived */}
      <R1Section label="Overview" hint={`${activeCount} active`}>
        <div className="mt-1 grid grid-cols-2 gap-x-6 gap-y-4 border-t border-slate-200 pt-4 sm:grid-cols-3 lg:grid-cols-5 dark:border-slate-800">
          <Stat label="Promotions" value={String(totals?.promotionCount ?? 0)} />
          <Stat label="Redemptions" value={String(totals?.redemptionCount ?? 0)} />
          <Stat label="Revenue (undiscounted)" value={formatPrice(totals?.originalRevenueCents ?? 0)} />
          <Stat label="Amount discounted" value={formatPrice(totals?.amountDiscountedCents ?? 0)} />
          <Stat label="Revenue (collected)" value={formatPrice(totals?.discountedRevenueCents ?? 0)} />
        </div>
        <p className="mt-3 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">
          Revenue figures are summed from recorded redemptions, not estimated. A promotion that has not been
          redeemed shows zero.
        </p>
      </R1Section>

      <R1Section
        label="Promotions"
        hint={`${rows.length} total`}
        action={
          <Button onClick={openAdd} size="sm" className="gap-1.5 text-xs">
            <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add promotion
          </Button>
        }
      >
        <p className="mt-2 text-xs leading-relaxed text-slate-500 dark:text-slate-400">
          Admin-only. The code is an opaque lookup key — the redemption limit is the separate{' '}
          <span className="font-medium text-slate-600 dark:text-slate-300">Maximum redemptions</span> field, so a
          code ending in <span className="tabular-nums">150</span> does not imply 150 uses.
        </p>

        {error && <R1Error message={error} />}
        {success && (
          <p
            className="mt-3 border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300"
            role="status"
          >
            {success}
          </p>
        )}

        {rows.length === 0 ? (
          <R1Empty
            title="No promotions yet."
            body="Create a promotion code to grant students a plan discount. A 100% discount activates the plan immediately with no payment method required."
            action={
              <Button onClick={openAdd} size="sm" variant="outline" className="gap-1.5 text-xs">
                <Plus className="h-3.5 w-3.5" aria-hidden="true" /> Add promotion
              </Button>
            }
          />
        ) : (
          <ol className="mt-1">
            {derived.map(({ row, view }, i) => {
              const unlimited = row.max_redemptions === null;
              const plans = (row.eligible_plans ?? []) as PlanId[];
              return (
                <li key={row.id} className="border-t border-slate-200 py-4 last:border-b dark:border-slate-800">
                  <div className="flex items-start gap-4">
                    <R1Index n={i + 1} />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">
                          {row.name}
                        </p>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-semibold uppercase tracking-wide ${STATUS_STYLES[view.status]}`}
                        >
                          {view.status}
                        </span>
                      </div>

                      <p className="mt-1 text-xs text-slate-500" dir="ltr">
                        <span className="font-mono font-medium tracking-wide text-slate-700 dark:text-slate-200">
                          {row.code}
                        </span>
                        <span className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                        <span className="tabular-nums">
                          {describeDiscount(row.discount_type, Number(row.discount_value))}
                        </span>
                        <span className="mx-2 text-slate-300 dark:text-slate-600">·</span>
                        <span>{plans.map((p) => PLANS[p]?.displayName ?? p).join(', ')}</span>
                      </p>

                      {row.description && (
                        <p className="mt-1 text-[12px] leading-relaxed text-slate-500 dark:text-slate-400">
                          {row.description}
                        </p>
                      )}

                      <dl className="mt-2 grid grid-cols-2 gap-x-4 gap-y-1 text-[11px] text-slate-500 sm:grid-cols-4 dark:text-slate-400">
                        <Field label="Redeemed" value={`${row.applied_redemptions ?? 0} / ${unlimited ? '∞' : row.max_redemptions}`} />
                        <Field
                          label="Remaining"
                          value={unlimited ? 'Unlimited' : String(view.remainingRedemptions ?? 0)}
                        />
                        <Field label="Per user" value={`${row.per_user_limit ?? 1}×`} />
                        <Field label="Used" value={view.usedPercentage === null ? '—' : `${view.usedPercentage}%`} />
                      </dl>

                      <div className="mt-2 flex flex-wrap items-center gap-x-4 gap-y-1 text-[11px] tabular-nums text-slate-400">
                        <span>Starts {formatDateTime(row.starts_at)}</span>
                        <span>Ends {row.ends_at ? formatDateTime(row.ends_at) : 'No expiry'}</span>
                      </div>

                      {!unlimited && view.usedPercentage !== null && (
                        <div className="mt-2 max-w-xs">
                          <R1Meter value={view.usedPercentage} label="Usage" detail={`${view.usedPercentage}%`} />
                        </div>
                      )}

                      {view.totalRedemptions > 0 && (
                        <p className="mt-2 text-[11px] tabular-nums text-slate-400">
                          Saved {formatPrice(view.amountDiscountedCents)} across {view.totalRedemptions}{' '}
                          redemption{view.totalRedemptions === 1 ? '' : 's'} (avg{' '}
                          {formatPrice(view.averageDiscountCents)})
                        </p>
                      )}
                    </div>

                    <div className="flex shrink-0 items-center gap-1">
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-slate-700"
                        onClick={() => openEdit(row)}
                        aria-label={`Edit ${row.name}`}
                        disabled={busyId === row.id}
                      >
                        <Pencil className="h-3.5 w-3.5" />
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        className="h-8 w-8 p-0 text-slate-400 hover:text-red-600"
                        onClick={() => handleDelete(row)}
                        aria-label={`Delete ${row.name}`}
                        disabled={busyId === row.id}
                      >
                        {busyId === row.id ? (
                          <Loader2 className="h-3.5 w-3.5 animate-spin" />
                        ) : (
                          <Trash2 className="h-3.5 w-3.5" />
                        )}
                      </Button>
                    </div>
                  </div>

                  <div className="mt-2 flex items-center gap-2 pl-11">
                    <R1Switch
                      checked={row.is_active}
                      onCheckedChange={() => toggleActive(row)}
                      label={row.is_active ? 'Active' : 'Inactive'}
                      ariaLabel={`Toggle ${row.code}`}
                    />
                  </div>
                </li>
              );
            })}
          </ol>
        )}
      </R1Section>

      {showForm && (
        <div className="fixed inset-0 z-50 flex items-start justify-center overflow-y-auto p-4 sm:items-center">
          <div className="absolute inset-0 bg-slate-900/60" onClick={closeForm} aria-hidden />
          <div className="relative my-8 max-h-none w-full max-w-lg overflow-visible rounded-lg border border-slate-200 bg-white p-6 sm:max-h-[90vh] sm:my-0 sm:overflow-auto dark:border-slate-800 dark:bg-slate-900">
            <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-400">Promotions</p>
            <h2 className="r1-display mt-1 text-[22px] text-slate-900 dark:text-white">
              {editing ? 'Edit promotion' : 'New promotion'}
            </h2>
            <div className="mt-4 space-y-[3px]" aria-hidden="true">
              <div className="r1-rule" />
              <div className="r1-rule-sub" />
            </div>

            <form onSubmit={handleSubmit} className="mt-5 space-y-4">
              <R1Field label="Name *" htmlFor="promo-name">
                <Input
                  id="promo-name"
                  placeholder="Alpha Connect"
                  value={form.name}
                  onChange={(e) => setForm({ ...form, name: e.target.value })}
                  required
                  maxLength={120}
                />
              </R1Field>

              <R1Field
                label="Code *"
                htmlFor="promo-code"
                hint="Letters, numbers, hyphens and underscores. The code is only a lookup key — it never sets the usage limit."
              >
                <Input
                  id="promo-code"
                  placeholder="ALPHACONNECT150"
                  value={form.code}
                  onChange={(e) => setForm({ ...form, code: e.target.value })}
                  required
                  maxLength={32}
                  className="font-mono text-xs uppercase tracking-wide"
                  dir="ltr"
                  autoComplete="off"
                  spellCheck={false}
                />
              </R1Field>

              <R1Field label="Description" htmlFor="promo-description">
                <R1Textarea
                  id="promo-description"
                  placeholder="Partner launch offer."
                  value={form.description}
                  onChange={(e) => setForm({ ...form, description: e.target.value })}
                  maxLength={500}
                  rows={2}
                />
              </R1Field>

              <div className="grid grid-cols-2 gap-3">
                <R1Field label="Discount type *" htmlFor="promo-discount-type">
                  <Select
                    id="promo-discount-type"
                    value={form.discountType}
                    onChange={(e) => setForm({ ...form, discountType: e.target.value })}
                  >
                    {discountTypes.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </Select>
                </R1Field>

                <R1Field
                  label="Discount value *"
                  htmlFor="promo-discount-value"
                  hint={form.discountType === 'percentage' ? '1–100. 100 activates the plan with no payment.' : undefined}
                >
                  <Input
                    id="promo-discount-value"
                    type="number"
                    inputMode="decimal"
                    min={form.discountType === 'percentage' ? 1 : undefined}
                    max={form.discountType === 'percentage' ? 100 : undefined}
                    step={form.discountType === 'percentage' ? 1 : undefined}
                    value={form.discountValue}
                    onChange={(e) => setForm({ ...form, discountValue: e.target.value })}
                    required
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>
              </div>

              <fieldset>
                <legend className="block text-xs font-semibold text-slate-700 dark:text-slate-300">
                  Eligible plans
                  <span className="ms-1 text-red-600 dark:text-red-400" aria-hidden="true">
                    *
                  </span>
                </legend>
                <div className="mt-2 flex flex-wrap gap-x-5 gap-y-2">
                  {PLAN_IDS.map((plan) => (
                    <R1Checkbox
                      key={plan}
                      checked={form.eligiblePlans.includes(plan)}
                      onChange={() => togglePlan(plan)}
                      label={`${PLANS[plan].displayName} — ${formatPrice(PLANS[plan].monthlyCents)}/mo`}
                    />
                  ))}
                </div>
                <p className="mt-1.5 text-[11px] text-slate-400 dark:text-slate-500">
                  Monthly reference price. Billing period is chosen by the student at checkout.
                </p>
              </fieldset>

              <div className="grid grid-cols-2 gap-3">
                <R1Field
                  label="Max redemptions"
                  htmlFor="promo-max"
                  hint="Leave blank for unlimited. Stored separately from the code."
                >
                  <Input
                    id="promo-max"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={form.maxRedemptions}
                    onChange={(e) => setForm({ ...form, maxRedemptions: e.target.value })}
                    placeholder="Unlimited"
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>

                <R1Field
                  label="Redemptions per user"
                  htmlFor="promo-per-user"
                  hint="1 = one use per student."
                >
                  <Input
                    id="promo-per-user"
                    type="number"
                    inputMode="numeric"
                    min={1}
                    step={1}
                    value={form.perUserLimit}
                    onChange={(e) => setForm({ ...form, perUserLimit: e.target.value })}
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>
              </div>

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
                <R1Field label="Starts *" htmlFor="promo-starts">
                  <Input
                    id="promo-starts"
                    type="datetime-local"
                    value={form.startsAt}
                    onChange={(e) => setForm({ ...form, startsAt: e.target.value })}
                    required
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>

                <R1Field label="Expires" htmlFor="promo-ends" hint="Blank = no expiry.">
                  <Input
                    id="promo-ends"
                    type="datetime-local"
                    value={form.endsAt}
                    onChange={(e) => setForm({ ...form, endsAt: e.target.value })}
                    className="text-xs tabular-nums"
                    dir="ltr"
                  />
                </R1Field>
              </div>

              <R1Checkbox
                checked={form.isActive}
                onChange={(e) => setForm({ ...form, isActive: e.target.checked })}
                label="Active — students can redeem this code now"
              />

              {formError && <R1Error message={formError} />}

              <div className="flex flex-wrap items-center justify-between gap-2 pt-2">
                <p className="text-[11px] text-slate-400">
                  Valid periods: {BILLING_PERIODS.join(', ')}
                </p>
                <div className="flex gap-2">
                  <Button
                    type="button"
                    variant="ghost"
                    size="sm"
                    className="text-xs"
                    onClick={closeForm}
                    disabled={submitting}
                  >
                    Cancel
                  </Button>
                  <Button type="submit" size="sm" disabled={submitting} className="gap-1.5 text-xs">
                    {submitting && <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />}
                    {editing ? 'Save changes' : 'Create promotion'}
                  </Button>
                </div>
              </div>
            </form>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <p className="text-[11px] uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</p>
      <p className="mt-1 font-display text-[19px] leading-none tabular-nums text-slate-900 dark:text-white">
        {value}
      </p>
    </div>
  );
}

function Field({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt className="text-[10px] uppercase tracking-wide text-slate-400 dark:text-slate-500">{label}</dt>
      <dd className="tabular-nums text-slate-600 dark:text-slate-300">{value}</dd>
    </div>
  );
}

