// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import ConnectAiPage from './page';
import { CONNECT_AI_ERROR_MESSAGE } from '@/lib/ai/onboarding';

afterEach(cleanup);

// ─── mocks ─────────────────────────────────────────────────────────────────

const routerMock = vi.hoisted(() => ({ replace: vi.fn(), push: vi.fn() }));
const authMock = vi.hoisted(() => ({ user: null as null | { id: string }, isLoading: false }));

vi.mock('next/navigation', () => ({
  useRouter: () => ({ replace: routerMock.replace, push: routerMock.push }),
}));

vi.mock('@/context/AuthContext', () => ({
  // Mirror the real AuthContext shape: `supabaseUser` is the server identity
  // the page gates on (local `user` stubs alone must not unlock the form).
  useAuth: () => ({ user: authMock.user, supabaseUser: authMock.user, isLoading: authMock.isLoading }),
}));

const VALID_KEY = 'sk-or-v1-' + 'x'.repeat(30);

function mockFetch(handler: (url: string, init?: RequestInit) => Promise<Response>) {
  const fn = vi.fn(handler);
  vi.stubGlobal('fetch', fn);
  return fn;
}

const json = (body: unknown, status = 200) =>
  new Response(JSON.stringify(body), { status, headers: { 'Content-Type': 'application/json' } });

beforeEach(() => {
  routerMock.replace.mockReset();
  routerMock.push.mockReset();
  authMock.user = { id: 'user-1' };
  authMock.isLoading = false;
});

// ─── tests ─────────────────────────────────────────────────────────────────

describe('Connect AI onboarding page', () => {
  it('redirects unauthenticated visitors to the login page', async () => {
    authMock.user = null;
    render(<ConnectAiPage />);
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/auth/login?next=/connect-ai'));
  });

  it('renders step 1 with the exact title, subtitle and actions', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    expect(await screen.findByRole('heading', { name: 'Connect your AI' })).toBeTruthy();
    expect(
      screen.getByText("Connect your Google Gemini API key to unlock R1 University's AI Tutor."),
    ).toBeTruthy();
    expect(screen.getByText('Open Google AI Studio')).toBeTruthy();
    expect(screen.getByText("I've created my API key")).toBeTruthy();
    expect(screen.getByText(/Google AI Studio will open in a new tab/)).toBeTruthy();
  });

  it('renders the progress indicator with 4 steps and highlights step 1', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    const nav = screen.getByRole('navigation', { name: 'Connection progress' });
    expect(nav).toBeTruthy();
    expect(screen.getByText(/^1\. Open Google AI$/).getAttribute('aria-current')).toBe('step');
  });

  it('opens the Gemini URL in a new tab with safe rel', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    const link = await screen.findByRole('link', { name: /Open Google AI Studio/ });
    expect(link.getAttribute('href')).toBe('https://aistudio.google.com/app/apikey');
    expect(link.getAttribute('target')).toBe('_blank');
    expect(link.getAttribute('rel')).toContain('noopener noreferrer');
  });

  it('walks forward through all 4 steps and backward', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });

    fireEvent.click(screen.getByText("I've created my API key"));
    expect(await screen.findByRole('heading', { name: 'Complete Google verification' })).toBeTruthy();

    fireEvent.click(screen.getByText('Continue'));
    expect(await screen.findByRole('heading', { name: 'Create your Gemini API key' })).toBeTruthy();

    fireEvent.click(screen.getByText("I've copied my API key"));
    expect(await screen.findByRole('heading', { name: 'Connect your API key' })).toBeTruthy();

    fireEvent.click(screen.getByText('Back'));
    expect(await screen.findByRole('heading', { name: 'Create your Gemini API key' })).toBeTruthy();
  });

  it('shows the step 4 API key input masked with a working show/hide toggle', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));

    const input = await screen.findByLabelText('Gemini API Key');
    expect(input.getAttribute('type')).toBe('password');
    fireEvent.click(screen.getByRole('button', { name: 'Show API key' }));
    expect(input.getAttribute('type')).toBe('text');
  });

  it('keeps Test connection disabled for empty or malformed keys', async () => {
    mockFetch(() => Promise.resolve(json({ connected: false })));
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));

    const button = await screen.findByRole('button', { name: 'Test connection' });
    expect((button as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: 'sk-invalid' } });
    expect((screen.getByRole('button', { name: 'Test connection' }) as HTMLButtonElement).disabled).toBe(true);

    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
    expect((screen.getByRole('button', { name: 'Test connection' }) as HTMLButtonElement).disabled).toBe(false);
  });

  it('shows the success screen after a successful connection and routes first-timers to /welcome', async () => {
    const fetchMock = mockFetch((url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.check) return Promise.resolve(json({ connected: false }));
      return Promise.resolve(json({ connected: true, onboarded: false }));
    });
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));

    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));

    expect(await screen.findByRole('heading', { name: 'Your AI Tutor is ready.' })).toBeTruthy();
    expect(screen.getByText('R1 University is connected to Google Gemini.')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Open AI Tutor' })).toBeTruthy();

    fireEvent.click(screen.getByRole('button', { name: 'Open AI Tutor' }));
    expect(routerMock.push).toHaveBeenCalledWith('/welcome');

    const sentBodies = fetchMock.mock.calls
      .filter(([, i]) => i?.method === 'POST')
      .map(([, i]) => JSON.parse(String(i?.body)));
    expect(sentBodies.some((b) => b.apiKey === VALID_KEY.trim())).toBe(true);
  });

  it('routes returning (onboarded) users to /ai-tutor after success', async () => {
    mockFetch((url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.check) return Promise.resolve(json({ connected: false }));
      return Promise.resolve(json({ connected: true, onboarded: true }));
    });
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));
    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));
    fireEvent.click(await screen.findByRole('button', { name: 'Open AI Tutor' }));
    expect(routerMock.push).toHaveBeenCalledWith('/ai-tutor');
  });

  it('shows only the generic error message when the connection fails', async () => {
    const fetchMock = mockFetch((url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.check) return Promise.resolve(json({ connected: false }));
      // Simulate an upstream 401 with a scary raw body — must never surface.
      return Promise.resolve(
        json({ error: '401 invalid bearer token: <raw secret payload>' }, 400),
      );
    });
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));
    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));

    const alert = await screen.findByRole('alert');
    expect(alert.textContent).toContain(CONNECT_AI_ERROR_MESSAGE);
    expect(alert.textContent).not.toContain('invalid bearer token');
    expect(alert.textContent).not.toContain('raw secret payload');
    expect(screen.queryByRole('heading', { name: 'Your AI Tutor is ready.' })).toBeNull();
    expect(fetchMock).toHaveBeenCalled();
  });

  it('never stores the key in localStorage or sessionStorage during the flow', async () => {
    const setItem = vi.spyOn(Storage.prototype, 'setItem');
    const storeSetItem = vi.spyOn(Storage.prototype, 'setItem');
    mockFetch((url, init) => {
      const body = JSON.parse(String(init?.body));
      if (body.check) return Promise.resolve(json({ connected: false }));
      return Promise.resolve(json({ connected: true, onboarded: true }));
    });
    render(<ConnectAiPage />);
    await screen.findByRole('heading', { name: 'Connect your AI' });
    fireEvent.click(screen.getByText("I've created my API key"));
    fireEvent.click(await screen.findByText('Continue'));
    fireEvent.click(await screen.findByText("I've copied my API key"));
    fireEvent.change(screen.getByLabelText('Gemini API Key'), { target: { value: VALID_KEY } });
    fireEvent.click(await screen.findByRole('button', { name: 'Test connection' }));
    await screen.findByRole('heading', { name: 'Your AI Tutor is ready.' });

    expect(setItem).not.toHaveBeenCalled();
    expect(storeSetItem).not.toHaveBeenCalled();
    setItem.mockRestore();
    storeSetItem.mockRestore();
  });

  it('skips onboarding and redirects to /community when already connected', async () => {
    mockFetch(() => Promise.resolve(json({ connected: true })));
    render(<ConnectAiPage />);
    await waitFor(() => expect(routerMock.replace).toHaveBeenCalledWith('/community'));
  });
});