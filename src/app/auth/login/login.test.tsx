// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import LoginPage from './page';

afterEach(cleanup);

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const authMock = vi.hoisted(() => ({
  signInWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
  signInWithPhone: vi.fn(),
  verifyPhoneOtp: vi.fn(),
}));
const settingsMock = vi.hoisted(() => ({ getProviderSettings: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerMock.push, replace: routerMock.replace }),
  useSearchParams: () => new URLSearchParams(),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    signInWithEmail: authMock.signInWithEmail,
    signInWithGoogle: authMock.signInWithGoogle,
    signInWithPhone: authMock.signInWithPhone,
    verifyPhoneOtp: authMock.verifyPhoneOtp,
  }),
}));

vi.mock('@/lib/auth/provider-settings', () => ({
  getProviderSettings: settingsMock.getProviderSettings,
}));

beforeEach(() => {
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  settingsMock.getProviderSettings.mockReset();
  window.matchMedia = vi.fn().mockImplementation((query: string) => ({
    matches: false,
    media: query,
    onchange: null,
    addListener: vi.fn(),
    removeListener: vi.fn(),
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
    dispatchEvent: vi.fn(),
  }));
});

describe('LoginPage provider visibility', () => {
  it('hides the Phone tab when the dashboard reports it disabled', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: true, phone: false });
    render(<LoginPage />);

    await waitFor(() => expect(screen.queryByText('Phone Number')).toBeNull());
    expect(screen.getByRole('button', { name: 'Google' })).toBeTruthy();
  });

  it('falls back to showing everything when the probe fails', async () => {
    settingsMock.getProviderSettings.mockResolvedValue(null);
    render(<LoginPage />);

    await waitFor(() => expect(settingsMock.getProviderSettings).toHaveBeenCalled());
    expect(screen.getByRole('button', { name: 'Google' })).toBeTruthy();
    expect(screen.getByText('Phone Number')).toBeTruthy();
  });

  it('keeps Google and Phone when all providers are enabled', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: true, phone: true });
    render(<LoginPage />);

    expect(screen.getByRole('button', { name: 'Google' })).toBeTruthy();
    expect(screen.getByText('Phone Number')).toBeTruthy();
  });

  it('drops the user back to the email tab if Phone becomes disabled mid-session', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: true, phone: false });
    render(<LoginPage />);

    await waitFor(() => expect(screen.queryByText('Phone Number')).toBeNull());
    expect(screen.queryByText('Email & Password')).toBeNull();
    expect(screen.getByPlaceholderText('you@example.com')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Sign In' })).toBeTruthy();
  });
});
