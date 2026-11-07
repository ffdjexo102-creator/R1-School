'use client';

// ─── Visual Editing: right-click context menu ────────────────────────────────
// Scoped to the editing surface: attached via onContextMenu on the slide
// wrapper only — browser menus elsewhere are untouched. Every action emits
// a patch-engine command (or a store selection change), never DOM writes.

import { useCallback, useEffect, useRef, useState } from 'react';
import type { Command } from '@/lib/presentations/commands';
import type { Slide } from '@/lib/presentations/schema';
import {
  buildDeletePatch,
  buildDuplicatePatch,
  buildLayerPatch,
  buildLockPatch,
} from '@/lib/editing/patch-engine';

interface EditContextMenuProps {
  slide: Slide | null;
  selectedId: string | null;
  dispatch: (cmd: Command) => void;
  /** True in link-shared view/comment roles — menu renders nothing. */
  readOnly?: boolean;
  children: React.ReactNode;
}

export function EditContextMenu({ slide, selectedId, dispatch, readOnly, children }: EditContextMenuProps) {
  const [menu, setMenu] = useState<{ x: number; y: number } | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);

  const onContextMenu = useCallback(
    (e: React.MouseEvent) => {
      e.preventDefault();
      if (readOnly) return;
      setMenu({ x: e.clientX, y: e.clientY });
    },
    [readOnly]
  );

  useEffect(() => {
    if (!menu) return;
    const close = () => setMenu(null);
    window.addEventListener('click', close);
    window.addEventListener('blur', close);
    return () => {
      window.removeEventListener('click', close);
      window.removeEventListener('blur', close);
    };
  }, [menu]);

  const run = (result: ReturnType<typeof buildDeletePatch>) => {
    if (result.ok) result.commands.forEach(dispatch);
    setMenu(null);
  };

  if (!slide) return <>{children}</>;

  const el = selectedId ? slide.elements.find((e) => e.id === selectedId) : null;
  const locked = !!(el as { locked?: boolean } | undefined)?.locked;

  return (
    <div ref={rootRef} onContextMenu={onContextMenu} style={{ position: 'relative', width: '100%', height: '100%' }}>
      {children}
      {menu && (
        <div
          data-testid="edit-context-menu"
          onClick={(e) => e.stopPropagation()}
          style={{
            position: 'fixed',
            left: menu.x,
            top: menu.y,
            zIndex: 100,
            minWidth: 200,
            background: '#fff',
            border: '1px solid #e5e7eb',
            borderRadius: 8,
            boxShadow: '0 10px 30px rgba(0,0,0,.15)',
            padding: 6,
            fontSize: 13,
          }}
        >
          {!selectedId && <div style={{ padding: '6px 10px', color: '#6b7280' }}>No element selected</div>}
          {selectedId && (
            <>
              <button data-testid="menu-duplicate" onClick={() => run(buildDuplicatePatch(slide, selectedId))}>Duplicate</button>
              <button data-testid="menu-delete" onClick={() => run(buildDeletePatch(slide, selectedId))}>Delete</button>
              <button data-testid="menu-lock" onClick={() => run(buildLockPatch(slide, selectedId, !locked))}>{locked ? 'Unlock' : 'Lock'}</button>
              <button data-testid="menu-forward" onClick={() => run(buildLayerPatch(slide, selectedId, 'forward'))}>Bring Forward</button>
              <button data-testid="menu-backward" onClick={() => run(buildLayerPatch(slide, selectedId, 'backward'))}>Send Backward</button>
            </>
          )}
          <div style={{ borderTop: '1px solid #eee', marginTop: 4, paddingTop: 4, color: '#9ca3af', fontSize: 11, paddingLeft: 10 }}>
            Edit / Properties: use the properties panel
          </div>
        </div>
      )}
    </div>
  );
}
