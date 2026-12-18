'use client';

// ─── R1 University: settings · Dashboards section ────────────────────────────
// Integration E — the seven-entry desktop sidebar carries no Teacher/Admin
// rows, so Settings is the role-aware way into the staff dashboards.
//
// Which tiles render follows the shared navigation registry's role gates
// (isNavItemAllowed — the same `allowed` lists the sidebar itself uses), so
// there is no second role table. The routes stay guarded server-side by the
// middleware and the server RBAC helpers; this section only mirrors what the
// server already enforces, it never grants access the server would deny.

import React from 'react';
import Link from 'next/link';
import { ArrowUpRight } from 'lucide-react';
import { useAuth } from '@/context/AuthContext';
import { useI18n } from '@/lib/i18n/provider';
import { isNavItemAllowed, navItemById, type NavItem } from '@/lib/navigation';
import { R1Section } from '@/components/r1/R1';

/** The dashboard destinations the server guards, in ascending staff order. */
const DASHBOARD_ITEM_IDS = ['dashboard', 'teacher', 'admin'] as const;

// Phone: hairline rows with a 44px tap target (the index language the rest of
// the mobile settings uses). Desktop (md:) restores the original rounded tiles
// exactly as they were — nothing about the wide layout changes.
const tileClass =
  'group flex min-h-[44px] items-center justify-between gap-3 border-b border-[var(--color-border)] py-3.5 text-[13px] font-medium text-[var(--color-text-primary)] transition-colors hover:bg-[var(--color-overlay-hover)] md:min-h-0 md:rounded-[var(--radius-element,8px)] md:border md:border-[var(--color-border)] md:bg-[var(--color-background-card)] md:px-4 md:py-3 md:hover:border-[var(--color-border-emphasized)]';

export function DashboardsSection() {
  const { user } = useAuth();
  const { t } = useI18n();

  const items = DASHBOARD_ITEM_IDS.map((id) => navItemById(id))
    .filter((item): item is NavItem => Boolean(item))
    .filter((item) => isNavItemAllowed(item, user?.roles));

  return (
    <R1Section label={t('settings.nav.dashboards')} hint={t('settings.dashboards.lede')}>
      <div className="grid grid-cols-1 gap-0 pt-2 md:grid-cols-2 md:gap-3">
        {items.map((item) => (
          <Link key={item.id} href={item.href} className={tileClass}>
            <span className="truncate">{t(item.labelKey)}</span>
            <ArrowUpRight
              className="h-3.5 w-3.5 shrink-0 text-[var(--color-text-disabled)] transition-colors group-hover:text-[var(--color-text-primary)]"
              aria-hidden="true"
            />
          </Link>
        ))}
      </div>
    </R1Section>
  );
}
