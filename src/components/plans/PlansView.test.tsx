// @vitest-environment jsdom
import { describe, it, expect, vi, beforeEach, afterEach } from 'vitest';
import { render, screen, fireEvent, waitFor, cleanup } from '@testing-library/react';
import { readFileSync } from 'node:fs';
import path from 'node:path';

vi.mock('next/link', () => ({
  default: ({ href, children, className }: any) => (
    <a href={typeof href === 'string' ? href : '#'} className={className}>
      {children}
    </a>
  ),
}));

import PlansView from './PlansView';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string) {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

beforeEach(() => {
  // No backend in jsdom — component must degrade gracefully (empty catch)
  vi.stubGlobal('fetch', vi.fn().mockRejectedValue(new Error('no server')));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('PlansView — billing selector and launch trial UI', () => {
  it('renders all four plans with monthly prices by default', async () => {
    render(<PlansView />);
    expect(await screen.findByText('Choose your plan')).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Free' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Max' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'X-Max' })).toBeTruthy();
    expect(screen.getByRole('heading', { name: 'Ultra Max' })).toBeTruthy();
    // Monthly defaults during launch: "Free during launch • then <price>"
    expect(screen.getAllByText(/then 20 DH/)).toHaveLength(1);
    expect(screen.getAllByText(/then 50 DH/)).toHaveLength(1);
    expect(screen.getAllByText(/then 100 DH/)).toHaveLength(1);
  });

  it('shows launch trial banner and trial CTAs while launch is active', async () => {
    render(<PlansView />);
    // Sept 7–14 2026 window: active when tests run during launch.
    // Banner carries the full sentence; per-card badges carry the short label.
    const banner = await screen.findByText(
      /all paid plans free during launch/
    );
    expect(banner).toBeTruthy();
    const badges = await screen.findAllByText('7-Day Launch Trial');
    expect(badges.length).toBe(3); // one per paid plan card
    const trials = await screen.findAllByText('Start free trial');
    expect(trials.length).toBe(3); // all paid plans
  });

  it('marks X-MAX as recommended', async () => {
    render(<PlansView />);
    expect(await screen.findByText('Recommended')).toBeTruthy();
  });

  it('3-month selector applies 3% discount pricing', async () => {
    render(<PlansView />);
    await screen.findByText('Choose your plan');
    fireEvent.click(screen.getByRole('button', { name: /3 Months/ }));
    // During launch trial each discounted price renders twice per card:
    // "Free during launch • then <price>" + strikethrough "<original> → <price>".
    expect(await screen.findAllByText(/58\.20 DH/)).toHaveLength(2);
    expect(await screen.findAllByText(/145\.50 DH/)).toHaveLength(2);
    await waitFor(() => {
      expect(screen.getAllByText(/291 DH/).length).toBeGreaterThan(0);
    });
  });

  it('yearly selector applies 5% discount pricing', async () => {
    render(<PlansView />);
    await screen.findByText('Choose your plan');
    fireEvent.click(screen.getByRole('button', { name: /Yearly/ }));
    expect(await screen.findAllByText(/228 DH/)).toHaveLength(2);
    expect(await screen.findAllByText(/570 DH/)).toHaveLength(2);
    await waitFor(() => {
      expect(screen.getAllByText(/1,140 DH/).length).toBeGreaterThan(0);
    });
  });

  it('states no payment required and no auto-charge during launch', async () => {
    render(<PlansView />);
    // One disclaimer per paid plan card (MAX, X-MAX, ULTRA MAX)
    const notes = await screen.findAllByText(/No payment required during launch/);
    expect(notes.length).toBe(3);
  });
});

describe('Plans wiring — nav and server enforcement (source)', () => {
  it('sidebar links to /plans', () => {
    expect(read('src/components/layout/Sidebar.tsx')).toContain('/plans');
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
