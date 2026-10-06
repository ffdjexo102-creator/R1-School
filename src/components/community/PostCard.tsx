'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import {
  Heart,
  MessageCircle,
  Bookmark,
  BookmarkCheck,
  Flag,
  Trash2,
  Pin,
  PinOff,
  EyeOff,
  Eye,
  GraduationCap,
  BookOpen,
  HelpCircle,
  FolderKanban,
  Newspaper,
  Lightbulb,
  StickyNote,
  Megaphone,
  Loader2,
} from 'lucide-react';
import { Card } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { UserAvatar } from '@/components/ui/UserAvatar';
import ReportDialog from './ReportDialog';
import CommunityImage from './CommunityImage';
import { cn } from '@/lib/utils';
import type { AcademicPostRow } from '@/lib/community/api';
import {
  POST_TYPE_LABELS,
  POST_TYPE_LABEL_KEYS,
  canModerate,
  canPin,
  isTeacherRole,
  type PostType,
} from '@/lib/community/types';
import { formatRelative, formatAcademicDate } from '@/lib/community/format';
import { useI18n } from '@/lib/i18n/provider';
import { ConfirmDialog, useConfirm } from '@/components/ui/useConfirm';

const TYPE_ICON: Record<PostType, React.ComponentType<{ className?: string }>> = {
  discussion: Newspaper,
  question: HelpCircle,
  project: FolderKanban,
  paper: BookOpen,
  tutorial: Lightbulb,
  study_note: StickyNote,
  announcement: Megaphone,
};

// Image resolution lives in ./CommunityImage (shared with the detail page).
export { default as CommunityImage } from './CommunityImage';

function TypeOverline({ post }: { post: AcademicPostRow }) {
  const { t } = useI18n();
  const Icon = TYPE_ICON[post.post_type];
  return (
    <p className="inline-flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
      <Icon className="h-3 w-3" aria-hidden />
      {t(POST_TYPE_LABEL_KEYS[post.post_type])}
    </p>
  );
}

interface PostCardProps {
  post: AcademicPostRow;
  viewerId: string;
  viewerRoles: string[];
  onChanged?: () => void;
}

/**
 * A single academic contribution in list contexts. Papers receive a distinct
 * publication-style treatment and link to their full reading view.
 */
export default function PostCard({ post, viewerId, viewerRoles, onChanged }: PostCardProps) {
  const { t, locale, formatNumber } = useI18n();
  const [busy, setBusy] = useState('');
  const [error, setError] = useState('');
  const [reporting, setReporting] = useState(false);
  const { open, dialogProps, confirm, close } = useConfirm();
  const [liked, setLiked] = useState(post.liked_by_me);
  const [likes, setLikes] = useState(post.likes_count);
  const [helpful, setHelpful] = useState(post.helpful_by_me);
  const [helpfuls, setHelpfuls] = useState(post.helpful_count);
  const [saved, setSaved] = useState(post.saved_by_me);

  const isOwner = post.author_id === viewerId;
  const isStaffAuthor = isTeacherRole(
    Array.isArray((post as unknown as { author_role?: unknown }).author_role)
      ? ((post as unknown as { author_role: string[] }).author_role)
      : [],
  );
  const staff = canModerate(viewerRoles);

  /** Localized name of this post's type, for aria-labels and pin/unpin copy. */
  const typeLabel = t(POST_TYPE_LABEL_KEYS[post.post_type]);
  const relTime = formatRelative(post.created_at, locale, t);
  const longDate = formatAcademicDate(post.created_at, locale);

  const runAction = async (key: string, fn: () => Promise<void>) => {
    setBusy(key);
    setError('');
    try {
      await fn();
      onChanged?.();
    } catch (e) {
      setError(e instanceof Error ? e.message : t('community.actionFailed'));
    } finally {
      setBusy('');
    }
  };

  const react = (kind: 'like' | 'helpful') => {
    if (!viewerId) return;
    const flip = (on: boolean, n: number) => ({ on: !on, n: on ? Math.max(0, n - 1) : n + 1 });
    if (kind === 'like') {
      const next = flip(liked, likes);
      setLiked(next.on);
      setLikes(next.n);
    } else {
      const next = flip(helpful, helpfuls);
      setHelpful(next.on);
      setHelpfuls(next.n);
    }
    import('@/lib/community/api').then(({ togglePostReaction }) =>
      togglePostReaction(post.id, kind).catch(() => {
        setLiked(liked);
        setLikes(likes);
        setError(t('community.reactionFailed'));
      }),
    );
  };

  const toggleSave = () => {
    if (!viewerId) return;
    setSaved(!saved);
    import('@/lib/community/api').then(({ toggleSavedPost }) =>
      toggleSavedPost(viewerId, post.id).catch(() => {
        setSaved(saved);
        setError(t('community.savedFailed'));
      }),
    );
  };

  const href = `/community/${post.id}`;
  const detailLink = (children: React.ReactNode, className?: string) => (
    <Link href={href} className={className}>
      {children}
    </Link>
  );

  // ── Paper presentation — closer to a publication than a social card ──
  if (post.post_type === 'paper') {
    return (
      <Card className="p-0 overflow-hidden dark:bg-slate-900 dark:border-slate-800">
        <article>
          <header className="px-5 md:px-7 pt-5 md:pt-6 space-y-2.5">
            <div className="flex items-start justify-between gap-3 flex-wrap">
              {detailLink(
                <>
                  <span className="text-[10px] font-bold uppercase tracking-[0.18em] text-slate-400 dark:text-slate-500">
                    {t('community.scientificPaper')}
                  </span>
                  <h3 className="font-serif text-lg md:text-xl font-semibold leading-snug text-slate-900 dark:text-slate-100 hover:underline decoration-slate-300 underline-offset-4">
                    {post.title}
                  </h3>
                </>,
                'block group space-y-1.5',
              )}
              <div className="flex items-center gap-1 shrink-0">
                {isOwner && (
                  <Button
                    size="icon"
                    variant="ghost"
                    aria-label={t('community.deletePaper')}
                    title={t('community.deletePaper')}
                    disabled={busy === 'delete'}
                    onClick={() => {
                      confirm({
                        title: t(POST_TYPE_LABEL_KEYS[post.post_type]),
                        message: t('community.deletePaperConfirm'),
                        confirmLabel: t('common.delete'),
                        destructive: true,
                        onConfirm: () => runAction('delete', async () => {
                          const { deleteAcademicPost } = await import('@/lib/community/api');
                          await deleteAcademicPost(post.id);
                        }),
                      });
                    }}
                    className="h-8 w-8 text-slate-400 hover:text-red-500"
                  >
                    {busy === 'delete' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
                  </Button>
                )}
              </div>
            </div>

            <div className="flex items-center gap-2.5 flex-wrap text-xs text-slate-600 dark:text-slate-400">
              <span className="font-serif italic">{post.author_name}</span>
              {post.subject && (
                <>
                  <span aria-hidden>·</span>
                  <span>{post.subject}</span>
                </>
              )}
              {post.level && (
                <>
                  <span aria-hidden>·</span>
                  <span>{post.level}</span>
                </>
              )}
            </div>

            {post.abstract && (
              detailLink(
                <p className="text-[13px] leading-relaxed text-slate-600 dark:text-slate-400 line-clamp-3 border-s-2 border-slate-200 dark:border-s-slate-700 ps-3">
                  <span className="font-semibold text-slate-700 dark:text-slate-300">{t('community.abstract')}</span>
                  {post.abstract}
                </p>,
                'block mt-1',
              )
            )}

            {(post.keywords?.length ?? 0) > 0 && (
              <p className="text-[11px] pt-0.5">
                <span className="italic text-slate-500 dark:text-slate-400">{t('community.keywords')}</span>
                <span className="text-slate-600 dark:text-slate-300">
                  {post.keywords!.slice(0, 6).join('; ')}
                  {post.keywords!.length > 6 && '; …'}
                </span>
              </p>
            )}
          </header>

          <footer className="mt-4 px-5 md:px-7 py-3 border-t border-slate-100 dark:border-slate-800 bg-slate-50/60 dark:bg-slate-950/40 flex items-center justify-between gap-2 flex-wrap">
            <div className="flex items-center gap-1 sm:gap-3 min-w-0 flex-wrap">
              <button
                type="button"
                onClick={() => react('like')}
                aria-pressed={liked}
                aria-label={liked ? t('community.removeLike') : t('community.likePaper')}
                className={cn(
                  '-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors',
                  liked ? 'text-red-600' : 'text-slate-500 hover:text-red-600',
                )}
              >
                <Heart className={cn('h-3.5 w-3.5', liked && 'fill-red-500 text-red-500')} /> {formatNumber(likes)}
              </button>
              <button
                type="button"
                onClick={() => react('helpful')}
                aria-pressed={helpful}
                aria-label={helpful ? t('community.removeHelpful') : t('community.markHelpful')}
                className={cn(
                  '-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors',
                  helpful ? 'text-emerald-600' : 'text-slate-500 hover:text-emerald-600',
                )}
              >
                <GraduationCap className="h-3.5 w-3.5" /> {t('community.helpful', { count: formatNumber(helpfuls) })}
              </button>
              {detailLink(
                <span className="-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                  <MessageCircle className="h-3.5 w-3.5" /> {post.comments_count}
                </span>,
              )}
            </div>
            <div className="flex items-center gap-2 text-[10px] text-slate-400">
              <time dateTime={post.created_at}>{t('community.published', { date: longDate })}</time>
              {!isOwner && (
                <button
                  type="button"
                  onClick={() => setReporting(true)}
                  aria-label={t('community.reportPaper')}
                  className="p-1 rounded hover:text-amber-600"
                >
                  <Flag className="h-3.5 w-3.5" />
                </button>
              )}
              <button
                type="button"
                onClick={toggleSave}
                aria-pressed={saved}
                aria-label={saved ? t('community.removeFromSaved') : t('community.savePaper')}
                className={cn('rounded p-1', saved ? 'text-slate-900 dark:text-slate-100' : 'text-slate-400 hover:text-slate-700 dark:hover:text-slate-200')}
              >
                {saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              </button>
            </div>
          </footer>
        </article>
        {error && (
          <p role="alert" className="px-5 pb-3 text-[11px] font-medium text-red-600 dark:text-red-400">
            {error}
          </p>
        )}
        {reporting && (
          <ReportDialog targetType="post" targetId={post.id} reporterId={viewerId} onClose={() => setReporting(false)} />
        )}
      </Card>
    );
  }

  // ── Standard academic contributions ──
  return (
    <Card className="p-4 md:p-6 space-y-3.5 dark:bg-slate-900 dark:border-slate-800">
      <article className="space-y-3.5">
        <header className="flex items-start justify-between gap-3">
          <div className="flex items-start gap-3 min-w-0">
            <UserAvatar
              src={post.author_avatar || undefined}
              name={post.author_name || t('community.student')}
              size="md"
              className="rounded-full border border-slate-200 dark:border-slate-700 shrink-0"
            />
            <div className="min-w-0">
              <div className="flex items-center gap-2 flex-wrap">
                <p className="text-sm font-bold text-slate-900 dark:text-slate-100 truncate">
                  {post.author_name}
                </p>
                {isStaffAuthor && (
                  <span className="inline-flex items-center gap-1 rounded-full border border-slate-200 dark:border-slate-700 px-1.5 py-0.5 text-[9px] font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                    <GraduationCap className="h-2.5 w-2.5" /> {t('community.faculty')}
                  </span>
                )}
              </div>
              <div className="flex items-center gap-1.5 text-xs text-slate-400">
                <TypeOverline post={post} />
                <span aria-hidden>·</span>
                <time dateTime={post.created_at}>{relTime}</time>
              </div>
            </div>
          </div>
          <div className="flex items-center gap-1 shrink-0">
            {canPin(viewerRoles) && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={
                  post.is_pinned
                    ? t('community.unpinType', { type: typeLabel.toLowerCase() })
                    : t('community.pinType', { type: typeLabel.toLowerCase() })
                }
                title={post.is_pinned ? t('community.unpin') : t('community.pin')}
                disabled={busy === 'pin'}
                onClick={() =>
                  runAction('pin', async () => {
                    const api = await import('@/lib/community/api');
                    await api.setPostPinned(post.id, !post.is_pinned);
                  })
                }
                className="h-8 w-8 text-slate-400 hover:text-slate-700 dark:hover:text-slate-200"
              >
                {busy === 'pin' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : post.is_pinned ? (
                  <PinOff className="h-4 w-4 text-slate-900 dark:text-slate-100" />
                ) : (
                  <Pin className="h-4 w-4" />
                )}
              </Button>
            )}
            {staff && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={post.is_hidden ? t('community.restoreContent') : t('community.hideContent')}
                title={post.is_hidden ? t('community.restore') : t('community.hideModeration')}
                disabled={busy === 'hide'}
                onClick={() =>
                  runAction('hide', async () => {
                    const api = await import('@/lib/community/api');
                    await api.setPostHidden(post.id, !post.is_hidden);
                  })
                }
                className="h-8 w-8 text-slate-400 hover:text-amber-600"
              >
                {busy === 'hide' ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : post.is_hidden ? (
                  <Eye className="h-4 w-4 text-amber-500" />
                ) : (
                  <EyeOff className="h-4 w-4" />
                )}
              </Button>
            )}
            {isOwner && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('community.deletePost')}
                title={t('community.deletePost')}
                disabled={busy === 'delete'}
                onClick={() => {
                  confirm({
                    title: t(POST_TYPE_LABEL_KEYS[post.post_type]),
                    message: t('community.deletePostConfirm'),
                    confirmLabel: t('common.delete'),
                    destructive: true,
                    onConfirm: () => runAction('delete', async () => {
                      const { deleteAcademicPost } = await import('@/lib/community/api');
                      await deleteAcademicPost(post.id);
                    }),
                  });
                }}
                className="h-8 w-8 text-slate-400 hover:text-red-500"
              >
                {busy === 'delete' ? <Loader2 className="h-4 w-4 animate-spin" /> : <Trash2 className="h-4 w-4" />}
              </Button>
            )}
          </div>
        </header>

        {post.title &&
          detailLink(
            <h3 className="text-base font-semibold text-slate-900 dark:text-slate-100 leading-snug hover:underline underline-offset-4 decoration-slate-300">
              {post.title}
            </h3>,
            'block',
          )}

        {detailLink(
          <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line line-clamp-6">
            {post.content}
          </p>,
          'block',
        )}

        {(post.media_urls?.length ?? 0) > 0 && (
          <div className={cn('grid gap-2', (post.media_urls!.length ?? 0) > 1 ? 'grid-cols-1 sm:grid-cols-2' : 'grid-cols-1')}>
            {post.media_urls!.map((img, i) => (
              <CommunityImage key={i} src={img} alt={t('community.attachment', { n: formatNumber(i + 1), name: post.author_name || t('community.student') })} />
            ))}
          </div>
        )}

        {(post.subject || post.topic) && (
          <p className="flex items-center gap-1.5 flex-wrap text-[11px] text-slate-400">
            {post.subject && <span className="font-medium uppercase tracking-wide">{post.subject}</span>}
            {post.topic && <span>· {post.topic}</span>}
          </p>
        )}

        <footer className="flex items-center justify-between gap-2 flex-wrap pt-2 border-t border-slate-100 dark:border-slate-800">
          <div className="flex items-center gap-1 sm:gap-2 min-w-0">
            <button
              type="button"
              onClick={() => react('like')}
              aria-pressed={liked}
              aria-label={liked ? t('community.removeLikeAction') : t('community.like')}
              className={cn(
                '-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors',
                liked ? 'text-red-600' : 'text-slate-500 hover:text-red-600',
              )}
            >
              <Heart className={cn('h-3.5 w-3.5', liked && 'fill-red-500 text-red-500')} /> {formatNumber(likes)}
            </button>
            <button
              type="button"
              onClick={() => react('helpful')}
              aria-pressed={helpful}
              aria-label={helpful ? t('community.removeHelpful') : t('community.markHelpful')}
              className={cn(
                '-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold transition-colors',
                helpful ? 'text-emerald-600' : 'text-slate-500 hover:text-emerald-600',
              )}
            >
              <GraduationCap className="h-3.5 w-3.5" /> {t('community.helpful', { count: formatNumber(helpfuls) })}
            </button>
            {detailLink(
              <span className="-my-1 flex items-center gap-1.5 rounded-md px-2 py-1.5 text-[11px] font-semibold text-slate-500 hover:text-slate-900 dark:hover:text-slate-100">
                <MessageCircle className="h-3.5 w-3.5" />{' '}
                {post.comments_count === 1
                  ? t('community.comment', { count: formatNumber(post.comments_count) })
                  : t('community.comments', { count: formatNumber(post.comments_count) })}
              </span>,
            )}
          </div>
          <div className="flex items-center gap-1.5">
            {!isOwner && (
              <Button
                size="icon"
                variant="ghost"
                aria-label={t('community.report')}
                title={t('community.report')}
                onClick={() => setReporting(true)}
                className="h-8 w-8 text-slate-400 hover:text-amber-600"
              >
                <Flag className="h-3.5 w-3.5" />
              </Button>
            )}
            <Button
              size="sm"
              variant="ghost"
              onClick={toggleSave}
              aria-pressed={saved}
              className={cn('h-8 gap-1.5 text-[11px] font-semibold', saved ? 'text-slate-900 dark:text-slate-100' : 'text-slate-500')}
            >
              {saved ? <BookmarkCheck className="h-3.5 w-3.5" /> : <Bookmark className="h-3.5 w-3.5" />}
              {saved ? t('community.savedAction') : t('community.save')}
            </Button>
          </div>
        </footer>
      </article>
      {error && (
        <p role="alert" className="text-[11px] font-medium text-red-600 dark:text-red-400">
          {error}
        </p>
      )}
      {reporting && (
        <ReportDialog targetType="post" targetId={post.id} reporterId={viewerId} onClose={() => setReporting(false)} />
      )}
      <ConfirmDialog {...dialogProps} open={open} onCancel={close} />
    </Card>
  );
}
