import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';

// Sidebar/navigation wiring is covered by source assertions in this repo (see
// PlansView.test.tsx "Plans wiring — nav and server enforcement (source)" and
// scripts/run-e2e-audit.js). The Presentation Studio entry must be discoverable
// on both the desktop sidebar and the mobile "More" sheet, and must not disturb
// the existing items or their active-state helpers.

const SIDEBAR = 'src/components/layout/Sidebar.tsx';
const MOBILE = 'src/components/layout/MobileBottomNav.tsx';

const sidebar = readFileSync(SIDEBAR, 'utf8');
const mobile = readFileSync(MOBILE, 'utf8');

describe('Presentation Studio navigation entry', () => {
  it('adds the desktop sidebar item with the existing icon convention', () => {
    expect(sidebar).toContain("{ name: 'Presentation Studio', href: '/presentations', icon: Presentation }");
    expect(sidebar).toMatch(/import \{[^}]*\bPresentation\b[^}]*\} from 'lucide-react';/);
  });

  it('sits with the other main learning/workspace items, above Progress', () => {
    const nav = sidebar.slice(sidebar.indexOf('const navigation = ['), sidebar.indexOf('const secondaryNavigation'));
    expect(nav).toContain("href: '/presentations'");
    expect(nav.indexOf("href: '/presentations'")).toBeGreaterThan(nav.indexOf("href: '/lab'"));
    expect(nav.indexOf("href: '/presentations'")).toBeLessThan(nav.indexOf("href: '/gamification'"));
  });

  it('adds the mobile "More" sheet entry without changing the five primary slots', () => {
    expect(mobile).toContain("{ href: '/presentations', label: 'Presentation Studio', icon: Presentation }");
    const start = mobile.indexOf('const PRIMARY_ITEMS = [');
    const primary = mobile.slice(start, mobile.indexOf('];', start));
    expect(primary).not.toContain('/presentations');
    expect((primary.match(/\{ href:/g) ?? []).length).toBe(4);
  });

  it('keeps the existing active-state detection and role gating untouched', () => {
    expect(sidebar).toContain("pathname === href || pathname.startsWith(href + '/')");
    expect(mobile).toContain("pathname === href || (href !== '/dashboard' && pathname.startsWith(href))");
    // No role gate on the new entry: visible to every authenticated user.
    const item = sidebar.split('\n').find((l) => l.includes("name: 'Presentation Studio'"));
    expect(item).toBeDefined();
    expect(item).not.toContain('allowed:');
    expect(item).not.toContain('isBeta');
    expect(sidebar).toContain('staffNavigation');
  });

  it('preserves every pre-existing navigation destination', () => {
    for (const href of ['/dashboard', '/lessons', '/lab', '/gamification', '/plans', '/ai-tutor', '/chat', '/community', '/profile', '/settings', '/teacher', '/admin']) {
      expect(sidebar).toContain(`href: '${href}'`);
    }
    for (const href of ['/dashboard', '/lessons', '/ai-tutor', '/chat', '/lab', '/gamification', '/plans', '/community', '/profile', '/settings']) {
      expect(mobile).toContain(`href: '${href}'`);
    }
  });
});
