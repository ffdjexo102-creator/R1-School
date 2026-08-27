import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  API_KEY_MAX_LENGTH,
  API_KEY_MIN_LENGTH,
  CONNECT_AI_ERROR_MESSAGE,
  GEMINI_NEW_TAB_NOTE,
  ONBOARDING_STEPS,
  SUCCESS_PRIMARY,
  SUCCESS_SECONDARY,
  SUCCESS_SUBTITLE,
  SUCCESS_TITLE,
  isValidApiKeyFormat,
} from '@/lib/ai/onboarding';
import { GEMINI_API_KEYS_URL } from '@/lib/ai/gemini';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('Gemini destination URL', () => {
  it('is exactly https://aistudio.google.com/app/apikey', () => {
    expect(GEMINI_API_KEYS_URL).toBe('https://aistudio.google.com/app/apikey');
  });

  it('is centralized: the literal appears in exactly one source file', () => {
    const urlLiteral = 'https://aistudio.google.com/app/apikey';
    const files = [
      'src/lib/ai/gemini.ts',
      'src/lib/ai/onboarding.ts',
      'src/app/(welcome)/connect-ai/page.tsx',
      'src/components/ai/onboarding/GeminiExternalLink.tsx',
      'src/components/ai/GeminiSettingsModal.tsx',
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(ROOT, rel), 'utf8');
      if (rel === 'src/lib/ai/gemini.ts') {
        expect(src).toContain(urlLiteral);
      } else {
        expect(src).not.toContain(urlLiteral);
      }
    }
  });
});

describe('onboarding steps config', () => {
  it('defines exactly the 4 required steps in order', () => {
    expect(ONBOARDING_STEPS.map((s) => s.id)).toEqual([1, 2, 3, 4]);
    expect(ONBOARDING_STEPS.map((s) => s.label)).toEqual([
      'Open Google AI',
      'Verify account',
      'Create API key',
      'Connect',
    ]);
  });

  it('contains the required copy for every step', () => {
    const s1 = ONBOARDING_STEPS[0];
    expect(s1.title).toBe('Connect your AI');
    expect(s1.subtitle).toBe("Connect your Google Gemini API key to unlock R1 University's AI Tutor.");
    expect(s1.body).toContain('Your Gemini API key lets R1 University connect your AI Tutor');
    expect(s1.primary.action).toBe('open-gemini');
    expect(s1.primary.label).toBe('Open Google AI Studio');
    expect(s1.secondary.label).toBe("I've created my API key");
    expect(s1.note).toBe(GEMINI_NEW_TAB_NOTE);

    const s2 = ONBOARDING_STEPS[1];
    expect(s2.title).toBe('Complete Google verification');
    expect(s2.body).toContain('Google may ask you to sign in or verify your account');
    expect(s2.primary.label).toBe('Continue');
    expect(s2.secondary.label).toBe('Back');

    const s3 = ONBOARDING_STEPS[2];
    expect(s3.title).toBe('Create your Gemini API key');
    expect(s3.body).toContain('Create an API key in Google AI Studio, then copy it');
    expect(s3.primary.label).toBe('Open Google AI Studio');
    expect(s3.secondary.label).toBe("I've copied my API key");

    const s4 = ONBOARDING_STEPS[3];
    expect(s4.title).toBe('Connect your API key');
    expect(s4.subtitle).toBe('Paste the Gemini API key you copied from Google AI Studio.');
    expect(s4.primary.label).toBe('Test connection');
    expect(s4.secondary.label).toBe('Back');
  });

  it('success screen copy is exact', () => {
    expect(SUCCESS_TITLE).toBe('Your AI Tutor is ready.');
    expect(SUCCESS_SUBTITLE).toBe('R1 University is connected to Google Gemini.');
    expect(SUCCESS_PRIMARY).toBe('Open AI Tutor');
    expect(SUCCESS_SECONDARY).toBe('Manage AI connection');
  });
});

describe('generic failure copy + key format validation', () => {
  it('failure message is generic — never an upstream provider error', () => {
    expect(CONNECT_AI_ERROR_MESSAGE).toBe(
      'Unable to connect. Please check your API key and try again.',
    );
  });

  it('validates length bounds client-side (generic, no prefix enforcement)', () => {
    const long = 'AIza'.padEnd(API_KEY_MAX_LENGTH, 'x');
    const valid = 'AIza' + 'x'.repeat(API_KEY_MIN_LENGTH - 4);
    expect(isValidApiKeyFormat(valid)).toBe(true);
    expect(isValidApiKeyFormat(long)).toBe(true);
    expect(isValidApiKeyFormat('')).toBe(false);
    // Any 15+ char string passes, even without AIza prefix (generic validation)
    expect(isValidApiKeyFormat('a'.repeat(15))).toBe(true);
    expect(isValidApiKeyFormat('short')).toBe(false);
    expect(isValidApiKeyFormat(' ' + valid + ' ')).toBe(true); // trimmed
    expect(isValidApiKeyFormat('s' + 'x'.repeat(API_KEY_MAX_LENGTH + 1))).toBe(false);
    expect(isValidApiKeyFormat(undefined as unknown as string)).toBe(false);
  });
});

describe('no API key ever touches client storage/logs/URLs (static)', () => {
  const storageFreeFiles = [
    'src/lib/ai/onboarding.ts',
    'src/app/(welcome)/connect-ai/page.tsx',
    'src/components/ai/onboarding/ApiKeyInput.tsx',
    'src/components/ai/onboarding/GeminiExternalLink.tsx',
    'src/components/ai/onboarding/StepIndicator.tsx',
    'src/components/ai/GeminiSettingsModal.tsx',
  ];
  const allFiles = [...storageFreeFiles, 'src/app/(workspace)/ai-tutor/page.tsx'];

  for (const rel of storageFreeFiles) {
    const src = readFileSync(path.join(ROOT, rel), 'utf8');
    it(`${rel}: no localStorage/sessionStorage anywhere`, () => {
      expect(src).not.toMatch(/localStorage\s*[.\[]|sessionStorage\s*[.\[]/);
    });
  }

  for (const rel of allFiles) {
    const src = readFileSync(path.join(ROOT, rel), 'utf8');
    it(`${rel}: key never logged, never in URLs, never in the legacy storage key`, () => {
      expect(src).not.toMatch(/console\.(log|error|warn)\([^)]*apiKey/);
      expect(src).not.toMatch(/searchParams.*apiKey|apiKey.*searchParams|query.*apiKey/);
      expect(src).not.toMatch(/r1_nvidia_api_key/);
      expect(src).not.toMatch(/localStorage\s*[.\[]\s*['"]apiKey/);
    });
  }

  it('connect-ai page uses the safe external-link component (new tab + noopener/noreferrer)', () => {
    const page = readFileSync(path.join(ROOT, 'src/app/(welcome)/connect-ai/page.tsx'), 'utf8');
    expect(page).toContain('GeminiExternalLink');
    expect(page).toContain('GeminiExternalLink className={buttonVariants');
    const link = readFileSync(
      path.join(ROOT, 'src/components/ai/onboarding/GeminiExternalLink.tsx'),
      'utf8',
    );
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('href={GEMINI_API_KEYS_URL}');
  });

  it('no leftover r1_nvidia_api_key localStorage key anywhere in src', () => {
    const { readdirSync, statSync } = require('node:fs');
    const walk = (dir: string): string[] =>
      readdirSync(dir).flatMap((f: string) => {
        const p = path.join(dir, f);
        return statSync(p).isDirectory() ? walk(p) : [p];
      });
    const hits = walk(path.join(ROOT, 'src')).filter(
      (p) =>
        /\.(ts|tsx)$/.test(p) &&
        !/\.test\.(ts|tsx)$/.test(p) &&
        /r1_nvidia_api_key/.test(readFileSync(p, 'utf8')),
    );
    expect(hits).toEqual([]);
  });
});
