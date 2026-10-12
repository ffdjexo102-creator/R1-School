'use client';

/**
 * R1 University — Global Quick Note mount.
 *
 * Rendered from `AppShell` alongside `GlobalQuickAI`, inside the
 * authenticated app chrome only. Returns null for signed-out visitors so the
 * trigger never appears on public/auth surfaces.
 */

import { useAuth } from '@/context/AuthContext';
import { QuickNoteProvider } from '@/context/QuickNoteContext';
import { QuickNoteTrigger } from '@/components/quick-note/QuickNoteTrigger';
import { QuickNotePanel } from '@/components/quick-note/QuickNotePanel';

export function GlobalQuickNote() {
  const { isAuthenticated } = useAuth();

  if (!isAuthenticated) return null;

  return (
    <QuickNoteProvider>
      <QuickNoteTrigger />
      <QuickNotePanel />
    </QuickNoteProvider>
  );
}
