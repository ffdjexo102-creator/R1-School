import type { Metadata } from 'next';
import { TheiaStudioHost } from '@/features/studio/host/TheiaStudioHost';

export const metadata: Metadata = {
  title: 'R1 Studio',
  description: 'R1 Studio — professional IDE powered by Eclipse Theia. Build, run and publish on R1 University.',
};

/**
 * R1 Studio — Theia host page.
 *
 * This page NO LONGER renders the old custom editor (src/features/studio/workbench).
 * That implementation is decommissioned and lives in src/features/studio/_legacy.
 *
 * The workbench is now the Eclipse Theia browser app (r1-studio/browser-app),
 * hosted same-origin via /api/studio/theia-proxy. See r1-studio/README.md.
 *
 * Auth + Welcome gate are enforced by middleware (WELCOME_GATED_PREFIXES includes /studio);
 * this component only decides whether to iframe Theia or show the setup guide.
 */
export default function StudioPage() {
  return <TheiaStudioHost />;
}
