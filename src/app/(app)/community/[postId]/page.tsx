'use client';

import React, { useCallback, useEffect, useState } from 'react';
import Link from 'next/link';
import { useParams } from 'next/navigation';
import {
  ArrowLeft,
  Eye,
  EyeOff,
  GraduationCap,
  Loader2,
  Pencil,
  Pin,
  PinOff,
  AlertCircle,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { PaperBody } from '@/components/community/PaperBody';
import CommentThread from '@/components/community/CommentThread';
import CommunityImage from '@/components/community/CommunityImage';
import { useAuth } from '@/context/AuthContext';
import {
  getPostById,
  getPostComments,
  updateAcademicPost,
  setPostPinned,
  setPostHidden,
  type AcademicPostRow,
} from '@/lib/community/api';
import type { FlatComment } from '@/lib/community/types';
import { canModerate, canPin, isTeacherRole } from '@/lib/community/types';
import { formatRelative } from '@/lib/community/format';

export default function PostDetailPage() {
  const params = useParams<{ postId: string }>();
  const postId = typeof params?.postId === 'string' ? params.postId : '';
  const { user } = useAuth();
  const viewerId = user?.id || '';

  const [post, setPost] = useState<AcademicPostRow | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  const [comments, setComments] = useState<FlatComment[]>([]);
  const [commentsLoading, setCommentsLoading] = useState(true);
  const [commentsError, setCommentsError] = useState('');

  // Owner editing
  const [editing, setEditing] = useState(false);
  const [editContent, setEditContent] = useState('');
  const [editTitle, setEditTitle] = useState('');
  const [editKeywords, setEditKeywords] = useState('');
  const [savingEdit, setSavingEdit] = useState(false);

  const loadPost = useCallback(async () => {
    try {
      setError('');
      const row = await getPostById(postId, viewerId);
      if (!row) {
        setError('This contribution does not exist or is not visible to you.');
        setPost(null);
      } else {
        setPost(row);
      }
    } catch {
      setError('Could not load this contribution.');
    } finally {
      setLoading(false);
    }
  }, [postId, viewerId]);

  const loadComments = useCallback(async () => {
    try {
      setCommentsError('');
      setComments(await getPostComments(postId, viewerId));
    } catch {
      setCommentsError('Could not load the discussion.');
    } finally {
      setCommentsLoading(false);
    }
  }, [postId, viewerId]);

  useEffect(() => {
    if (postId && viewerId) {
      loadPost();
      loadComments();
    }
  }, [postId, viewerId, loadPost, loadComments]);

  const saveEdit = async () => {
    if (!post || !editContent.trim()) return;
    setSavingEdit(true);
    try {
      await updateAcademicPost(post.id, {
        content: editContent.trim(),
        ...(post.post_type !== 'paper' && editTitle.trim() ? { title: editTitle.trim() } : {}),
        ...(post.post_type === 'paper'
          ? {
              keywords: editKeywords
                .split(/[,;]/)
                .map((k) => k.trim())
                .filter(Boolean)
                .slice(0, 12),
            }
          : {}),
      });
      setEditing(false);
      await loadPost();
    } catch {
      setError('Could not save your changes.');
    } finally {
      setSavingEdit(false);
    }
  };

  if (loading) {
    return (
      <div className="max-w-3xl mx-auto flex items-center justify-center py-24 text-xs text-slate-400">
        <Loader2 className="h-4 w-4 animate-spin mr-2" aria-hidden /> Loading…
      </div>
    );
  }

  if (error || !post) {
    return (
      <div className="max-w-3xl mx-auto py-24 space-y-4 text-center">
        <AlertCircle className="h-8 w-8 text-slate-300 mx-auto" aria-hidden />
        <p className="text-sm font-semibold text-slate-600 dark:text-slate-300">{error || 'Not found.'}</p>
        <Link href="/community" className="inline-flex items-center gap-1 text-xs font-bold text-primary hover:underline">
          <ArrowLeft className="h-3 w-3" /> Back to community
        </Link>
      </div>
    );
  }

  const isOwner = post.author_id === viewerId;
  const staff = canModerate(user?.roles);
  const isPaper = post.post_type === 'paper';

  return (
    <div className="max-w-3xl mx-auto space-y-6 md:pb-12">
      <nav aria-label="Breadcrumb" className="flex items-center justify-between gap-2 text-xs text-slate-400">
        <Link href="/community" className="inline-flex items-center gap-1 hover:text-primary font-semibold">
          <ArrowLeft className="h-3 w-3" /> Community
        </Link>
        <span className="flex items-center gap-1.5">
          {canPin(user?.roles) && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 text-[11px] font-semibold text-slate-500"
              onClick={async () => {
                await setPostPinned(post.id, !post.is_pinned);
                loadPost();
              }}
            >
              {post.is_pinned ? <PinOff className="h-3 w-3" /> : <Pin className="h-3 w-3" />}
              {post.is_pinned ? 'Unpin' : 'Pin'}
            </Button>
          )}
          {staff && (
            <Button
              size="sm"
              variant="ghost"
              className="h-7 gap-1 text-[11px] font-semibold text-slate-500"
              onClick={async () => {
                await setPostHidden(post.id, !post.is_hidden);
                loadPost();
              }}
            >
              {post.is_hidden ? <Eye className="h-3 w-3" /> : <EyeOff className="h-3 w-3" />}
              {post.is_hidden ? 'Restore' : 'Hide'}
            </Button>
          )}
        </span>
      </nav>

      {isPaper ? (
        <Card className="p-5 md:p-9 dark:bg-slate-900 dark:border-slate-800">
          <PaperBody post={post} />
        </Card>
      ) : (
        <Card className="p-5 md:p-7 dark:bg-slate-900 dark:border-slate-800 space-y-4">
          <header className="space-y-1.5 border-b border-slate-100 dark:border-slate-800 pb-4">
            {isTeacherRole(
              Array.isArray((post as unknown as { author_role?: unknown }).author_role)
                ? (post as unknown as { author_role: string[] }).author_role
                : [],
            ) && (
              <p className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-2 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400 mb-1">
                <GraduationCap className="h-2.5 w-2.5" /> Faculty announcement
              </p>
            )}
            {post.title && (
              <h1 className="text-xl md:text-2xl font-bold leading-snug tracking-tight text-slate-900 dark:text-slate-100">
                {post.title}
              </h1>
            )}
            <p className="text-xs text-slate-400">
              By <span className="font-semibold text-slate-600 dark:text-slate-300">{post.author_name}</span> ·{' '}
              <time dateTime={post.created_at}>{formatRelative(post.created_at)}</time>
              {(post.subject || post.topic) && (
                <>
                  {' · '}
                  {[post.subject, post.topic].filter(Boolean).join(' · ')}
                </>
              )}
            </p>
          </header>

          {editing ? (
            <div className="space-y-3">
              {!isPaper && (
                <Input value={editTitle} onChange={(e) => setEditTitle(e.target.value)} aria-label="Title" maxLength={300} />
              )}
              {isPaper && (
                <Input
                  value={editKeywords}
                  onChange={(e) => setEditKeywords(e.target.value)}
                  aria-label="Keywords"
                  placeholder="keywords, comma separated"
                />
              )}
              <textarea
                rows={10}
                value={editContent}
                onChange={(e) => setEditContent(e.target.value)}
                aria-label="Content"
                className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2.5 text-sm text-slate-900 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
              />
              <div className="flex gap-2 justify-end">
                <Button size="sm" variant="ghost" className="text-xs" onClick={() => setEditing(false)}>
                  Cancel
                </Button>
                <Button size="sm" className="text-xs font-semibold" disabled={savingEdit || !editContent.trim()} onClick={saveEdit}>
                  {savingEdit && <Loader2 className="h-3.5 w-3.5 animate-spin mr-1" />} Save changes
                </Button>
              </div>
            </div>
          ) : (
            <>
              <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
                {post.content}
              </p>
              {(post.media_urls?.length ?? 0) > 0 && (
                <div className="grid gap-2 sm:grid-cols-2">
                  {post.media_urls!.map((img, i) => (
                    <CommunityImage key={i} src={img} alt={`Attachment ${i + 1}`} />
                  ))}
                </div>
              )}
            </>
          )}

          {isOwner && !editing && (
            <footer className="pt-3 border-t border-slate-100 dark:border-slate-800 flex items-center justify-between flex-wrap gap-2">
              <span className="text-[11px] text-slate-400">You wrote this contribution.</span>
              <Button
                size="sm"
                variant="outline"
                className="h-7 gap-1 text-[11px] font-semibold"
                onClick={() => {
                  setEditContent(post.content);
                  setEditTitle(post.title || '');
                  setEditKeywords((post.keywords || []).join(', '));
                  setEditing(true);
                }}
              >
                <Pencil className="h-3 w-3" /> Edit
              </Button>
            </footer>
          )}
        </Card>
      )}

      <CommentThread
        postId={post.id}
        viewerId={viewerId}
        viewerRoles={user?.roles || []}
        comments={comments}
        loading={commentsLoading}
        error={commentsError}
        onReload={loadComments}
      />
    </div>
  );
}
