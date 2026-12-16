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
//   7. D-05: sign-out is a lightweight confirm (no DELETE typing) while the
//      DELETE-typed destructive gate survives only on the account-deletion
//      confirmation (tested independently of sign-out).
//   8. Phone shell: the grouped landing page (rows, descriptions, live saved
//      values), drill-in + back, hash deep link into the detail view, the
//      unsaved marker, and the staff-only Dashboards row.

import React from 'react';
import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { afterEach, beforeAll, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { I18nProvider } from '@/lib/i18n/provider';
import type { Locale } from '@/lib/i18n/config';
import SettingsPage from '@/app/(app)/settings/page';
import { AccountDeletionConfirmation } from '@/features/settings/AccountSection';

const updateProfileMock = vi.fn();
const updatePasswordMock = vi.fn();
const signOutMock = vi.fn();
const setThemeMock = vi.fn();
const setModeMock = vi.fn();
const setThemeIdMock = vi.fn();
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
  useTheme: () => ({
    theme: 'light',
    mode: 'light',
    themeId: 'green',
    toggleTheme: vi.fn(),
    setTheme: setThemeMock,
    setMode: setModeMock,
    setThemeId: setThemeIdMock,
  }),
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

/** Whole-class check — `md:hidden` is not `hidden`, and both carry the toggle. */
function hasClass(el: HTMLElement, cls: string): boolean {
  return el.className.split(/\s+/).includes(cls);
}

beforeAll(() => {
  if (!window.localStorage) {
    const store = new Map<string, string>();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      value: {
        getItem: (k: string) => (store.has(k) ? store.get(k) : null),
        setItem: (k: string, v: string) => void store.set(k, String(v)),
        removeItem: (k: string) => void store.delete(k),
        clear: () => store.clear(),
        key: () => null,
        length: 0,
      },
    });
  }
});

beforeEach(() => {
  updateProfileMock.mockReset().mockResolvedValue({ success: true });
  updatePasswordMock.mockReset().mockResolvedValue({ success: true });
  signOutMock.mockReset().mockResolvedValue(undefined);
  setThemeMock.mockReset();
  setModeMock.mockReset();
  setThemeIdMock.mockReset();
  mockUser.role = 'student';
  mockUser.roles = ['student'];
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
              { key: 'gemini||gemini-4-hydrogen', modelId: 'gemini-4-hydrogen', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
              { key: 'gemini||gemini-3.8-flash', modelId: 'gemini-3.8-flash', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
              { key: 'gemini||gemini-3.5-flash-lite', modelId: 'gemini-3.5-flash-lite', providerId: 'gemini', providerLabel: 'Gemini', connectionId: null, source: 'gemini' },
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

// The phone shell: a grouped index that drills into the very same panels the
// desktop tablist drives — no second copy of any form, no second nav bar.
describe('phone landing page and drill-in', () => {
  it('groups every visible section as a row with its title and description', async () => {
    renderSettings();
    const home = screen.getByTestId('settings-home');
    const rows: Array<[string, string]> = [
      ['account', 'Identity, sign-in security and your active session.'],
      ['appearance', 'Choose how R1 University looks and reads.'],
      ['ai', 'Your Gemini connection, the providers you add, and your agent defaults.'],
      ['learning', 'Your stage and how R1 sets work to your level.'],
      ['privacy', 'What R1 stores about you, and controls for your data on this device.'],
    ];
    for (const [id, lede] of rows) {
      const row = within(home).getByTestId(`settings-home-${id}`);
      expect(row.textContent).toContain(lede);
      // A row is a control that opens a view — it never edits anything itself.
      expect(row.tagName).toBe('BUTTON');
    }
    // Real, saved values — the index answers "what is stored there now?".
    expect(within(home).getByTestId('settings-home-summary-account').textContent).toBe(
      'ada@example.com',
    );
    expect(within(home).getByTestId('settings-home-summary-appearance').textContent).toBe(
      'Green · Light · English',
    );
    expect(within(home).getByTestId('settings-home-summary-learning').textContent).toBe(
      'Stage 2 · Level 3',
    );
    await waitFor(() =>
      expect(within(home).getByTestId('settings-home-summary-ai').textContent).toBe(
        'gemini-3.5-flash-lite',
      ),
    );
  });

  it('organises the rows under the four category headings', () => {
    renderSettings();
    expect(screen.getByTestId('settings-home-group-account').textContent).toContain(
      'Account & learning',
    );
    expect(screen.getByTestId('settings-home-group-preferences').textContent).toContain(
      'Preferences',
    );
    expect(screen.getByTestId('settings-home-group-ai').textContent).toContain('AI configuration');
    expect(screen.queryByTestId('settings-home-group-staff')).toBeNull();
  });

  it('drills into a section and returns to the index', () => {
    renderSettings();
    expect(hasClass(screen.getByTestId('settings-home-view'), 'hidden')).toBe(false);
    fireEvent.click(screen.getByTestId('settings-home-appearance'));
    expect(hasClass(screen.getByTestId('settings-detail-view'), 'hidden')).toBe(false);
    expect(hasClass(screen.getByTestId('settings-home-view'), 'hidden')).toBe(true);
    // The drill-in header names the section that is now on screen.
    expect(screen.getByTestId('settings-detail-view').textContent).toContain('Appearance');
    // Selecting a row keeps the deep link honest (replaceState, no history spam).
    expect(window.location.hash).toBe('#appearance');
    fireEvent.click(screen.getByTestId('settings-back'));
    expect(hasClass(screen.getByTestId('settings-home-view'), 'hidden')).toBe(false);
    expect(hasClass(screen.getByTestId('settings-detail-view'), 'hidden')).toBe(true);
    expect(window.location.hash).toBe('');
  });

  it('preserves half-filled forms across the phone drill-in', async () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-home-account'));
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Ada L.' } });
    fireEvent.click(screen.getByTestId('settings-back'));
    fireEvent.click(screen.getByTestId('settings-home-account'));
    expect((screen.getByLabelText('Display name') as HTMLInputElement).value).toBe('Ada L.');
  });

  it('lands straight in the section a hash deep link names', () => {
    window.location.hash = '#learning';
    renderSettings();
    expect(hasClass(screen.getByTestId('settings-detail-view'), 'hidden')).toBe(false);
    expect(hasClass(screen.getByTestId('settings-home-view'), 'hidden')).toBe(true);
    expect(screen.getByTestId('settings-detail-view').textContent).toContain('Learning');
  });

  it('shows the Dashboards row only for the roles the server would allow', () => {
    renderSettings();
    expect(screen.queryByTestId('settings-home-dashboards')).toBeNull();
    expect(screen.queryByTestId('settings-nav-dashboards')).toBeNull();
    cleanup();

    mockUser.role = 'teacher';
    mockUser.roles = ['teacher'];
    renderSettings();
    expect(screen.getByTestId('settings-home-dashboards')).toBeTruthy();
    expect(screen.getByTestId('settings-nav-dashboards')).toBeTruthy();
    expect(screen.getByTestId('settings-panel-dashboards')).toBeTruthy();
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

  it('says out loud when the form no longer matches what is stored', () => {
    renderSettings();
    // Pristine form: nothing to warn about.
    expect(screen.queryByTestId('settings-account-status')).toBeNull();
    fireEvent.change(screen.getByLabelText('Display name'), { target: { value: 'Ada L.' } });
    const marker = screen.getByTestId('settings-account-status');
    // Announced (role=status) and never colour-only: the text says it.
    expect(marker.getAttribute('role')).toBe('status');
    expect(marker.textContent).toBe('Unsaved changes');
  });
});

describe('appearance section', () => {
  it('offers all six application themes plus Light, Dark and System modes', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    for (const id of ['saffron', 'sky-day', 'sky-night', 'monochrome', 'green', 'red']) {
      expect(screen.getByTestId(`settings-palette-${id}`)).toBeTruthy();
    }
    expect(screen.getByTestId('settings-theme-light')).toBeTruthy();
    expect(screen.getByTestId('settings-theme-dark')).toBeTruthy();
    expect(screen.getByTestId('settings-theme-system')).toBeTruthy();
  });

  it('applies theme palette and appearance mode immediately', () => {
    renderSettings();
    fireEvent.click(screen.getByTestId('settings-nav-appearance'));
    fireEvent.click(screen.getByTestId('settings-palette-saffron'));
    expect(setThemeIdMock).toHaveBeenCalledWith('saffron');
    fireEvent.click(screen.getByTestId('settings-theme-dark'));
    expect(setModeMock).toHaveBeenCalledWith('dark');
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
    window.localStorage.setItem('r1_school_theme_palette', 'saffron');
    window.localStorage.setItem('r1-presentation-agent-model', 'gemini-3.1-pro');
    fireEvent.click(screen.getByTestId('settings-nav-privacy'));
    const clear = screen.getByTestId('settings-clear-local');
    fireEvent.click(clear);
    // First click arms; nothing is removed yet.
    expect(window.localStorage.getItem('r1_school_theme')).toBe('dark');
    expect(window.localStorage.getItem('r1_school_theme_palette')).toBe('saffron');
    fireEvent.click(clear);
    expect(window.localStorage.getItem('r1_school_theme')).toBeNull();
    expect(window.localStorage.getItem('r1_school_theme_palette')).toBeNull();
    expect(window.localStorage.getItem('r1-presentation-agent-model')).toBeNull();
    expect(signOutMock).not.toHaveBeenCalled();
    expect(screen.getByText('Local preferences cleared.')).toBeTruthy();
  });
});

// D-05 regression: signing out is a routine action and must never demand a
// typed DELETE; the DELETE-typed destructive gate survives only on the
// account-deletion confirmation, tested here independently of sign-out.
describe('D-05: lightweight sign-out vs preserved DELETE-typed deletion gate', () => {
  it('sign-out asks one lightweight confirm — no DELETE typing required', async () => {
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    const dialog = screen.getByTestId('settings-signout-modal');
    expect(dialog.getAttribute('role')).toBe('dialog');
    expect(dialog.getAttribute('aria-modal')).toBe('true');
    // None of the deletion affordances may leak into the sign-out dialog.
    expect(screen.queryByText('Type DELETE to confirm')).toBeNull();
    expect(screen.queryByPlaceholderText('DELETE')).toBeNull();
    // The confirm button is enabled straight away — no typed-word gate.
    const confirm = within(dialog).getByRole('button', { name: 'Confirm Sign Out' }) as HTMLButtonElement;
    expect(confirm.disabled).toBe(false);
    fireEvent.click(confirm);
    expect(signOutMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith('/auth/login'));
  });

  it('sign-out can be cancelled or Escape-dismissed without signing out', () => {
    renderSettings();
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    fireEvent.click(within(screen.getByTestId('settings-signout-modal')).getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByTestId('settings-signout-modal')).toBeNull();
    expect(signOutMock).not.toHaveBeenCalled();
    // Keyboard accessibility: Escape closes the dialog too.
    fireEvent.click(screen.getByRole('button', { name: 'Sign Out' }));
    fireEvent.keyDown(screen.getByTestId('settings-signout-modal'), { key: 'Escape' });
    expect(screen.queryByTestId('settings-signout-modal')).toBeNull();
    expect(signOutMock).not.toHaveBeenCalled();
  });

  it('the preserved account-deletion confirmation still gates on DELETE', async () => {
    render(
      <I18nProvider initialLocale="en">
        <AccountDeletionConfirmation open onClose={vi.fn()} />
      </I18nProvider>,
    );
    const confirm = screen.getByTestId('settings-delete-confirm-button') as HTMLButtonElement;
    // The destructive action stays disabled until DELETE is typed.
    expect(confirm.disabled).toBe(true);
    fireEvent.change(screen.getByLabelText('Type DELETE to confirm'), { target: { value: 'delete' } });
    expect((screen.getByTestId('settings-delete-confirm-button') as HTMLButtonElement).disabled).toBe(false);
    fireEvent.click(screen.getByTestId('settings-delete-confirm-button'));
    expect(signOutMock).toHaveBeenCalledTimes(1);
    await waitFor(() => expect(routerPushMock).toHaveBeenCalledWith('/auth/login'));
  });

  it('the account-deletion confirmation closes through Cancel and Close', () => {
    const onClose = vi.fn();
    render(
      <I18nProvider initialLocale="en">
        <AccountDeletionConfirmation open onClose={onClose} />
      </I18nProvider>,
    );
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(onClose).toHaveBeenCalledTimes(1);
    fireEvent.click(screen.getByRole('button', { name: 'Close dialog' }));
    expect(onClose).toHaveBeenCalledTimes(2);
  });

  it('the settings page never renders the DELETE-typed gate by default', () => {
    renderSettings();
    expect(screen.queryByTestId('settings-delete-modal')).toBeNull();
    expect(screen.queryByLabelText('Type DELETE to confirm')).toBeNull();
    expect(signOutMock).not.toHaveBeenCalled();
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
      'SettingsHome.tsx',
      'SettingsStatus.tsx',
      'AccountSection.tsx',
      'AppearanceSection.tsx',
      'AiProvidersSection.tsx',
      'ProviderManager.tsx',
      'provider-api.ts',
      'provider-presets.ts',
      'LearningSection.tsx',
      'PrivacySection.tsx',
      'DashboardsSection.tsx',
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
