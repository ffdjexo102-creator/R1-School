// @vitest-environment jsdom
//
// Professional Settings — regression tests for the Agent 2 UI pass:
//   1. Five real sections behind one tablist; panels stay mounted hidden so
//      half-filled forms survive navigation (state requirement).
//   2. Deep-linkable sections via hash; keyboard arrow navigation.
//   3. Appearance offers only implemented themes (Light/Dark — never System).
//   4. AI section: live Gemini connection status, the provider collection
//      (add/remove, three model IDs, active selection) with keys never
//      rendered back, the persisted agent default, and no admin
//      provider-config leakage.
//   5. Learning owns the stage (single place); Privacy clears only
//      device-local keys and never signs the user out.
//   6. EN/FR/AR labels; RTL-safe utilities in every settings source.

import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n/config';
import SettingsPage from '@/app/(app)/settings/page';

const updateProfileMock = vi.fn();
const updatePasswordMock = vi.fn();
const signOutMock = vi.fn();
const setThemeMock = vi.fn();
const routerPushMock = vi.fn();

const mockUser = {
  id: 'u-settings-1',
  email: 'ada@example.com',
  displayName: 'Ada',
  username: 'ada',
  avatarUrl: '',
  bio: '',
  role: 'student',
  roles: ['student'],
  stage: 'Stage 2',
  level: 3,
  xp: 10,
  streak: 0,
  completedLessons: 0,
  totalLessons: 0,
  avgScore: 0,
  studyHours: 0,
  joinedAt: 'January 2026',
  provider: 'email',
};

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    user: mockUser,
    supabaseUser: null,
    session: null,
    isAuthenticated: true,
    isLoading: false,
    allAccounts: [],
    switchAccount: () => false,
    signUpWithEmail: vi.fn(),
    signInWithEmail: vi.fn(),
    signInWithGoogle: vi.fn(),
    signInWithPhone: vi.fn(),
    verifyPhoneOtp: vi.fn(),
    signOut: signOutMock,
    resetPassword: vi.fn(),
    updatePassword: updatePasswordMock,
    updateProfile: updateProfileMock,
    refreshUser: vi.fn(),
  }),
}));

vi.mock('@/context/ThemeContext', () => ({
  useTheme: () => ({ theme: 'light', toggleTheme: vi.fn(), setTheme: setThemeMock }),
}));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerPushMock }),
}));

function renderSettings(locale: Locale = 'en') {
  return render(
    <I18nProvider initialLocale={locale}>
      <SettingsPage />
    </I18nProvider>,
  );
}

beforeEach(() => {
  updateProfileMock.mockReset().mockResolvedValue({ success: true });
  updatePasswordMock.mockReset().mockResolvedValue({ success: true });
  signOutMock.mockReset().mockResolvedValue(undefined);
  setThemeMock.mockReset();
  window.location.hash = '';
  window.localStorage.clear();
  vi.stubGlobal(
    'fetch',
    vi.fn(async (input: RequestInfo | URL) => {
      const url = typeof input === 'string' ? input : input instanceof URL ? input.href : String(input);
      // The shared model selection endpoint answers with a real state so the
      // default-model selector renders its normal (configured) UI.
      const selection = url.match(/\/api\/ai\/selection(?:\?feature=([^&]+))?/);
      if (selection) {
        return {
          ok: true,
          status: 200,
          json: async () => ({
            feature: decodeURIComponent(selection[1] ?? 'presentation'),
            configured: true,
            options: [
              { key: 'gemini||gemini-3.5-flash-lite', modelId: 'gemini-3.5-flash-lite', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
              { key: 'gemini||gemini-3.1-pro', modelId: 'gemini-3.1-pro', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
              { key: 'gemini||gemini-3.7-flash', modelId: 'gemini-3.7-flash', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
            ],
            selection: {
              modelId: 'gemini-3.5-flash-lite',
              optionKey: 'gemini||gemini-3.5-flash-lite',
              providerId: 'gemini',
              providerLabel: 'Gemini',
              source: 'default',
            },
            featureSelected: false,
          }),
        } as Response;
      }
      return { ok: true, status: 200, json: async () => ({ connected: false }) } as Response;
    }),
  );
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('settings navigation and panels', () => {
  it('offers exactly the five sections behind one tablist', () => {
    renderSettings();
    expect(screen.getByTestId('settings-nav').getAttribute('role')).toBe('tablist');
    for (const id of ['account', 'appearance', 'ai', 'learning', 'privacy']) {
      expect(screen.getByTestId(`settings-nav-${id}`)).toBeTruthy();
      expect(screen.getByTestId(`settings-panel-${id}`)).toBeTruthy();
    }
  });

  it('shows one panel at a time without unmounting the others', () => {
    renderSettings();
    expect(screen.getByTestId('settings-panel-account').className).toMatch(/block/);
    expect(screen.getByTestId('settings-panel-appearance').className).toMatch(/hidden/);
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    expect(screen.getByTestId('settings-panel-appearance').className).toMatch(/block/);
    expect(screen.getByTestId('settings-panel-account').className).toMatch(/hidden/);
  });

  it('preserves half-filled forms across navigation', () => {
    renderSettings();
    const name = screen.getByLabelText('Display name') as HTMLInputElement;
    fireEvent.change(name, { target: { value: 'Ada Lovelace' } });
    fireEvent.click(screen.getByTestId('settings-nav-privacy'));
    fireEvent.click(screen.getByTestId('settings-nav-account'));
    expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe('Ada Lovelace');
  });

  it('moves with arrow keys and keeps a single tab stop', () => {
    renderSettings();
    const tabs = screen.getAllByRole('tab');
    expect(tabs.filter((el) => el.getAttribute('tabindex') === '0')).toHaveLength(1);
    fireEvent.keyDown(screen.getByTestId('settings-nav'), { key: 'ArrowRight' });
    expect(screen.getByTestId('settings-nav-appearance').getAttribute('aria-selected')).toBe('true');
    expect(screen.getByTestId('settings-panel-appearance').className).toMatch(/block/);
  });

  it('deep-links sections through the hash', () => {
    window.location.hash = '#learning';
    renderSettings();
    expect(screen.getByTestId('settings-panel-learning').className).toMatch(/block/);
  });
});

describe('account section', () => {
  it('saves identity and discards back to the profile', async () => {
    renderSettings();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Ada L.' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Account Changes' }));
    await waitFor(() => expect(updateProfileMock).toHaveBeenCalled());
    expect(updateProfileMock.mock.calls[0][0]).toMatchObject({ displayName: 'Ada L.' });
    // Stage is owned by Learning, never by the account form.
    expect(updateProfileMock.mock.calls[0][0]).not.toHaveProperty('stage');
  });

  it('links out to the public profile instead of duplicating it', () => {
    renderSettings();
    const link = screen.getByRole('link', { name: 'View public profile' });
    expect(link.getAttribute('href')).toBe('/profile');
  });
});

describe('appearance section', () => {
  it('offers exactly the implemented themes — Light and Dark, never System', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    expect(screen.getByTestId('settings-theme-light')).toBeTruthy();
    expect(screen.getByTestId('settings-theme-dark')).toBeTruthy();
    expect(screen.queryByTestId('settings-theme-system')).toBeNull();
  });

  it('applies the theme immediately', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    fireEvent.click(screen.getByTestId('settings-theme-dark'));
    expect(setThemeMock).toHaveBeenCalledWith('dark');
  });
});

describe('AI providers section', () => {
  it('shows the live connection status and the agent default', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-ai'));
    await waitFor(() => expect(screen.getByText('Not connected')).toBeTruthy());
    expect(screen.getByTestId('settings-ai-manage')).toBeTruthy();
    // The persisted default is the shared per-feature model selector.
    await waitFor(() => expect(screen.getByRole('combobox', { name: 'AI model' })).toBeTruthy());
  });

  it('opens the provider collection with no key fields on screen', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-ai'));
    await waitFor(() => expect(screen.getByTestId('provider-list')).toBeTruthy());
    // Keys are typed only inside an add/edit form, which starts closed.
    expect(
      document.getElementById('settings-panel-ai')?.querySelectorAll('input[type="password"]').length ?? 0,
    ).toBe(0);
    // Built-in providers are configured with a key and model IDs — never a URL.
    expect(document.getElementById('settings-panel-ai')?.textContent).not.toMatch(/base url/i);
  });

  it('never leaks admin provider configuration into student settings', () => {
    const page = readFileSync(join(__dirname, '..', '..', 'app', '(app)', 'settings', 'page.tsx'), 'utf8');
    expect(page).not.toMatch(/ai_provider_configs|AdminAIProviders/);
  });
});

describe('learning section', () => {
  it('owns the educational stage with save and discard', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-learning'));
    fireEvent.click(screen.getByRole('combobox', { name: 'Educational stage' }));
    const option = await screen.findByRole('option', { name: /Stage 3/ });
    fireEvent.click(option);
    fireEvent.click(screen.getByRole('button', { name: 'Save' }));
    await waitFor(() => expect(updateProfileMock).toHaveBeenCalled());
    expect(updateProfileMock.mock.calls[0][0]).toMatchObject({ stage: 'Stage 3' });
  });

  it('shows the diagnostic level read-only with a way back', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-learning'));
    expect(screen.getByRole('link', { name: /Open the welcome diagnostic/ }).getAttribute('href')).toBe(
      '/welcome',
    );
  });
});

describe('privacy section', () => {
  it('clears only device-local keys in two steps and stays signed in', () => {
    renderSettings();
    window.localStorage.setItem('r1_school_theme', 'dark');
    window.localStorage.setItem('r1-presentation-agent-model', 'gemini-3.1-pro');
    fireEvent.click(screen.getByTestId('settings-nav-privacy'));
    const clear = screen.getByTestId('settings-clear-local');
    fireEvent.click(clear);
    // First click arms; nothing is removed yet.
    expect(window.localStorage.getItem('r1_school_theme')).toBe('dark');
    fireEvent.click(clear);
    expect(window.localStorage.getItem('r1_school_theme')).toBeNull();
    expect(window.localStorage.getItem('r1-presentation-agent-model')).toBeNull();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(screen.getByText('Local preferences cleared.')).toBeTruthy();
  });
});

describe('settings localization', () => {
  it('renders the French sections', () => {
    render(
      <I18nProvider initialLocale="fr">
        <SettingsPage />
      </I18nProvider>,
    );
    expect(screen.getByTestId('settings-nav-account').textContent).toContain('Compte');
    expect(screen.getByTestId('settings-nav-privacy').textContent).toContain('Confidentialité');
  });

  it('renders the Arabic sections right-to-left', () => {
    render(
      <I18nProvider initialLocale="ar">
        <SettingsPage />
      </I18nProvider>,
    );
    expect(document.documentElement.getAttribute('dir')).toBe('rtl');
    expect(screen.getByTestId('settings-nav-account').textContent).toMatch(/[\u0600-\u06FF]/);
    expect(screen.getByTestId('settings-nav-learning').textContent).toContain('التعلّم');
  });

  it('keeps settings sources free of physical left/right utilities', () => {
    const files = [
      'SettingsNav.tsx',
      'AccountSection.tsx',
      'AppearanceSection.tsx',
      'AiProvidersSection.tsx',
      'ProviderManager.tsx',
      'provider-api.ts',
      'provider-presets.ts',
      'LearningSection.tsx',
      'PrivacySection.tsx',
    ];
    const offenders: string[] = [];
    for (const file of files) {
      const src = readFileSync(join(__dirname, file), 'utf8');
      const hits = src.match(/\b(ml|mr|pl|pr)-[^s]/g) ?? [];
      if (hits.length > 0) offenders.push(`${file}: ${hits.join(', ')}`);
    }
    expect(offenders).toEqual([]);
  });
});
