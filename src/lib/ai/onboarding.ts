// ─── "Connect your AI" onboarding config (single source of truth) ──────────
// Centralizes the 4-step OpenRouter API-key onboarding: step copy and the
// shared generic error message. The OpenRouter destination URL lives in
// openrouter-framework.ts (OPENROUTER_API_KEYS_URL) and is the only place
// that literal may appear.

import { OPENROUTER_API_KEYS_URL } from '@/lib/ai/openrouter-framework';

export { OPENROUTER_API_KEYS_URL };

/** Generic failure copy — upstream provider errors are never surfaced. */
export const CONNECT_AI_ERROR_MESSAGE =
  'Unable to connect. Please check your API key and try again.';

/** Copy shown below the "Open OpenRouter API Keys" action. */
export const OPENROUTER_NEW_TAB_NOTE =
  'OpenRouter will open in a new tab. Complete the required steps there, then return to R1 University.';

export type OnboardingStepAction = 'open-openrouter' | 'next' | 'back';

export interface OnboardingStep {
  /** 1-based step number (also drives the progress indicator). */
  id: 1 | 2 | 3 | 4;
  /** Short progress-indicator label. */
  label: string;
  /** Page title. */
  title: string;
  /** Page subtitle (optional). */
  subtitle?: string;
  /** Body copy. */
  body: string;
  /** Primary action. */
  primary: { label: string; action: OnboardingStepAction };
  /** Secondary action (back / next). */
  secondary: { label: string; action: OnboardingStepAction };
  /** Optional note rendered under the primary action. */
  note?: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: 1,
    label: 'Open OpenRouter',
    title: 'Connect your AI',
    subtitle: "Connect your OpenRouter AI account to unlock R1 University's AI Tutor.",
    body: 'Your OpenRouter API key lets R1 University connect your AI Tutor to OpenRouter\u2019s models.',
    primary: { label: 'Open OpenRouter API Keys', action: 'open-openrouter' },
    secondary: { label: "I've created my API key", action: 'next' },
    note: OPENROUTER_NEW_TAB_NOTE,
  },
  {
    id: 2,
    label: 'Verify account',
    title: 'Complete OpenRouter verification',
    body: 'OpenRouter may ask you to sign in or verify your account before you can create an API key.',
    primary: { label: 'Continue', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
  {
    id: 3,
    label: 'Create API key',
    title: 'Create your OpenRouter API key',
    body: "Create an API key in OpenRouter, then copy it. You'll paste it into R1 University in the next step.",
    primary: { label: 'Open OpenRouter API Keys', action: 'open-openrouter' },
    secondary: { label: "I've copied my API key", action: 'next' },
  },
  {
    id: 4,
    label: 'Connect',
    title: 'Connect your API key',
    subtitle: 'Paste the OpenRouter API key you copied from OpenRouter.',
    body: 'Your key is stored securely on R1 University\u2019s servers and is never saved in your browser.',
    primary: { label: 'Test connection', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
];

export const SUCCESS_TITLE = 'Your AI Tutor is ready.';
export const SUCCESS_SUBTITLE = 'R1 University is connected to OpenRouter AI.';
export const SUCCESS_PRIMARY = 'Open AI Tutor';
export const SUCCESS_SECONDARY = 'Manage AI connection';

/** Minimum/maximum accepted key length (matches save_my_ai_key validation). */
export const API_KEY_MIN_LENGTH = 15;
export const API_KEY_MAX_LENGTH = 200;

/** Safe client-side format pre-check (server re-validates authoritatively). */
export function isValidApiKeyFormat(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.trim().length >= API_KEY_MIN_LENGTH &&
    key.trim().length <= API_KEY_MAX_LENGTH &&
    key.trim().startsWith('sk-or-v1-')
  );
}