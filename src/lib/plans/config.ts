/**
 * Centralized R1 University Plans configuration.
 * Single source of truth for pricing, features, and plan metadata.
 * Pricing stored in integer cents (DH * 100) to avoid floating-point errors.
 */

export type PlanId = 'FREE' | 'MAX' | 'X-MAX' | 'ULTRA MAX';
export type BillingPeriod = 'monthly' | '3months' | 'yearly';

export interface PlanDefinition {
  id: PlanId;
  displayName: string;
  sortOrder: number;
  recommended: boolean;
  // Prices in cents (DH * 100)
  monthlyCents: number;
  threeMonthCents: number;
  yearlyCents: number;
  // Display helpers
  features: string[];
  limits: {
    lessonsPerMonth: number | null; // null = unlimited
    aiTutorMessagesPerDay: number | null;
    labSims: number | null;
    communityPosts: number | null;
  };
}

// Centralized plan definitions — DO NOT duplicate pricing elsewhere
export const PLANS: Record<PlanId, PlanDefinition> = {
  FREE: {
    id: 'FREE',
    displayName: 'Free',
    sortOrder: 0,
    recommended: false,
    monthlyCents: 0,
    threeMonthCents: 0,
    yearlyCents: 0,
    features: ['3 lessons per month', 'Community access', 'Basic lab simulations', 'Progress tracking'],
    limits: { lessonsPerMonth: 3, aiTutorMessagesPerDay: 5, labSims: 10, communityPosts: 5 },
  },
  MAX: {
    id: 'MAX',
    displayName: 'Max',
    sortOrder: 1,
    recommended: false,
    monthlyCents: 2000, // 20 DH
    threeMonthCents: 5820, // 58.20 DH = 20*3*0.97
    yearlyCents: 22800, // 228 DH = 20*12*0.95
    features: ['20 lessons per month', 'Unlimited community', 'All lab simulations', 'AI Tutor priority', 'Progress & analytics'],
    limits: { lessonsPerMonth: 20, aiTutorMessagesPerDay: 50, labSims: null, communityPosts: null },
  },
  'X-MAX': {
    id: 'X-MAX',
    displayName: 'X-Max',
    sortOrder: 2,
    recommended: true,
    monthlyCents: 5000, // 50 DH
    threeMonthCents: 14550, // 145.50 DH = 50*3*0.97
    yearlyCents: 57000, // 570 DH = 50*12*0.95
    features: ['50 lessons per month', 'Unlimited AI Tutor', 'All labs + advanced', 'Priority support', 'Certificate generation'],
    limits: { lessonsPerMonth: 50, aiTutorMessagesPerDay: null, labSims: null, communityPosts: null },
  },
  'ULTRA MAX': {
    id: 'ULTRA MAX',
    displayName: 'Ultra Max',
    sortOrder: 3,
    recommended: false,
    monthlyCents: 10000, // 100 DH
    threeMonthCents: 29100, // 291 DH = 100*3*0.97
    yearlyCents: 114000, // 1140 DH = 100*12*0.95
    features: ['Unlimited lessons', 'Unlimited AI Tutor', 'All labs + research tools', 'Dedicated support', 'Early access features'],
    limits: { lessonsPerMonth: null, aiTutorMessagesPerDay: null, labSims: null, communityPosts: null },
  },
};

export const PLAN_IDS: PlanId[] = ['FREE', 'MAX', 'X-MAX', 'ULTRA MAX'];

// Hierarchy for entitlement checks: higher index = higher privilege
const PLAN_RANK: Record<PlanId, number> = {
  FREE: 0,
  MAX: 1,
  'X-MAX': 2,
  'ULTRA MAX': 3,
};

export function getPlanRank(plan: PlanId): number {
  return PLAN_RANK[plan] ?? 0;
}

export function hasEntitlement(userPlan: PlanId, requiredPlan: PlanId): boolean {
  return getPlanRank(userPlan) >= getPlanRank(requiredPlan);
}

// Pricing helpers — integer arithmetic, no floating errors
export function calculateThreeMonthPrice(monthlyCents: number): number {
  // monthly * 3 * 0.97 = monthly * 291 / 100
  return Math.round((monthlyCents * 3 * 97) / 100);
}

export function calculateYearlyPrice(monthlyCents: number): number {
  // monthly * 12 * 0.95 = monthly * 1140 / 100
  return Math.round((monthlyCents * 12 * 95) / 100);
}

export function getPriceForPeriod(plan: PlanDefinition, period: BillingPeriod): number {
  switch (period) {
    case 'monthly':
      return plan.monthlyCents;
    case '3months':
      return plan.threeMonthCents;
    case 'yearly':
      return plan.yearlyCents;
    default:
      return plan.monthlyCents;
  }
}

export function formatPrice(cents: number): string {
  if (cents === 0) return '0 DH';
  const dh = Math.floor(cents / 100);
  const remainder = cents % 100;
  if (remainder === 0) return `${dh.toLocaleString('en-US')} DH`;
  // Ensure two decimals, but trim trailing zero for .00? Already handled. For .50, .20 etc.
  const frac = remainder.toString().padStart(2, '0');
  // Remove trailing zero for display like 58.20 -> keep two decimals per spec
  return `${dh.toLocaleString('en-US')}.${frac} DH`;
}

export function formatPriceWithPeriod(cents: number, period: BillingPeriod): string {
  const price = formatPrice(cents);
  switch (period) {
    case 'monthly':
      return `${price} / month`;
    case '3months':
      return `${price} / 3 months`;
    case 'yearly':
      return `${price} / year`;
    default:
      return price;
  }
}

export function getMonthlyEquivalent(plan: PlanDefinition, period: BillingPeriod): number {
  const total = getPriceForPeriod(plan, period);
  switch (period) {
    case 'monthly':
      return total;
    case '3months':
      return Math.round(total / 3);
    case 'yearly':
      return Math.round(total / 12);
    default:
      return total;
  }
}

export function getSavings(plan: PlanDefinition, period: BillingPeriod): { amountCents: number; percent: number } | null {
  if (plan.monthlyCents === 0) return null;
  const total = getPriceForPeriod(plan, period);
  let original: number;
  if (period === '3months') original = plan.monthlyCents * 3;
  else if (period === 'yearly') original = plan.monthlyCents * 12;
  else return null;
  const saved = original - total;
  if (saved <= 0) return null;
  const percent = period === '3months' ? 3 : 5;
  return { amountCents: saved, percent };
}

export function getOriginalPrice(plan: PlanDefinition, period: BillingPeriod): number | null {
  if (period === '3months') return plan.monthlyCents * 3;
  if (period === 'yearly') return plan.monthlyCents * 12;
  return null;
}
