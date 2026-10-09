// ─── "Connect your AI" translation-key mapping ──────────────────────────────
// `lib/ai/onboarding` stays the single source of truth for onboarding *structure*
// — which steps exist and what each step's buttons DO (open-gemini / next / back).
// This module maps a step id onto its localized copy keys, so the visible text can
// be translated without forking that config or changing any behaviour.
import type { MessageKey } from '@/lib/i18n/provider';
import type { OnboardingStep } from './onboarding';

export const ONBOARDING_STEP_IDS: OnboardingStep['id'][] = [1, 2, 3, 4];

export interface OnboardingStepCopy {
  label: MessageKey;
  title: MessageKey;
  subtitle?: MessageKey;
  body: MessageKey;
  primary: MessageKey;
  secondary: MessageKey;
  note?: MessageKey;
}

/**
 * Copy keys for one step. `subtitle`/`note` are optional because the underlying
 * config marks them optional — a missing key simply renders nothing, exactly
 * like the original `undefined` field did.
 */
export function stepKey(id: OnboardingStep['id']): OnboardingStepCopy {
  const base = `connectAi.step.${id}` as const;
  return {
    label: `${base}.label` as MessageKey,
    title: `${base}.title` as MessageKey,
    // Steps 1 and 4 define a subtitle in the config; 2 and 3 do not.
    ...(id === 1 || id === 4 ? { subtitle: `${base}.subtitle` as MessageKey } : {}),
    body: `${base}.body` as MessageKey,
    primary: `${base}.primary` as MessageKey,
    secondary: `${base}.secondary` as MessageKey,
    ...(id === 1 ? { note: 'connectAi.newTabNote' as MessageKey } : {}),
  };
}