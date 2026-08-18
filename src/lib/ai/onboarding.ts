// ─── "Connect your AI" onboarding config (single source of truth) ──────────
// Centralizes the 4-step NVIDIA API-key onboarding: step copy, the asset
// mapping (/1.png … /4.png) and the shared generic error message. The NVIDIA
// destination URL lives in nvidia-framework.ts (NVIDIA_API_KEYS_URL) and is
// the only place that literal may appear.

import { NVIDIA_API_KEYS_URL } from '@/lib/ai/nvidia-framework';

export { NVIDIA_API_KEYS_URL };

/** Generic failure copy — upstream provider errors are never surfaced. */
export const CONNECT_AI_ERROR_MESSAGE =
  'Unable to connect. Please check your API key and try again.';

/** Copy shown below the "Open NVIDIA API Keys" action. */
export const NVIDIA_NEW_TAB_NOTE =
  'NVIDIA will open in a new tab. Complete the required steps there, then return to R1 University.';

export type OnboardingStepAction = 'open-nvidia' | 'next' | 'back';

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
  /** Instructional visual asset (public path). */
  image: string;
  /** Alt text for the visual. */
  imageAlt: string;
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
    label: 'Open NVIDIA',
    title: 'Connect your AI',
    subtitle: "Connect your NVIDIA AI account to unlock R1 University's AI Tutor.",
    body: 'Your NVIDIA API key lets R1 University connect your AI Tutor to NVIDIA\u2019s models.',
    image: '/1.png',
    imageAlt: 'Illustration of opening the NVIDIA API keys page',
    primary: { label: 'Open NVIDIA API Keys', action: 'open-nvidia' },
    secondary: { label: "I've created my API key", action: 'next' },
    note: NVIDIA_NEW_TAB_NOTE,
  },
  {
    id: 2,
    label: 'Verify account',
    title: 'Complete NVIDIA verification',
    body: 'NVIDIA may ask you to sign in or verify your account before you can create an API key.',
    image: '/2.png',
    imageAlt: 'Illustration of the NVIDIA account verification step',
    primary: { label: 'Continue', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
  {
    id: 3,
    label: 'Create API key',
    title: 'Create your NVIDIA API key',
    body: "Create an API key in NVIDIA, then copy it. You'll paste it into R1 University in the next step.",
    image: '/3.png',
    imageAlt: 'Illustration of creating and copying an NVIDIA API key',
    primary: { label: 'Open NVIDIA API Keys', action: 'open-nvidia' },
    secondary: { label: "I've copied my API key", action: 'next' },
  },
  {
    id: 4,
    label: 'Connect',
    title: 'Connect your API key',
    subtitle: 'Paste the NVIDIA API key you copied from NVIDIA.',
    body: 'Your key is stored securely on R1 University\u2019s servers and is never saved in your browser.',
    image: '/4.png',
    imageAlt: 'Illustration of pasting the API key into R1 University',
    primary: { label: 'Test connection', action: 'next' },
    secondary: { label: 'Back', action: 'back' },
  },
];

export const SUCCESS_TITLE = 'Your AI Tutor is ready.';
export const SUCCESS_SUBTITLE = 'R1 University is connected to NVIDIA AI.';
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
    key.trim().startsWith('nvapi-')
  );
}