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
import { canComment, publicShareUrl } from '@/lib/presentations/sharing';
import { EmptyHint, TextField, ToolButton } from './editor-ui';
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
  return publicShareUrl(token);
}

/**
 * The sharing state of one presentation and the operations on it.
 *
 * Shared by the properties panel and the Share dialog so both surfaces
 * behave identically: the same load, the same mutation, the same feedback.
 */
export function useShareControls(presentationId: string) {
  const [state, setState] = useState<ShareState | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [copied, setCopied] = useState(false);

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

  const update = useCallback(
    async (input: { visibility: 'private' | 'link'; linkRole?: SharedRole; regenerate?: boolean }) => {
      setBusy(true);
      try {
        const next = await setShareState(presentationId, input);
        setState(next);
        setError(null);
        setCopied(false);
        setNotice(next.status === 'active' && !input.regenerate ? 'studio.share.linkCreated' : null);
        return next;
      } catch (e) {
        setError(e instanceof Error ? e.message : 'Could not update sharing settings.');
        return null;
      } finally {
        setBusy(false);
      }
    },
    [presentationId],
  );

  const copyLink = useCallback(async (token: string) => {
    const url = sharedUrl(token);
    try {
      await navigator.clipboard?.writeText(url);
      setCopied(true);
      setNotice(null);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard blocked (insecure context, denied permission): surface the
      // URL so the owner can still copy it by hand.
      setError(url);
    }
  }, []);

  return { state, error, notice, busy, copied, refresh, update, copyLink };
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
          <div key={c.id} className="rounded-[var(--radius-element,6px)] border border-[var(--color-border)] p-2">
            <div className="mb-0.5 flex items-center justify-between gap-1">
              <span className="truncate text-[11px] font-semibold text-[var(--color-text-primary)]">{c.author}</span>
              {mode === 'owner' && (
                <ToolButton label={t('studio.comments.delete')} size="xs" variant="danger" iconOnly disabled={busy} onClick={() => void remove(c.id)} />
              )}
            </div>
            <p className="whitespace-pre-wrap break-words text-xs text-[var(--color-text-secondary)]">{c.body}</p>
          </div>
        ))}
      </div>
      {mayPost ? (
        <div className="shrink-0 space-y-1.5 border-t border-[var(--color-border)] pt-2">
          {mode === 'shared' && (
            <TextField label={t('studio.comments.name')} value={name} onChange={setName} placeholder={t('studio.comments.namePlaceholder')} />
          )}
          <label className="flex flex-col gap-1">
            <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-[var(--color-text-disabled)]">{t('studio.comments.add')}</span>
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
              className="w-full rounded-[5px] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-2 py-1 text-xs text-[var(--color-text-primary)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
            />
          </label>
          <ToolButton label={t('studio.comments.post')} size="xs" variant="primary" disabled={busy || !body.trim()} onClick={() => void post()} />
        </div>
      ) : (
        <EmptyHint>{t('studio.comments.viewOnly')}</EmptyHint>
      )}
      {error && <p className="text-[11px] text-[var(--color-error)]" role="alert">{error}</p>}
    </div>
  );
}
