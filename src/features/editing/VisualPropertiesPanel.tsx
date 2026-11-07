'use client';

// ─── Visual Editing: properties panel ────────────────────────────────────────
// Only reliably editable properties (per the registry classification) are
// exposed. Every control emits a patch-engine command.

import { useState } from 'react';
import type { Command } from '@/lib/presentations/commands';
import type { Slide } from '@/lib/presentations/schema';
import { propertyClass } from '@/lib/editing/patch-engine';
import {
  buildAppearancePatch,
  buildImagePatch,
  buildMovePatch,
  buildPlaybackPatch,
  buildResizePatch,
  buildRunPatch,
  buildTextPatch,
} from '@/lib/editing/patch-engine';
import { readPlayback } from '@/lib/files/media';

interface VisualPropertiesPanelProps {
  slide: Slide | null;
  selectedId: string | null;
  dispatch: (cmd: Command) => void;
  readOnly?: boolean;
}

function MediaControls({ slide, el, dispatch, disabled }: { slide: import('@/lib/presentations/schema').Slide; el: import('@/lib/presentations/schema').PresentationElement; dispatch: (c: import('@/lib/presentations/commands').Command) => void; disabled: boolean }) {
  const pb = readPlayback(el);
  const patch = (media: Record<string, unknown>) => {
    const r = buildPlaybackPatch(slide, el.id, { media });
    if (r.ok) r.commands.forEach(dispatch);
  };
  return (
    <fieldset disabled={disabled} style={{ border: '1px solid #e5e7eb', borderRadius: 8, padding: 8 }}>
      <legend style={{ padding: '0 4px' }}>Playback</legend>
      <label style={{ display: 'grid', gap: 2 }}>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="pb-autoplay" checked={pb.autoplay} onChange={(e) => patch({ autoplay: e.target.checked })} /> Autoplay</span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="pb-loop" checked={pb.loop} onChange={(e) => patch({ loop: e.target.checked })} /> Loop</span>
        <span style={{ display: 'flex', gap: 6, alignItems: 'center' }}><input type="checkbox" data-testid="pb-muted" checked={pb.muted} onChange={(e) => patch({ muted: e.target.checked })} /> Muted</span>
      </label>
      <label style={{ display: 'block', marginTop: 6 }}>
        Volume (0–1)
        <input type="number" min={0} max={1} step={0.1} data-testid="pb-volume" defaultValue={pb.volume} onBlur={(e) => patch({ volume: Number(e.target.value) })} style={{ width: '100%', marginTop: 4 }} />
      </label>
      <label style={{ display: 'block', marginTop: 6 }}>
        Start (seconds)
        <input type="number" min={0} data-testid="pb-start" defaultValue={pb.start} onBlur={(e) => patch({ start: Number(e.target.value) })} style={{ width: '100%', marginTop: 4 }} />
      </label>
    </fieldset>
  );
}

export function VisualPropertiesPanel({ slide, selectedId, dispatch, readOnly }: VisualPropertiesPanelProps) {
  const [draftText, setDraftText] = useState<string | null>(null);
  const [draftUrl, setDraftUrl] = useState<string | null>(null);
  const el = slide && selectedId ? slide.elements.find((e) => e.id === selectedId) : null;

  if (!el) {
    return <div data-testid="props-empty" style={{ padding: 12, color: '#6b7280', fontSize: 13 }}>Select an element to edit.</div>;
  }
  const locked = !!(el as { locked?: boolean }).locked;
  const run = (r: ReturnType<typeof buildTextPatch>) => {
    if (r.ok) r.commands.forEach(dispatch);
  };

  return (
    <div data-testid="visual-properties" style={{ padding: 12, display: 'grid', gap: 10, fontSize: 13 }}>
      <div style={{ color: '#6b7280' }}>
        {el.kind} · {el.id}
        {locked ? ' · locked' : ''}
      </div>

      {propertyClass(el.kind, 'text') === 'editable' && (el.text || el.kind !== 'image') && (
        <label>
          Text
          <textarea
            data-testid="prop-text"
            rows={3}
            disabled={readOnly || locked}
            value={draftText ?? (el.text?.paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n') ?? '')}
            onChange={(e) => setDraftText(e.target.value)}
            onBlur={(e) => {
              run(buildTextPatch(slide!, el.id, e.target.value));
              setDraftText(null);
            }}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>
      )}

      {propertyClass(el.kind, 'fontSize') === 'editable' && (
        <label>
          Font size (px)
          <input
            data-testid="prop-fontsize"
            type="number"
            min={1}
            max={800}
            disabled={readOnly || locked}
            defaultValue={el.text?.paragraphs[0]?.runs[0]?.fontSize ?? 20}
            onBlur={(e) => run(buildRunPatch(slide!, el.id, { fontSize: Number(e.target.value) }))}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>
      )}

      {(el.kind === 'image' || el.kind === 'image-slot') && propertyClass(el.kind, 'imageUrl') === 'editable' && (
        <label>
          Image URL
          <input
            data-testid="prop-imageurl"
            disabled={readOnly || locked}
            value={draftUrl ?? (el.imageUrl ?? '')}
            onChange={(e) => setDraftUrl(e.target.value)}
            onBlur={(e) => {
              run(buildImagePatch(slide!, el.id, e.target.value));
              setDraftUrl(null);
            }}
            style={{ width: '100%', marginTop: 4 }}
          />
        </label>
      )}

      {el.kind === 'media-frame' && (
        <MediaControls slide={slide!} el={el as never} dispatch={dispatch} disabled={readOnly || locked} />
      )}

      <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 8 }}>
        {(['x', 'y', 'w', 'h'] as const).map((axis) => (
          <label key={axis}>
            {axis === 'x' ? 'X' : axis === 'y' ? 'Y' : axis === 'w' ? 'Width' : 'Height'}
            <input
              data-testid={`prop-${axis}`}
              type="number"
              disabled={readOnly || locked}
              defaultValue={Math.round(el[axis])}
              onBlur={(e) => {
                const v = Number(e.target.value);
                if (!Number.isFinite(v)) return;
                if (axis === 'x' || axis === 'y') {
                  run(buildMovePatch(slide!, el.id, axis === 'x' ? v : el.x, axis === 'y' ? v : el.y));
                } else {
                  run(buildResizePatch(slide!, el.id, axis === 'w' ? v : el.w, axis === 'h' ? v : el.h));
                }
              }}
              style={{ width: '100%', marginTop: 4 }}
            />
          </label>
        ))}
      </div>

      <label>
        Opacity (0–1)
        <input
          data-testid="prop-opacity"
          type="number"
          min={0}
          max={1}
          step={0.1}
          disabled={readOnly || locked}
          defaultValue={(el.appearance as { opacity?: number } | undefined)?.opacity ?? 1}
          onBlur={(e) => run(buildAppearancePatch(slide!, el.id, { opacity: Number(e.target.value) }))}
          style={{ width: '100%', marginTop: 4 }}
        />
      </label>

      <label>
        Border radius (px)
        <input
          data-testid="prop-radius"
          type="number"
          min={0}
          max={500}
          disabled={readOnly || locked}
          defaultValue={(el.appearance as { radius?: number } | undefined)?.radius ?? 0}
          onBlur={(e) => run(buildAppearancePatch(slide!, el.id, { radius: Number(e.target.value) }))}
          style={{ width: '100%', marginTop: 4 }}
        />
      </label>
    </div>
  );
}
