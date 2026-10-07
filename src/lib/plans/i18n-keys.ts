// ─── Plan translation-key mapping ────────────────────────────────────────────
// Plan ids, billing-period ids and feature strings stay EXACTLY as they are in
// `lib/plans/config` — they are the data contract (ids reach the API, feature
// strings are the de-duplication key in the comparison table). This module only
// maps those stable values onto message keys, so the UI can be localized
// without touching pricing or business logic.
import type { MessageKey } from '@/lib/i18n/provider';
import { PLAN_IDS, PLANS, type BillingPeriod, type PlanId } from './config';

export function planDisplayNameKey(plan: PlanId): MessageKey {
  return `plans.name.${plan}` as MessageKey;
}

export function planPositioningKey(plan: PlanId): MessageKey {
  return `plans.position.${plan}` as MessageKey;
}

/** Per-plan feature lists, keyed by plan id + the config string's index. */
const FEATURE_KEYS: Record<PlanId, MessageKey[]> = {
  FREE: [
    'plans.feature.FREE.lessons',
    'plans.feature.FREE.community',
    'plans.feature.FREE.labs',
    'plans.feature.FREE.progress',
  ],
  MAX: [
    'plans.feature.MAX.lessons',
    'plans.feature.MAX.community',
    'plans.feature.MAX.labs',
    'plans.feature.MAX.aiTutor',
    'plans.feature.MAX.analytics',
  ],
  'X-MAX': [
    'plans.feature.X-MAX.lessons',
    'plans.feature.X-MAX.aiTutor',
    'plans.feature.X-MAX.labs',
    'plans.feature.X-MAX.support',
    'plans.feature.X-MAX.certificate',
  ],
  'ULTRA MAX': [
    'plans.feature.ULTRA MAX.lessons',
    'plans.feature.ULTRA MAX.aiTutor',
    'plans.feature.ULTRA MAX.labs',
    'plans.feature.ULTRA MAX.support',
    'plans.feature.ULTRA MAX.earlyAccess',
  ],
};

export function planFeatureKeys(plan: PlanId): MessageKey[] {
  return FEATURE_KEYS[plan];
}

/**
 * Resolve a single feature string (the comparison table's de-duplication key)
 * to its message key, by finding which plan declares it and at which index.
 * Returns null when the string is unknown, so a newly added config feature
 * degrades to showing the raw text rather than a missing-key stub.
 */
export function planFeatureLabel(feature: string): MessageKey | null {
  for (const plan of PLAN_IDS) {
    const index = PLANS[plan].features.indexOf(feature);
    if (index !== -1) return planFeatureKeys(plan)[index] ?? null;
  }
  return null;
}

/** Billing-period ids → visible label keys. */
export const PERIOD_KEYS: Record<BillingPeriod, MessageKey> = {
  monthly: 'plans.period.month',
  '3months': 'plans.period.3months',
  yearly: 'plans.period.yearly',
};

/** Long phrase used in "Price per {period}" and "Billed every {period}". */
export const PERIOD_PHRASE_KEYS: Record<BillingPeriod, MessageKey> = {
  monthly: 'plans.period.month',
  '3months': 'plans.period.3months',
  yearly: 'plans.period.yearly',
};

/** Compact suffix after a price in the comparison table. */
export const PERIOD_SHORT_KEYS: Record<BillingPeriod, MessageKey> = {
  monthly: 'plans.compare.shortMo',
  '3months': 'plans.compare.short3mo',
  yearly: 'plans.compare.shortYr',
};

/** Promotion-code receipt label for a billing period. */
export const PROMO_PERIOD_KEYS: Record<BillingPeriod, MessageKey> = {
  monthly: 'plans.promo.billing.monthly',
  '3months': 'plans.promo.billing.3months',
  yearly: 'plans.promo.billing.yearly',
};
