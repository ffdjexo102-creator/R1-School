import type { Metadata } from 'next';
import { StudioWorkbench } from '@/features/studio/workbench/StudioWorkbench';

export const metadata: Metadata = {
  title: 'R1 Studio — Workbench',
  description: 'The R1 University IDE: build, preview and publish projects.',
};

/**
 * R1 Studio — the workbench page. Authentication and the Welcome gate are
 * enforced by middleware (welcome-gated prefix); this component renders the
 * local-first IDE shell.
 */
export default function StudioPage() {
  return <StudioWorkbench />;
}
