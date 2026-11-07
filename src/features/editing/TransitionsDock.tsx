'use client';

// ─── Studio dock: transitions browser + bulk apply ───────────────────────────
// Discovery from the local registry (offline-capable, shipped in bundle);
// configuration applies authoritative `set_slide_transition` commands —
// including `applyToAll`, which commits every slide in ONE undo step.
// Preview runs the real keyframe from the shared motion bundle.

import { useState } from 'react';
import { usePresentationStore } from '@/features/presentations/store';
import { MOTION_KEYFRAMES_CSS, slideTransitionCss } from '@/lib/presentations/motion';
import { createSlide } from '@/lib/presentations/schema';
import { getTransition, listTransitions } from '@/lib/transitions/transitions';

export function TransitionsDock() {
  const { doc, selection, dispatch, readOnly } = usePresentationStore();
  const [query, setQuery] = useState('');
  const [previewId, setPreviewId] = useState('push');
  const slide = selection.slideId ? doc.slides.find((s) => s.id === selection.slideId) ?? null : null;

  const items = listTransitions().filter((t) => !query || t.name.toLowerCase().includes(query.toLowerCase()));
  const previewDef = getTransition(previewId);
  const previewCss = (() => {
    if (!previewDef) return null;
    const fake = createSlide();
    fake.transition = previewDef.id as never;
    fake.transitionDuration = previewDef.defaultDuration || 0.5;
    return slideTransitionCss(fake);
  })();

  const applyToSlide = (id: string) => {
    if (!slide || readOnly) return;
    const def = getTransition(id);
    if (!def) return;
    dispatch({
      type: 'set_slide_transition',
      label: `Transition: ${def.name}`,
      payload: { slideId: slide.id, transition: id, duration: def.defaultDuration || undefined },
    });
  };

  const applyToAll = (id: string) => {
    if (readOnly) return;
    const def = getTransition(id);
    if (!def) return;
    dispatch({
      type: 'set_slide_transition',
      label: `Apply transition to all: ${def.name}`,
      payload: { applyToAll: true, transition: id, duration: def.defaultDuration || undefined },
    });
  };

  return (
    <div data-testid="transitions-dock" style={{ padding: 12, fontSize: 13, display: 'grid', gap: 10 }}>
      <input
        placeholder="Filter effects…"
        value={query}
        onChange={(e) => setQuery(e.target.value)}
        style={{ width: '100%', padding: '6px 8px', border: '1px solid #e5e7eb', borderRadius: 6 }}
      />
      {/* Live preview strip: real keyframe from the shared bundle. */}
      <div style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 10, textAlign: 'center' }}>
        <style>{MOTION_KEYFRAMES_CSS}</style>
        <div
          key={previewId}
          data-testid="transition-preview"
          style={{
            height: 44,
            borderRadius: 6,
            background: 'linear-gradient(135deg,#2563eb,#7c3aed)',
            display: 'grid',
            placeItems: 'center',
            color: '#fff',
            ...(previewCss ? { animation: previewCss } : {}),
          }}
        >
          {previewDef?.name ?? ''}
        </div>
        {previewDef?.compat === 'approximated' && (
          <div style={{ fontSize: 11, color: '#b45309', marginTop: 6 }}>Approximated: {previewDef.approximatedNote}</div>
        )}
      </div>
      <div style={{ display: 'grid', gap: 4, maxHeight: 260, overflowY: 'auto' }}>
        {items.map((t) => (
          <div key={t.id} style={{ display: 'flex', alignItems: 'center', gap: 6, padding: '4px 6px', borderRadius: 6, background: previewId === t.id ? '#eff6ff' : undefined }}>
            <button
              data-testid={`t-${t.id}`}
              onClick={() => setPreviewId(t.id)}
              style={{ flex: 1, textAlign: 'left', fontSize: 13, background: 'none', border: 'none', cursor: 'pointer' }}
            >
              {t.name} <span style={{ color: '#9ca3af', fontSize: 11 }}>{t.category}{t.compat === 'approximated' ? ' · ~' : ''}</span>
            </button>
            <button
              data-testid={`t-apply-${t.id}`}
              disabled={readOnly || !slide}
              onClick={() => applyToSlide(t.id)}
              title="Apply to current slide"
            >
              Apply
            </button>
            <button
              data-testid={`t-apply-all-${t.id}`}
              disabled={readOnly}
              onClick={() => applyToAll(t.id)}
              title="Apply to all slides (one undo step)"
            >
              All
            </button>
          </div>
        ))}
      </div>
    </div>
  );
}
