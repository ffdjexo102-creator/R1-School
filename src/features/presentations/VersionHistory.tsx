// ─── R1 Presentation Studio: version history panel (M5) ─────────────────────
// Lists the checkpoints M1 already stored server-side and restores one as a
// single undo step. The server re-validates the snapshot before it is written
// back, so this panel only decides *when*, never *what*.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { usePresentationStore } from './store';
import { deleteVersion, listVersions, renameVersion, restoreVersion } from '@/lib/presentations/client';
import type { VersionRow } from '@/lib/presentations/client';
import { adoptCanonicalVersion } from '@/lib/presentations/canonical-version';
import { useStudio } from './Studio';
import { PRESENTATION_SCHEMA_VERSION } from '@/lib/presentations/schema';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';
import { useI18n } from '@/lib/i18n/provider';

export function VersionHistory() {
  const { presentationId, formatVersion } = useStudio();
  const { commitExternal, undo, canUndo } = usePresentationStore();
  const { t } = useI18n();
  const { open, dialogProps, confirm, close } = useConfirm();
  const [versions, setVersions] = useState<VersionRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [restored, setRestored] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    setLoading(true);
    setError(null);
    try {
      setVersions(await listVersions(presentationId));
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load version history.');
    } finally {
      setLoading(false);
    }
  }, [presentationId]);

  useEffect(() => { void refresh(); }, [refresh]);

  const restore = useCallback(async (v: VersionRow) => {
    setBusy(v.id);
    setError(null);
    setRestored(null);
    try {
      const res = await restoreVersion(presentationId, v.id);
      commitExternal(res.document, `Restore version ${v.version}`);
      // The restore wrote this exact document as the new row version: adopt
      // it as the canonical merge base so the next autosave CASes against it.
      if (res.version >= 1) adoptCanonicalVersion(presentationId, res.version, res.document);
      setRestored(`Restored v${v.version}.`);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not restore version.');
    } finally {
      setBusy(null);
    }
  }, [presentationId, commitExternal, refresh]);

  // M9: checkpoints are manageable, not just restorable.
  const rename = useCallback(async (v: VersionRow) => {
    const label = window.prompt('Checkpoint name', v.label || `Checkpoint ${v.version}`);
    if (label === null) return;
    setBusy(v.id);
    setError(null);
    try {
      await renameVersion(presentationId, v.id, label);
      await refresh();
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not rename version.');
    } finally {
      setBusy(null);
    }
  }, [presentationId, refresh]);

  const remove = useCallback((v: VersionRow) => {
    confirm({
      title: t('studio.filmstrip.delete'),
      message: t('studio.version.deleteConfirm', { version: v.version }),
      confirmLabel: t('common.delete'),
      destructive: true,
      onConfirm: async () => {
        setBusy(v.id);
        setError(null);
        try {
          await deleteVersion(presentationId, v.id);
          await refresh();
        } catch (e) {
          setError(e instanceof Error ? e.message : 'Could not delete version.');
        } finally {
          setBusy(null);
        }
      },
    });
  }, [presentationId, refresh, confirm, t]);

  return (
    <div className="space-y-2 p-3 text-xs" aria-label="Version history">
      <div className="flex items-center justify-between gap-2">
        <h2 className="text-sm font-semibold text-[var(--color-text-primary)]">Version history</h2>
        <span className="flex items-center gap-1.5">
          <span
            className="rounded border border-[var(--color-border-control)] px-1.5 py-0.5 text-[10px] text-[var(--color-text-secondary)]"
            title={`Document format v${formatVersion ?? PRESENTATION_SCHEMA_VERSION} (this build writes v${PRESENTATION_SCHEMA_VERSION})`}
            data-testid="format-version"
          >
            format v{formatVersion ?? PRESENTATION_SCHEMA_VERSION}
          </span>
          <button
            onClick={() => void refresh()}
            className="rounded border border-[var(--color-border-control)] px-2 py-0.5 text-[11px] text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)]"
          >
            Refresh
          </button>
        </span>
      </div>
      {loading && <p className="text-[var(--color-text-secondary)]">Loading history…</p>}
      {!loading && versions.length === 0 && (
        <p className="text-[var(--color-text-secondary)]">No checkpoints yet. Use Snapshot in the toolbar before risky edits.</p>
      )}
      <ul className="space-y-1.5">
        {versions.map((v) => (
          <li key={v.id} className="rounded border border-[var(--color-border)] p-2">
            <div className="flex items-center justify-between gap-1">
              <span className="font-medium text-[var(--color-text-primary)]">v{v.version}</span>
              <span className="flex items-center gap-1">
                <button
                  onClick={() => void restore(v)}
                  disabled={busy !== null}
                  className="rounded border border-[var(--color-border-control)] px-2 py-0.5 text-[11px] text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)] disabled:opacity-50"
                >
                  {busy === v.id ? 'Working…' : 'Restore'}
                </button>
                <button
                  onClick={() => void rename(v)}
                  disabled={busy !== null}
                  aria-label={`Rename checkpoint ${v.version}`}
                  className="rounded border border-[var(--color-border-control)] px-1.5 py-0.5 text-[11px] text-[var(--color-text-primary)] hover:bg-[var(--color-background-hover)] disabled:opacity-50"
                >Rename</button>
                <button
                  onClick={() => void remove(v)}
                  disabled={busy !== null}
                  aria-label={`Delete checkpoint ${v.version}`}
                  className="rounded border border-[var(--color-border-control)] px-1.5 py-0.5 text-[11px] text-[var(--color-error)] hover:bg-[var(--color-error-muted)] disabled:opacity-50"
                >Delete</button>
              </span>
            </div>
            <p className="mt-0.5 truncate text-[var(--color-text-secondary)]">{v.label || 'Untitled checkpoint'}</p>
            <p className="text-[var(--color-text-disabled)]">{new Date(v.created_at).toLocaleString()}</p>
          </li>
        ))}
      </ul>
      {restored && (
        <p className="rounded bg-[var(--color-success-muted)] p-2 text-[var(--color-on-success-muted)]" role="status">
          {restored} {canUndo && <button onClick={undo} className="ms-2 underline">Undo</button>}
        </p>
      )}
      {error && (
        <p className="rounded bg-[var(--color-error-muted)] p-2 text-[var(--color-on-error-muted)]" role="alert">
          {error}
        </p>
      )}
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}
