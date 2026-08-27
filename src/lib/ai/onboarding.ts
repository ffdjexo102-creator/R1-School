// ─── "Connect your AI" onboarding config (single source of truth) ──────────
// Centralizes the 4-step Gemini API-key onboarding: step copy and the
// shared generic error message. The Gemini destination URL lives in
// gemini.ts (GEMINI_API_KEYS_URL) and is the only place that literal may appear.

import { GEMINI_API_KEYS_URL } from '@/lib/ai/gemini';

export { GEMINI_API_KEYS_URL };

/** Generic failure copy — upstream provider errors are never surfaced. */
export const CONNECT_AI_ERROR_MESSAGE =
  'Unable to connect. Please check your API key and try again.';

/** Copy shown below the "Open Google AI Studio" action. */
export const GEMINI_NEW_TAB_NOTE =
  'Google AI Studio will open in a new tab. Complete the required steps there, then return to R1 University.';

export type OnboardingStepAction = 'open-gemini' | 'next' | 'back';

export interface OnboardingStep {
  id: 1 | 2 | 3 | 4;
  label: string;
  title: string;
  subtitle?: string;
  body: string;
  primary: { label: string; action: OnboardingStepAction };
  secondary: { label: string; action: OnboardingStepAction };
  note?: string;
}

export const ONBOARDING_STEPS: readonly OnboardingStep[] = [
  {
    id: 1,
    label: 'Open Google AI',
    title: 'Connect your AI',
    subtitle: "Connect your Google Gemini API key to unlock R1 University's AI Tutor.",
    body: 'Your Gemini API key lets R1 University connect your AI Tutor to Google Gemini models.',
    primary: { label: 'Open Google AI Studio', action: 'open-gemini' },
    secondary: { label: "I've created my API key", action: 'next' },
    note: GEMINI_NEW_TAB_NOTE,
  },
  {
    id: 2,
    label: 'Verify account',
    title: 'Complete Google verification',
    body: 'Google may ask you to sign in or verify your account before you can create an API key.',
    primary: { label: 'Continue', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
  {
    id: 3,
    label: 'Create API key',
    title: 'Create your Gemini API key',
    body: "Create an API key in Google AI Studio, then copy it. You'll paste it into R1 University in the next step.",
    primary: { label: 'Open Google AI Studio', action: 'open-gemini' },
    secondary: { label: "I've copied my API key", action: 'next' },
  },
  {
    id: 4,
    label: 'Connect',
    title: 'Connect your API key',
    subtitle: 'Paste the Gemini API key you copied from Google AI Studio.',
    body: 'Your key is stored securely on R1 University\u2019s servers and is never saved in your browser.',
    primary: { label: 'Test connection', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
];

export const SUCCESS_TITLE = 'Your AI Tutor is ready.';
export const SUCCESS_SUBTITLE = 'R1 University is connected to Google Gemini.';
export const SUCCESS_PRIMARY = 'Open AI Tutor';
export const SUCCESS_SECONDARY = 'Manage AI connection';

/** Minimum/maximum accepted key length (matches save_my_gemini_key validation). */
export const API_KEY_MIN_LENGTH = 15;
export const API_KEY_MAX_LENGTH = 200;

/** Safe client-side format pre-check (server re-validates authoritatively). */
export function isValidApiKeyFormat(key: string): boolean {
  return (
    typeof key === 'string' &&
    key.trim().length >= API_KEY_MIN_LENGTH &&
    key.trim().length <= API_KEY_MAX_LENGTH
  );
}
