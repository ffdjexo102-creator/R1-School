import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  API_KEY_MAX_LENGTH,
  API_KEY_MIN_LENGTH,
  CONNECT_AI_ERROR_MESSAGE,
  NVIDIA_NEW_TAB_NOTE,
  ONBOARDING_STEPS,
  SUCCESS_PRIMARY,
  SUCCESS_SECONDARY,
  SUCCESS_SUBTITLE,
  SUCCESS_TITLE,
  isValidApiKeyFormat,
} from '@/lib/ai/onboarding';
import { NVIDIA_API_KEYS_URL } from '@/lib/ai/nvidia-framework';

const ROOT = path.resolve(__dirname, '..', '..', '..');

describe('NVIDIA destination URL', () => {
  it('is exactly https://build.nvidia.com/settings/api-keys', () => {
    expect(NVIDIA_API_KEYS_URL).toBe('https://build.nvidia.com/settings/api-keys');
  });

  it('is centralized: the literal appears in exactly one source file', () => {
    const urlLiteral = 'https://build.nvidia.com/settings/api-keys';
    const files = [
      'src/lib/ai/nvidia-framework.ts',
      'src/lib/ai/onboarding.ts',
      'src/app/(welcome)/connect-ai/page.tsx',
      'src/components/ai/onboarding/NvidiaExternalLink.tsx',
      'src/components/ai/NvidiaSettingsModal.tsx',
    ];
    for (const rel of files) {
      const src = readFileSync(path.join(ROOT, rel), 'utf8');
      if (rel === 'src/lib/ai/nvidia-framework.ts') {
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
      'Open NVIDIA',
      'Verify account',
      'Create API key',
      'Connect',
    ]);
  });

  it('maps the four existing public assets 1..4.png', () => {
    expect(ONBOARDING_STEPS.map((s) => s.image)).toEqual([
      '/1.png',
      '/2.png',
      '/3.png',
      '/4.png',
    ]);
    for (const s of ONBOARDING_STEPS) {
      expect(s.imageAlt.length).toBeGreaterThan(0);
    }
  });

  it('contains the required copy for every step', () => {
    const s1 = ONBOARDING_STEPS[0];
    expect(s1.title).toBe('Connect your AI');
    expect(s1.subtitle).toBe("Connect your NVIDIA AI account to unlock R1 University's AI Tutor.");
    expect(s1.body).toContain('Your NVIDIA API key lets R1 University connect your AI Tutor');
    expect(s1.primary).toEqual({ label: 'Open NVIDIA API Keys', action: 'open-nvidia' });
    expect(s1.secondary.label).toBe("I've created my API key");
    expect(s1.note).toBe(NVIDIA_NEW_TAB_NOTE);

    const s2 = ONBOARDING_STEPS[1];
    expect(s2.title).toBe('Complete NVIDIA verification');
    expect(s2.body).toContain('NVIDIA may ask you to sign in or verify your account');
    expect(s2.primary.label).toBe('Continue');
    expect(s2.secondary.label).toBe('Back');

    const s3 = ONBOARDING_STEPS[2];
    expect(s3.title).toBe('Create your NVIDIA API key');
    expect(s3.body).toContain('Create an API key in NVIDIA, then copy it');
    expect(s3.primary.label).toBe('Open NVIDIA API Keys');
    expect(s3.secondary.label).toBe("I've copied my API key");

    const s4 = ONBOARDING_STEPS[3];
    expect(s4.title).toBe('Connect your API key');
    expect(s4.subtitle).toBe('Paste the NVIDIA API key you copied from NVIDIA.');
    expect(s4.primary.label).toBe('Test connection');
    expect(s4.secondary.label).toBe('Back');
  });

  it('success screen copy is exact', () => {
    expect(SUCCESS_TITLE).toBe('Your AI Tutor is ready.');
    expect(SUCCESS_SUBTITLE).toBe('R1 University is connected to NVIDIA AI.');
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

  it('validates the nvapi- prefix and length bounds client-side', () => {
    const long = 'nvapi-'.padEnd(API_KEY_MAX_LENGTH, 'x');
    const valid = 'nvapi-' + 'x'.repeat(API_KEY_MIN_LENGTH - 6);
    expect(isValidApiKeyFormat(valid)).toBe(true);
    expect(isValidApiKeyFormat(long)).toBe(true);
    expect(isValidApiKeyFormat('')).toBe(false);
    expect(isValidApiKeyFormat('sk-abc123')).toBe(false);
    expect(isValidApiKeyFormat('nvapi-short')).toBe(false);
    expect(isValidApiKeyFormat(' ' + valid + ' ')).toBe(true); // trimmed
    expect(isValidApiKeyFormat('n' + 'x'.repeat(API_KEY_MAX_LENGTH + 1))).toBe(false);
    expect(isValidApiKeyFormat(undefined as unknown as string)).toBe(false);
  });
});

describe('no API key ever touches client storage/logs/URLs (static)', () => {
  // Onboarding + connection surfaces must be entirely storage-free.
  const storageFreeFiles = [
    'src/lib/ai/onboarding.ts',
    'src/app/(welcome)/connect-ai/page.tsx',
    'src/components/ai/onboarding/ApiKeyInput.tsx',
    'src/components/ai/onboarding/NvidiaExternalLink.tsx',
    'src/components/ai/onboarding/StepIndicator.tsx',
    'src/components/ai/onboarding/OnboardingImage.tsx',
    'src/components/ai/NvidiaSettingsModal.tsx',
  ];
  // The ai-tutor page keeps the UI-only power-mode preset in localStorage —
  // that is NOT the API key, so it is only checked for key-specific exposure.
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
    expect(page).toContain('NvidiaExternalLink');
    expect(page).toContain('NvidiaExternalLink className={buttonVariants');
    const link = readFileSync(
      path.join(ROOT, 'src/components/ai/onboarding/NvidiaExternalLink.tsx'),
      'utf8',
    );
    expect(link).toContain('target="_blank"');
    expect(link).toContain('rel="noopener noreferrer"');
    expect(link).toContain('href={NVIDIA_API_KEYS_URL}');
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