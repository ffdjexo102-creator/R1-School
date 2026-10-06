// ─── R1 Presentation Studio: link-sharing + discussion panels ────────────────
// Owner controls live in the Share panel (visibility, link role, link copy,
// secret rotation). The discussion thread lives in the Comments panel for
// every role: owners read/write through the document (undoable, autosaved),
// link holders through the token-validated comments endpoint. View-only links
// see the thread but cannot post. Nothing here is trusted for security — the
// API routes enforce every role server-side.

'use client';

import React, { useCallback, useEffect, useState } from 'react';
import { usePresentationStore } from './store';
import {
  deleteDeckComment,
  getShareState,
  listSharedComments,
  postSharedComment,
  setShareState,
  type DeckCommentRow,
  type SharedRole,
  type ShareState,
} from '@/lib/presentations/client';
import { canComment } from '@/lib/presentations/sharing';
import { EmptyHint, SelectField, Segmented, TextField, ToolButton } from './editor-ui';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';

/** Small role chip for the Studio header in shared mode. */
export function SharedRoleBadge({ role }: { role: SharedRole }) {
  const { t } = useI18n();
  return (
    <span
      className="hidden shrink-0 items-center rounded-full border border-slate-200 px-2 py-0.5 text-[11px] font-medium text-slate-500 sm:inline-flex dark:border-slate-800 dark:text-slate-400"
      title={t('studio.shared.roleHint')}
    >
      {t(`studio.shared.role.${role}`)}
    </span>
  );
}

function sharedUrl(token: string): string {
  const origin = typeof window !== 'undefined' ? window.location.origin : '';
  return `${origin}/s/${token}`;
}

export function SharePanel({ presentationId }: { presentationId: string }) {
  const { t } = useI18n();
  const [state, setState] = useState<ShareState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);
  const { open, dialogProps, confirm, close } = useConfirm();

  const refresh = useCallback(async () => {
    try {
      setState(await getShareState(presentationId));
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load sharing settings.');
    }
  }, [presentationId]);

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const update = async (input: { visibility: 'private' | 'link'; linkRole?: SharedRole; regenerate?: boolean }) => {
    setBusy(true);
    try {
      setState(await setShareState(presentationId, input));
      setError(null);
      setCopied(false);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not update sharing settings.');
    } finally {
      setBusy(false);
    }
  };

  const copyLink = async (token: string) => {
    const url = sharedUrl(token);
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      setError(url);
    }
  };

  if (error && !state) {
    return (
      <div className="space-y-1.5 p-3">
        <p className="text-xs text-red-600" role="alert">{error}</p>
        <ToolButton label={t('studio.share.retry')} size="xs" onClick={() => void refresh()} />
      </div>
    );
  }
  if (!state) {
    return (
      <div className="space-y-1.5 p-3" aria-live="polite">
        <div className="h-7 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
        <div className="h-7 animate-pulse rounded bg-slate-100 dark:bg-slate-800" />
      </div>
    );
  }

  const link = state.visibility === 'link' && state.token ? sharedUrl(state.token) : null;

  return (
    <div className="space-y-2 p-3" data-testid="share-panel">
      <Segmented
        ariaLabel={t('studio.share.visibility')}
        value={state.visibility}
        options={[
          { value: 'private', label: t('studio.share.private'), title: t('studio.share.privateHint') },
          { value: 'link', label: t('studio.share.link'), title: t('studio.share.linkHint') },
        ]}
        onChange={(v) => void update({ visibility: v })}
      />
      {state.visibility === 'link' && (
        <>
          <SelectField
            label={t('studio.share.role')}
            value={state.linkRole}
            options={(['view', 'comment', 'edit'] as const).map((r) => ({ value: r, label: t(`studio.share.role.${r}`) }))}
            onChange={(v) => void update({ visibility: 'link', linkRole: v as SharedRole })}
          />
          <p className="text-[11px] leading-relaxed text-slate-500 dark:text-slate-400">
            {t(`studio.share.roleDesc.${state.linkRole}`)}
          </p>
          {link && (
            <label className="flex flex-col gap-1">
              <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">{t('studio.share.linkLabel')}</span>
              <span className="flex items-center gap-1">
                <input
                  readOnly
                  value={link}
                  aria-label={t('studio.share.linkLabel')}
                  onFocus={(e) => e.target.select()}
                  className="h-7 min-w-0 flex-1 rounded-[5px] border border-slate-200 bg-white px-1.5 font-mono text-[11px] text-slate-600 dark:border-slate-800 dark:bg-slate-950 dark:text-slate-300"
                />
                <ToolButton
                  label={copied ? t('studio.share.copied') : t('studio.share.copyLink')}
                  size="xs"
                  variant="primary"
                  disabled={busy}
                  onClick={() => void copyLink(state.token as string)}
                />
              </span>
            </label>
          )}
          <div className="flex items-center gap-1">
            <ToolButton
              label={t('studio.share.regenerate')}
              size="xs"
              disabled={busy}
              onClick={() => {
                confirm({
                  title: t('studio.share.regenerate'),
                  message: t('studio.share.regenerateConfirm'),
                  confirmLabel: t('studio.share.regenerate'),
                  destructive: false,
                  onConfirm: () => void update({ visibility: 'link', regenerate: true }),
                });
              }}
            />
            <EmptyHint>{t('studio.share.regenerateHint')}</EmptyHint>
          </div>
        </>
      )}
      {error && <p className="text-[11px] text-red-600" role="alert">{error}</p>}
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </div>
  );
}

export function CommentsPanel({
  presentationId,
  token,
  mode,
  role,
}: {
  presentationId: string;
  token?: string;
  mode: 'owner' | 'shared';
  role: SharedRole;
}) {
  const { t } = useI18n();
  const { doc, selection, dispatch } = usePresentationStore();
  const [remote, setRemote] = useState<DeckCommentRow[] | null>(null);
  const [body, setBody] = useState('');
  const [name, setName] = useState('');
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const refreshRemote = useCallback(async () => {
    if (mode !== 'shared' || !token) return;
    try {
      const res = await listSharedComments(token);
      setRemote(res.comments);
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not load comments.');
    }
  }, [mode, token]);

  useEffect(() => {
    void refreshRemote();
  }, [refreshRemote]);

  const comments: DeckCommentRow[] = mode === 'owner' ? (doc.comments ?? []) : (remote ?? []);
  const mayPost = mode === 'owner' || canComment(role);

  const post = async () => {
    const text = body.trim();
    if (!text) return;
    const author = mode === 'owner' ? t('studio.comments.ownerName') : name.trim();
    if (!author) {
      setError(t('studio.comments.nameRequired'));
      return;
    }
    setBusy(true);
    try {
      if (mode === 'owner') {
        dispatch({
          type: 'add_comment',
          label: 'Add comment',
          payload: {
            comment: {
              id: `c-${Date.now().toString(36)}-${Math.floor(Math.random() * 0xffff).toString(16)}`,
              slideId: selection.slideId ?? undefined,
              author: author.slice(0, 80),
              body: text.slice(0, 2000),
              createdAt: new Date().toISOString(),
            },
          },
        });
      } else if (token) {
        await postSharedComment(token, { body: text.slice(0, 2000), author: author.slice(0, 80), slideId: selection.slideId ?? undefined });
        await refreshRemote();
      }
      setBody('');
      setError(null);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not post comment.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (commentId: string) => {
    if (mode !== 'owner') return;
    setBusy(true);
    try {
      await deleteDeckComment(presentationId, commentId);
      dispatch({ type: 'remove_comment', label: 'Delete comment', payload: { commentId } });
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not delete comment.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="flex min-h-0 flex-1 flex-col gap-2 p-3" data-testid="comments-panel">
      <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto">
        {comments.length === 0 && (
          <EmptyHint>{t('studio.comments.empty')}</EmptyHint>
        )}
        {[...comments].reverse().map((c) => (
          <div key={c.id} className="rounded-[6px] border border-slate-200 p-2 dark:border-slate-800">
            <div className="mb-0.5 flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-semibold text-slate-700 dark:text-slate-200">{c.author}</span>
              {mode === 'owner' && (
                <ToolButton label={t('studio.comments.delete')} size="xs" variant="danger" iconOnly disabled={busy} onClick={() => void remove(c.id)} />
              )}
            </div>
            <p className="whitespace-pre-wrap break-words text-xs text-slate-600 dark:text-slate-300">{c.body}</p>
          </div>
        ))}
      </div>
      {mayPost ? (
        <div className="shrink-0 space-y-1.5 border-t border-slate-200 pt-2 dark:border-slate-800">
          {mode === 'shared' && (
            <TextField label={t('studio.comments.name')} value={name} onChange={setName} placeholder={t('studio.comments.namePlaceholder')} />
          )}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-slate-400">{t('studio.comments.add')}</span>
            <textarea
              value={body}
              rows={2}
              onChange={(e) => setBody(e.target.value)}
              onKeyDown={(e) => {
                if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                  e.preventDefault();
                  void post();
                }
              }}
              placeholder={t('studio.comments.placeholder')}
              dir="auto"
              className="w-full rounded-[5px] border border-slate-200 bg-white px-2 py-1 text-xs dark:border-slate-800 dark:bg-slate-950"
            />
          </label>
          <ToolButton label={t('studio.comments.post')} size="xs" variant="primary" disabled={busy || !body.trim()} onClick={() => void post()} />
        </div>
      ) : (
        <EmptyHint>{t('studio.comments.viewOnly')}</EmptyHint>
      )}
      {error && <p className="text-[11px] text-red-600" role="alert">{error}</p>}
    </div>
  );
}
