'use client';

// ─── Studio dock: Visual tab ─────────────────────────────────────────────────
// Properties panel + transitions browser, one tab. Selection context comes
// from the shared store; every control dispatches real commands.

import { usePresentationStore } from '@/features/presentations/store';
import { VisualPropertiesPanel } from './VisualPropertiesPanel';
import { TransitionsDock } from './TransitionsDock';

export function VisualDock() {
  const { doc, selection, dispatch, readOnly } = usePresentationStore();
  const slide = selection.slideId ? doc.slides.find((s) => s.id === selection.slideId) ?? null : null;
  const selectedId = selection.elementIds[0] ?? null;

  return (
    <div style={{ display: 'grid', gap: 4, height: '100%', overflowY: 'auto' }}>
      <VisualPropertiesPanel slide={slide} selectedId={selectedId} dispatch={dispatch} readOnly={readOnly} />
      <div style={{ borderTop: '1px solid #e5e7eb', paddingTop: 8, fontSize: 13, fontWeight: 600, paddingLeft: 12 }}>
        Transitions
      </div>
      <TransitionsDock />
    </div>
  );
}
