// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup, within } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: any) => (
    <a href={typeof href === 'string' ? href : '#'} className={className}>
      {children}
    </a>
  ),
}));

// Launch-trial copy is date-gated (Sept 7–14, 2026). Pin the launch module to
// active so these structural assertions don't expire when wall-clock time
// moves past the trial window.
vi.mock('@/lib/plans/launch', () => ({
  isLaunchTrialActive: () => true,
  getLaunchTrialInfo: () => ({
    active: true,
    start: '2026-09-07T00:00:00.000Z',
    end: '2026-09-14T00:00:00.000Z',
    enabled: true,
    daysLeft: 7,
    hoursLeft: 168,
  }),
  getLaunchTrialRemaining: () => ({ active: true, daysLeft: 7, hoursLeft: 168 }),
}));

import PlansView from './PlansView';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

function meResponse(entitlement: object) {
  return {
    ok: true,
    status: 200,
    json: async () => ({ entitlement, launch: { active: true } }),
  };
}

beforeEach(() => {
  // No backend in jsdom by default — component must degrade gracefully
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no server')));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

/** Desktop grid renders all four cards; mobile renders the single preview card. */
function desktop() {
  return within(screen.getByTestId('plan-grid'));
}

function mobile() {
  return within(screen.getByTestId('plan-mobile'));
}

describe('PlansView — page structure', () => {
  it('renders compact intro with eyebrow and heading', async () => {
    render(<PlansView />);
    // No page-level header of its own — the shared shell provides it.
    // A single "Plans" eyebrow remains (shell chrome lives in layout).
    expect(await screen.findByText('Plans')).toBeTruthy();
    expect(
      screen.getByRole('heading', { name: 'Choose the right R1 University plan.' })
    ).toBeTruthy();
    expect(screen.queryByRole('banner')).toBeNull();
  });

  it('renders content only — no viewport wrapper, header, or scroll container', () => {
    const src = read('src/components/plans/PlansView.tsx');
    expect(src).not.toContain('min-h-screen');
    expect(src).not.toContain('<header');
    expect(src).not.toContain('overflow-y-auto');
    expect(src).not.toContain('overflow-hidden');
    expect(src).not.toContain('<main');
  });

  it('shows launch trial notice while launch is active', async () => {
    render(<PlansView />);
    expect(await screen.findByText(/all paid plans free during launch/)).toBeTruthy();
  });

  it('renders all four plans in the desktop grid with monthly prices', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    const grid = desktop();
    expect(grid.getByRole('heading', { name: 'Free' })).toBeTruthy();
    expect(grid.getByRole('heading', { name: 'Max' })).toBeTruthy();
    expect(grid.getByRole('heading', { name: 'X-Max' })).toBeTruthy();
    expect(grid.getByRole('heading', { name: 'Ultra Max' })).toBeTruthy();
    // Monthly defaults during launch: "Free during launch • then <price>"
    expect(grid.getAllByText(/then 20 DH/)).toHaveLength(1);
    expect(grid.getAllByText(/then 50 DH/)).toHaveLength(1);
    expect(grid.getAllByText(/then 100 DH/)).toHaveLength(1);
  });

  it('marks X-MAX as recommended, restrained', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    expect(desktop().getAllByText('Recommended')).toHaveLength(1);
    expect(screen.queryByText(/BEST|Most Popular|🔥/)).toBeNull();
  });

  it('shows trial CTAs and free-during-launch pricing on paid cards', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    const grid = desktop();
    expect(grid.getAllByText('Start free trial')).toHaveLength(3);
    // No per-card badges in the restrained design — launch is communicated
    // through the price context line on each paid card instead.
    expect(grid.getAllByText(/Free during launch/)).toHaveLength(3);
    expect(grid.getAllByText(/No payment required during launch/)).toHaveLength(3);
  });
});

describe('PlansView — billing selector', () => {
  it('3-month selector applies 3% discount pricing', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    fireEvent.click(screen.getByRole('radio', { name: /3 months/ }));
    // Each discounted price renders twice per card:
    // "Free during launch • then <price>" + strikethrough "<original> → <price>".
    const grid = desktop();
    await waitFor(() => {
      expect(grid.getAllByText(/58\.20 DH/)).toHaveLength(2);
    });
    expect(grid.getAllByText(/145\.50 DH/)).toHaveLength(2);
    expect(grid.getAllByText(/291 DH/).length).toBeGreaterThan(0);
  });

  it('yearly selector applies 5% discount pricing', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    fireEvent.click(screen.getByRole('radio', { name: /^Yearly/ }));
    const grid = desktop();
    await waitFor(() => {
      expect(grid.getAllByText(/228 DH/)).toHaveLength(2);
    });
    expect(grid.getAllByText(/570 DH/)).toHaveLength(2);
    expect(grid.getAllByText(/1,140 DH/).length).toBeGreaterThan(0);
  });
});

describe('PlansView — mobile plan selector', () => {
  it('previews one plan at a time, defaulting to recommended', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    const preview = mobile();
    expect(
      preview.getByRole('radio', { name: 'X-Max' })
    ).toHaveProperty('checked', true);
    expect(preview.getByRole('heading', { name: 'X-Max' })).toBeTruthy();
    expect(preview.queryByRole('heading', { name: 'Max' })).toBeNull();
  });

  it('switching preview shows the selected plan card', async () => {
    render(<PlansView />);
    await screen.findByText('Choose the right R1 University plan.');
    fireEvent.click(mobile().getByRole('radio', { name: 'Max' }));
    const preview = mobile();
    expect(preview.getByRole('heading', { name: 'Max' })).toBeTruthy();
    expect(preview.getAllByText(/then 20 DH/).length).toBeGreaterThan(0);
    // Desktop grid is untouched
    expect(desktop().getByRole('heading', { name: 'Ultra Max' })).toBeTruthy();
  });
});

describe('PlansView — current plan', () => {
  it('shows current plan banner and disables its CTA', async () => {
    vi.stubGlobal(
      'fetch',
      vi.fn().mockImplementation((url: string) => {
        if (String(url).includes('/api/plans/me')) {
          return Promise.resolve(
            meResponse({
              plan: 'MAX',
              billingPeriod: '3months',
              status: 'active',
              launchTrialActive: true,
              effectivePlan: 'ULTRA MAX',
            })
          );
        }
        return Promise.reject(new Error('no server'));
      })
    );
    render(<PlansView />);
    const banner = await screen.findByLabelText('Current plan');
    expect(within(banner as HTMLElement).getByText('Max')).toBeTruthy();
    // User's own billing period and price, from server data
    expect(within(banner as HTMLElement).getByText(/58\.20 DH \/ 3 months/)).toBeTruthy();
    // MAX card CTA becomes disabled "Current plan"
    const cta = desktop().getByRole('button', { name: 'Current plan' });
    expect(cta).toHaveProperty('disabled', true);
  });

  it('shows a sign-in hint to guests', async () => {
    // Real guests get an HTTP 401 from /api/plans/me (no session cookie)
    vi.stubGlobal(
      'fetch',
      vi.fn().mockResolvedValue({ ok: false, status: 401, json: async () => ({}) })
    );
    render(<PlansView />);
    expect(await screen.findByText(/Sign in to choose a plan/)).toBeTruthy();
  });
});

describe('PlansView — comparison table', () => {
  it('compares limits and features across plans from real data', async () => {
    render(<PlansView />);
    const table = await screen.findByRole('table');
    const t = within(table as HTMLElement);
    expect(t.getByText('Lessons per month')).toBeTruthy();
    expect(t.getByText('AI Tutor messages per day')).toBeTruthy();
    expect(t.getByText('Lab simulations')).toBeTruthy();
    // Real limit values: FREE 3, MAX 20, X-MAX 50, ULTRA MAX Unlimited
    expect(t.getAllByText('Unlimited').length).toBeGreaterThan(0);
    // Monthly prices follow the billing toggle (default monthly)
    expect(t.getByText('20 DH /mo')).toBeTruthy();
    expect(t.getByText('50 DH /mo')).toBeTruthy();
  });

  it('comparison table is horizontally scrollable on small screens', async () => {
    render(<PlansView />);
    const table = await screen.findByRole('table');
    const wrapper = (table as HTMLElement).parentElement!;
    expect(wrapper.className).toContain('overflow-x-auto');
  });
});

describe('Plans wiring — nav and server enforcement (source)', () => {
  it('sidebar links to /plans', () => {
    // Navigation is declared once in the shared registry; the sidebar and the
    // mobile bar both render from it, so the entry is asserted there.
    expect(read('src/lib/navigation.ts')).toContain("href: '/plans'");
  });

  it('mobile Quick Switcher indexes /plans (parity with sidebar)', () => {
    expect(read('src/lib/navigation.ts')).toContain("href: '/plans'");
    // /plans is not one of the five bar slots; it stays reachable because the
    // switcher indexes every authorized registry item.
    expect(read('src/lib/mobile-navigation.ts')).toContain('ALL_NAV_ITEMS');
  });

  it('lessons creation enforces server-side plan limits', () => {
    const src = read('src/app/api/lessons/route.ts');
    expect(src).toContain('getUserEntitlement');
    expect(src).toContain('lessonsPerMonth');
    expect(src).toContain('Plan limit reached');
  });

  it('no client plan trust — no localStorage/URL plan reads', () => {
    const src = read('src/components/plans/PlansView.tsx');
    expect(src).not.toMatch(/localStorage.*plan|plan.*localStorage/);
    const ent = read('src/lib/plans/entitlements.ts');
    expect(ent).toContain('Do NOT trust client state');
  });
});
