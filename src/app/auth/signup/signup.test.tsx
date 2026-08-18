// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, waitFor, cleanup } from '@testing-library/react';
import SignupPage from './page';

afterEach(cleanup);

const routerMock = vi.hoisted(() => ({ push: vi.fn(), replace: vi.fn() }));
const authMock = vi.hoisted(() => ({
  signUpWithEmail: vi.fn(),
  signInWithGoogle: vi.fn(),
}));
const settingsMock = vi.hoisted(() => ({ getProviderSettings: vi.fn() }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: routerMock.push, replace: routerMock.replace }),
}));

vi.mock('@/context/AuthContext', () => ({
  useAuth: () => ({
    signUpWithEmail: authMock.signUpWithEmail,
    signInWithGoogle: authMock.signInWithGoogle,
  }),
}));

vi.mock('@/lib/auth/provider-settings', () => ({
  getProviderSettings: settingsMock.getProviderSettings,
}));

beforeEach(() => {
  routerMock.push.mockReset();
  routerMock.replace.mockReset();
  authMock.signUpWithEmail.mockReset();
  authMock.signInWithGoogle.mockReset();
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

describe('SignupPage provider visibility', () => {
  it('shows Google while the probe is unknown (graceful default)', async () => {
    settingsMock.getProviderSettings.mockReturnValue(new Promise(() => {}));
    render(<SignupPage />);

    expect(screen.getByRole('button', { name: 'Google' })).toBeTruthy();
  });

  it('hides Google when the dashboard reports it disabled', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: false, phone: false });
    render(<SignupPage />);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Google' })).toBeNull());
  });

  it('hides the whole OAuth row when every provider is disabled', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: false, phone: false });
    render(<SignupPage />);

    await waitFor(() => expect(screen.queryByRole('button', { name: 'Google' })).toBeNull());
    expect(screen.queryByText('or sign up with email')).toBeNull();
  });

  it('keeps Google when it is enabled', async () => {
    settingsMock.getProviderSettings.mockResolvedValue({ google: true, phone: false });
    render(<SignupPage />);

    await waitFor(() => expect(screen.getByRole('button', { name: 'Google' })).toBeTruthy());
  });
});
