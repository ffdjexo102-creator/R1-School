'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Heart, Loader2, MessageSquare, Pencil, Flag, Trash2, CornerDownRight, GraduationCap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/UserAvatar';
import ReportDialog from './ReportDialog';
import { cn } from '@/lib/utils';
import {
  addComment,
  editComment,
  deleteComment,
  toggleCommentReaction,
} from '@/lib/community/api';
import {
  buildCommentTree,
  isTeacherRole,
  canModerate,
  type FlatComment,
  type ThreadedComment,
} from '@/lib/community/types';
import { formatRelative } from '@/lib/community/format';

interface CommentThreadProps {
  postId: string;
  viewerId: string;
  viewerRoles: string[];
  comments: FlatComment[];
  loading: boolean;
  error: string;
  onReload: () => void;
}

/**
 * Depth-limited discussion thread: one reply level under each top-level
 * comment — long academic discussions stay readable.
 */
export default function CommentThread({
  postId,
  viewerId,
  viewerRoles,
  comments,
  loading,
  error,
  onReload,
}: CommentThreadProps) {
  const [draft, setDraft] = useState('');
  const [replyTo, setReplyTo] = useState<string | null>(null);
  const [replyDraft, setReplyDraft] = useState('');
  const [editingId, setEditingId] = useState<string | null>(null);
  const [editDraft, setEditDraft] = useState('');
  const [busy, setBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [reportTarget, setReportTarget] = useState<FlatComment | null>(null);

  const tree = buildCommentTree(comments);
  const staff = isTeacherRole(viewerRoles);

  const submit = async (parentId: string | null, text: string, clear: () => void) => {
    if (!text.trim() || busy) return;
    setBusy(true);
    setActionError('');
    try {
      await addComment(viewerId, postId, text, parentId);
      clear();
      onReload();
    } catch {
      setActionError('Your comment failed to post. Try again.');
    } finally {
      setBusy(false);
    }
  };

  const saveEdit = async (comment: ThreadedComment) => {
    if (!editDraft.trim()) return;
    setBusy(true);
    try {
      await editComment(comment.id, editDraft);
      setEditingId(null);
      onReload();
    } catch {
      setActionError('Could not save the edit.');
    } finally {
      setBusy(false);
    }
  };

  const remove = async (id: string) => {
    // Confirmation keeps moderation destructive actions deliberate.
    if (!window.confirm('Delete this comment? Replies under it are removed as well.')) return;
    setBusy(true);
    try {
      await deleteComment(id);
      onReload();
    } catch {
      setActionError('Could not delete the comment.');
    } finally {
      setBusy(false);
    }
  };

  const react = async (comment: ThreadedComment) => {
    try {
      await toggleCommentReaction(comment.id, 'like');
      onReload();
    } catch {
      setActionError('Could not update the reaction.');
    }
  };

  const renderActions = (c: ThreadedComment, isReply: boolean) => (
    <div className="flex items-center gap-3 mt-1">
      <button
        type="button"
        onClick={() => react(c)}
        className={cn(
          'flex items-center gap-1 text-[11px] font-semibold transition-colors',
          c.liked_by_me ? 'text-red-500' : 'text-slate-400 hover:text-red-500',
        )}
        aria-pressed={c.liked_by_me}
        aria-label={c.liked_by_me ? 'Unlike comment' : 'Like comment'}
      >
        <Heart className={cn('h-3 w-3', c.liked_by_me && 'fill-red-500 text-red-500')} />
        {c.likes_count > 0 && c.likes_count}
      </button>
      {!isReply && (
        <button
          type="button"
          onClick={() => {
            setReplyTo(replyTo === c.id ? null : c.id);
            setReplyDraft('');
          }}
          className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-primary transition-colors"
        >
          <CornerDownRight className="h-3 w-3" /> Reply
        </button>
      )}
      {c.author_id === viewerId && (
        <>
          <button
            type="button"
            onClick={() => {
              setEditingId(editingId === c.id ? null : c.id);
              setEditDraft(c.content);
            }}
            className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 transition-colors"
          >
            <Pencil className="h-3 w-3" /> Edit
          </button>
          <button
            type="button"
            onClick={() => remove(c.id)}
            className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-red-500 transition-colors"
          >
            <Trash2 className="h-3 w-3" /> Delete
          </button>
        </>
      )}
      {c.author_id !== viewerId && (
        <button
          type="button"
          onClick={() => setReportTarget(c)}
          className="flex items-center gap-1 text-[11px] font-semibold text-slate-400 hover:text-amber-600 transition-colors"
        >
          <Flag className="h-3 w-3" /> Report
        </button>
      )}
    </div>
  );

  const renderBody = (c: ThreadedComment) => {
    if (editingId === c.id) {
      return (
        <div className="mt-2 space-y-2">
          <textarea
            rows={3}
            value={editDraft}
            onChange={(e) => setEditDraft(e.target.value)}
            aria-label="Edit your comment"
            className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
          />
          <div className="flex gap-2">
            <Button size="sm" className="h-7 text-[11px] font-semibold" disabled={busy || !editDraft.trim()} onClick={() => saveEdit(c)}>
              Save
            </Button>
            <Button size="sm" variant="ghost" className="h-7 text-[11px]" onClick={() => setEditingId(null)}>
              Cancel
            </Button>
          </div>
        </div>
      );
    }
    return (
      <>
        <p className="text-xs leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
          {c.content}
        </p>
        {renderActions(c, c.parent_id !== null)}
      </>
    );
  };

  const renderComment = (c: ThreadedComment) => {
    const isStaffAuthor = isTeacherRole(
      typeof c.author_role === 'string'
        ? [c.author_role]
        : ((c.author_role as unknown as string[]) || []),
    ) || c.author_role === 'teacher' || c.author_role === 'admin';
    return (
      <li key={c.id} className="space-y-2">
        <article className="rounded-xl border border-slate-100 dark:border-slate-800 bg-white dark:bg-slate-900 p-3.5 space-y-1">
          <header className="flex items-center gap-2 flex-wrap">
            <UserAvatar
              src={c.author_avatar || undefined}
              name={c.author_name || 'Student'}
              size="xs"
              className="rounded-full border border-slate-200 dark:border-slate-700"
            />
            <span className="text-xs font-bold text-slate-900 dark:text-slate-100">{c.author_name}</span>
            {isStaffAuthor && (
              <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                <GraduationCap className="h-2.5 w-2.5" /> Faculty
              </span>
            )}
            <span className="text-[10px] text-slate-400 ml-auto">
              {formatRelative(c.created_at)}
              {c.updated_at && !editingId && <span className="ml-1">(edited)</span>}
            </span>
          </header>
          {renderBody(c)}
        </article>

        {/* Reply composer + nested replies (depth limit enforced here) */}
        {replyTo === c.id && c.parent_id === null && (
          <form
            className="pl-6 flex items-start gap-2"
            onSubmit={(e) => {
              e.preventDefault();
              submit(c.id, replyDraft, () => {
                setReplyDraft('');
                setReplyTo(null);
              });
            }}
          >
            <label htmlFor={`reply-${c.id}`} className="sr-only">
              Write a reply
            </label>
            <textarea
              id={`reply-${c.id}`}
              rows={2}
              value={replyDraft}
              onChange={(e) => setReplyDraft(e.target.value)}
              placeholder="Write a scholarly reply…"
              className="flex-1 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            <Button type="submit" size="sm" disabled={busy || !replyDraft.trim()} className="text-[11px] font-semibold shrink-0">
              Reply
            </Button>
          </form>
        )}
        {c.replies.length > 0 && (
          <ul className="space-y-2 pl-5 border-l border-slate-100 dark:border-slate-800 ml-4">
            {c.replies.map(renderComment)}
          </ul>
        )}
      </li>
    );
  };

  return (
    <section aria-label="Discussion" className="space-y-4">
      <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100 flex items-center gap-2">
        <MessageSquare className="h-4 w-4 text-primary" aria-hidden />
        Discussion
        <span className="text-xs font-medium text-slate-400">({comments.length})</span>
      </h2>

      {(staff || canModerate(viewerRoles)) && (
        <p className="text-[11px] text-slate-500 dark:text-slate-400 -mt-2">
          Responses you post appear with Faculty attribution.
        </p>
      )}

      <form
        className="space-y-2"
        onSubmit={(e) => {
          e.preventDefault();
          submit(null, draft, () => setDraft(''));
        }}
      >
        <label htmlFor="new-comment" className="sr-only">
          Write a comment
        </label>
        <textarea
          id="new-comment"
          rows={3}
          value={draft}
          onChange={(e) => setDraft(e.target.value)}
          placeholder="Contribute to the discussion…"
          className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-xs text-slate-800 dark:text-slate-100 placeholder:text-slate-400 focus:outline-none focus:ring-2 focus:ring-primary"
        />
        <div className="flex justify-end">
          <Button type="submit" size="sm" disabled={busy || !draft.trim()} className="text-xs font-semibold">
            {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Post comment
          </Button>
        </div>
      </form>

      {actionError && (
        <p role="alert" className="text-xs font-medium text-red-600 dark:text-red-400">
          {actionError}
        </p>
      )}
      {error && (
        <div className="flex items-center gap-2 text-xs text-red-600 dark:text-red-400">
          <span>{error}</span>
          <button onClick={onReload} className="font-semibold underline">
            Retry
          </button>
        </div>
      )}
      {loading ? (
        <div className="flex items-center justify-center py-8 text-xs text-slate-400">
          <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Loading discussion…
        </div>
      ) : tree.length === 0 ? (
        <p className="text-center py-8 text-xs italic text-slate-400">
          No comments yet. Open the discussion with a thoughtful contribution.
        </p>
      ) : (
        <ul className="space-y-3">{tree.map(renderComment)}</ul>
      )}

      {reportTarget && (
        <ReportDialog
          targetType="comment"
          targetId={reportTarget.id}
          reporterId={viewerId}
          onClose={() => setReportTarget(null)}
        />
      )}
    </section>
  );
}
