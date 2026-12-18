// ─── R1Tube watch page ──────────────────────────────────────────────────────
// Playback is never embedded from the page's own state: the signed URL (or
// the external embed URL) comes from the playback route, which re-checks the
// viewer's plan/purchase on every request. A locked video never receives a
// media URL at all — and an *unavailable* free video (not yet processed)
// shows an honest notice, never a purchase panel. Owners and admins get the
// same public-shaped payload plus `studio`, so opening your own video from
// Studio renders the real player.

'use client';

import React, { useCallback, useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import {
  Bookmark,
  Check,
  CreditCard,
  Loader2,
  Lock,
  Send,
  Share2,
  ThumbsDown,
  ThumbsUp,
  Trash2,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Empty, R1Error, R1Loading } from '@/components/r1/R1';
import { formatMad, TeacherAvatar, VideoCard } from '@/components/r1tube/VideoCard';
import { SubscribeButton } from '@/components/r1tube/SubscribeButton';
import { useI18n } from '@/lib/i18n/provider';
import { useAuth } from '@/context/AuthContext';
import { formatCompactCount, formatRelativeTime } from '@/lib/r1tube/relative-time';
import type { PublicVideo, VideoComment } from '@/lib/r1tube/types';

type Playback =
  | { kind: 'hosted'; playbackUrl: string }
  | { kind: 'external'; embedUrl: string };

type PlaybackState = 'idle' | 'ok' | 'locked' | 'unavailable';

/** Report watch progress; the server dedups per viewer per day. */
function useViewReporter(videoId: string, enabled: boolean) {
  const reportedRef = useRef(0);
  const lastSentRef = useRef(0);

  const report = useCallback(
    async (seconds: number) => {
      if (!enabled || seconds < 5 || seconds <= lastSentRef.current) return;
      lastSentRef.current = seconds;
      reportedRef.current += 1;
      try {
        await fetch(`/api/r1tube/videos/${videoId}/view`, {
          method: 'POST',
          headers: { 'content-type': 'application/json' },
          credentials: 'same-origin',
          body: JSON.stringify({ watchSeconds: Math.floor(seconds) }),
        });
      } catch {
        // Progress reporting is best-effort; never interrupt playback.
      }
    },
    [videoId, enabled]
  );

  return report;
}

function ActionButton({
  active,
  onClick,
  disabled,
  icon,
  label,
}: {
  active?: boolean;
  onClick: () => void;
  disabled?: boolean;
  icon: React.ReactNode;
  label: string;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-pressed={active}
      className={`flex min-h-[44px] items-center gap-1.5 rounded-full border px-4 py-2 text-sm font-medium transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2 disabled:opacity-60 ${
        active
          ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]'
          : 'border-[var(--color-border-control)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)]'
      }`}
    >
      {icon}
      {label}
    </button>
  );
}

function CommentsSection({ video }: { video: PublicVideo }) {
  const { t, locale } = useI18n();
  const { user } = useAuth();
  const [comments, setComments] = useState<VideoComment[]>([]);
  const [loading, setLoading] = useState(true);
  const [draft, setDraft] = useState('');
  const [posting, setPosting] = useState(false);
  const [error, setError] = useState('');

  const load = useCallback(async () => {
    setLoading(true);
    try {
      const res = await fetch(`/api/r1tube/videos/${video.id}/comments?limit=50`, {
        credentials: 'same-origin',
      });
      if (!res.ok) throw new Error('load_failed');
      const data = await res.json();
      setComments(Array.isArray(data.comments) ? data.comments : []);
      setError('');
    } catch {
      setError(t('r1tube.error.generic'));
    } finally {
      setLoading(false);
    }
  }, [video.id, t]);

  useEffect(() => {
    void load();
  }, [load]);

  const post = async () => {
    if (!draft.trim() || posting) return;
    setPosting(true);
    setError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${video.id}/comments`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ body: draft.trim() }),
      });
      if (!res.ok) throw new Error('post_failed');
      const data = await res.json();
      if (data.comment) setComments((prev) => [data.comment as VideoComment, ...prev]);
      setDraft('');
    } catch {
      setError(t('r1tube.comments.failed'));
    } finally {
      setPosting(false);
    }
  };

  const remove = async (commentId: string) => {
    const res = await fetch(`/api/r1tube/videos/${video.id}/comments/${commentId}`, {
      method: 'DELETE',
      credentials: 'same-origin',
    });
    if (res.ok || res.status === 404) {
      setComments((prev) => prev.filter((c) => c.id !== commentId));
    } else {
      setError(t('r1tube.error.generic'));
    }
  };

  return (
    <section aria-label={t('r1tube.comments.title')} className="space-y-4">
      <h2 className="text-base font-semibold text-[var(--color-text-primary)]">
        {t('r1tube.comments.count', { count: formatCompactCount(comments.length, locale) })}
      </h2>

      {user ? (
        <div className="flex items-start gap-3">
          <TeacherAvatar teacherId={user.id} name={user.displayName ?? null} size={32} />
          <div className="min-w-0 flex-1">
            <label htmlFor="r1tube-comment" className="sr-only">
              {t('r1tube.comments.placeholder')}
            </label>
            <textarea
              id="r1tube-comment"
              value={draft}
              onChange={(e) => setDraft(e.target.value)}
              placeholder={t('r1tube.comments.placeholder')}
              rows={2}
              maxLength={1000}
              enterKeyHint="enter"
              className="max-h-[30dvh] w-full resize-y rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-3 py-2 text-base text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:border-[var(--color-border-emphasized)] focus:outline-none focus:ring-1 focus:ring-[var(--color-accent)] sm:text-sm"
            />
            <div className="mt-2 flex justify-end">
              <Button onClick={() => void post()} disabled={posting || !draft.trim()} className="min-h-[44px] gap-1.5" size="sm">
                {posting ? (
                  <Loader2 className="h-3.5 w-3.5 animate-spin" aria-hidden="true" />
                ) : (
                  <Send className="h-3.5 w-3.5" aria-hidden="true" />
                )}
                {t('r1tube.comments.post')}
              </Button>
            </div>
          </div>
        </div>
      ) : (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('r1tube.comments.signedOut')}</p>
      )}

      {error && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {error}
        </p>
      )}

      {loading ? (
        <R1Loading label={t('r1tube.player.loading')} rows={2} />
      ) : comments.length === 0 ? (
        <p className="text-sm text-[var(--color-text-secondary)]">{t('r1tube.comments.empty')}</p>
      ) : (
        <ul className="space-y-4">
          {comments.map((c) => (
            <li key={c.id} className="flex items-start gap-3">
              <TeacherAvatar teacherId={c.authorId} name={c.authorName} size={32} />
              <div className="min-w-0 flex-1">
                <p className="text-xs font-semibold text-[var(--color-text-primary)]">
                  {c.authorName ?? '—'}
                  <span className="ms-2 font-normal text-[var(--color-text-disabled)]">
                    {formatRelativeTime(c.createdAt, Date.now(), locale)}
                  </span>
                </p>
                <p className="mt-0.5 whitespace-pre-wrap break-words [overflow-wrap:anywhere] text-sm leading-relaxed text-[var(--color-text-secondary)]">
                  {c.body}
                </p>
              </div>
              {c.canDelete && (
                <button
                  type="button"
                  onClick={() => void remove(c.id)}
                  aria-label={t('r1tube.comments.delete')}
                  className="rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
                >
                  <Trash2 className="h-4 w-4" aria-hidden="true" />
                </button>
              )}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

export default function R1TubeVideoPage() {
  const { t, locale } = useI18n();
  const params = useParams<{ id: string }>();
  const videoId = params?.id ?? '';

  const [video, setVideo] = useState<PublicVideo | null>(null);
  const [playback, setPlayback] = useState<Playback | null>(null);
  const [playbackState, setPlaybackState] = useState<PlaybackState>('idle');
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');
  const [related, setRelated] = useState<PublicVideo[]>([]);
  const [relatedLoading, setRelatedLoading] = useState(true);
  const [liked, setLiked] = useState(false);
  const [disliked, setDisliked] = useState(false);
  const [likeCount, setLikeCount] = useState(0);
  const [dislikeCount, setDislikeCount] = useState(0);
  const [saved, setSaved] = useState(false);
  const [reactionBusy, setReactionBusy] = useState(false);
  const [saveBusy, setSaveBusy] = useState(false);
  const [actionError, setActionError] = useState('');
  const [copied, setCopied] = useState(false);
  const [purchaseNote, setPurchaseNote] = useState('');
  const [purchasing, setPurchasing] = useState(false);

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const report = useViewReporter(videoId, !!playback);

  useEffect(() => {
    if (!videoId) return;
    let cancelled = false;
    (async () => {
      setLoading(true);
      setError('');
      setPlayback(null);
      setPlaybackState('idle');
      setRelatedLoading(true);
      try {
        const res = await fetch(`/api/r1tube/videos/${videoId}`, { credentials: 'same-origin' });
        if (res.status === 404) throw new Error('not_found');
        if (!res.ok) throw new Error('load_failed');
        const data = await res.json();
        if (cancelled) return;
        const v = data.video as PublicVideo;
        setVideo(v);
        setLiked(!!v.liked);
        setDisliked(!!v.disliked);
        setLikeCount(v.likeCount ?? 0);
        setDislikeCount(v.dislikeCount ?? 0);
        setSaved(!!v.saved);

        if (data.playable) {
          const pb = await fetch(`/api/r1tube/videos/${videoId}/playback`, {
            credentials: 'same-origin',
          });
          if (cancelled) return;
          if (pb.ok) {
            setPlayback((await pb.json()) as Playback);
            setPlaybackState('ok');
          } else if (pb.status === 402 || pb.status === 403) {
            setPlaybackState('locked');
          } else {
            // Published but not streamable yet (e.g. still processing).
            setPlaybackState('unavailable');
          }
        } else {
          setPlaybackState(v.accessMode === 'paid' ? 'locked' : 'unavailable');
        }

        // Related rail: same subject first, else popular; always excludes self.
        try {
          const relatedUrl = v.subject
            ? `/api/r1tube/videos?subject=${encodeURIComponent(v.subject)}&excludeId=${videoId}&limit=8`
            : `/api/r1tube/videos?excludeId=${videoId}&sort=popular&limit=8`;
          const rel = await fetch(relatedUrl, { credentials: 'same-origin' });
          if (!cancelled && rel.ok) {
            const relData = await rel.json();
            if (Array.isArray(relData.videos)) setRelated(relData.videos);
          }
        } catch {
          // Related rail is supplementary — a failure never blocks the page.
        } finally {
          if (!cancelled) setRelatedLoading(false);
        }
      } catch (e) {
        if (!cancelled) {
          setError(e instanceof Error && e.message === 'not_found' ? t('r1tube.player.unavailable') : t('r1tube.error.generic'));
        }
      } finally {
        if (!cancelled) setLoading(false);
      }
    })();
    return () => {
      cancelled = true;
    };
  }, [videoId, t]);

  const applyReaction = (data: { liked?: boolean; disliked?: boolean; likeCount?: number; dislikeCount?: number }) => {
    if (typeof data.liked === 'boolean') setLiked(data.liked);
    if (typeof data.disliked === 'boolean') setDisliked(data.disliked);
    if (typeof data.likeCount === 'number') setLikeCount(data.likeCount);
    if (typeof data.dislikeCount === 'number') setDislikeCount(data.dislikeCount);
  };

  const react = async (kind: 'like' | 'dislike') => {
    if (!video || reactionBusy) return;
    setReactionBusy(true);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${video.id}/${kind}`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      if (res.ok) {
        applyReaction(await res.json());
      } else {
        setActionError(t('r1tube.watch.actionFailed'));
      }
    } catch {
      setActionError(t('r1tube.watch.actionFailed'));
    } finally {
      setReactionBusy(false);
    }
  };

  const toggleSave = async () => {
    if (!video || saveBusy) return;
    setSaveBusy(true);
    setActionError('');
    try {
      const res = await fetch(`/api/r1tube/videos/${video.id}/save`, {
        method: 'POST',
        credentials: 'same-origin',
        headers: { 'content-type': 'application/json' },
        body: '{}',
      });
      if (res.ok) {
        const data = await res.json();
        setSaved(!!data.saved);
      } else {
        setActionError(t('r1tube.watch.actionFailed'));
      }
    } catch {
      setActionError(t('r1tube.watch.actionFailed'));
    } finally {
      setSaveBusy(false);
    }
  };

  const share = async () => {
    try {
      await navigator.clipboard.writeText(window.location.href);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    } catch {
      // Clipboard unavailable — ignore rather than lying about success.
    }
  };

  const buy = async () => {
    if (!video || purchasing) return;
    setPurchasing(true);
    setPurchaseNote('');
    try {
      const res = await fetch(`/api/r1tube/videos/${video.id}/purchase`, {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({}),
      });
      const body = await res.json().catch(() => ({}));
      if (res.status === 503 && body.error === 'payment_provider_not_configured') {
        setPurchaseNote(t('r1tube.error.paymentNotConfigured'));
      } else if (res.status === 409 && body.error === 'already_purchased') {
        setPurchaseNote(t('r1tube.detail.owned'));
      } else if (!res.ok) {
        setPurchaseNote(t('r1tube.error.generic'));
      } else {
        // A configured provider answers with a checkout redirect or an
        // immediate entitlement — never an error.
        setPurchaseNote(
          typeof body.checkoutUrl === 'string' && body.checkoutUrl
            ? t('r1tube.detail.checkoutReady')
            : t('r1tube.detail.purchased')
        );
      }
    } catch {
      setPurchaseNote(t('r1tube.error.generic'));
    } finally {
      setPurchasing(false);
    }
  };

  if (loading) {
    return <R1Loading label={t('r1tube.player.loading')} rows={5} />;
  }

  if (error || !video) {
    return (
      <div className="space-y-6">
        <R1Error message={error || t('r1tube.error.generic')} />
        <Link href="/r1tube" className="text-xs font-medium hover:underline">
          {t('r1tube.detail.back')}
        </Link>
      </div>
    );
  }

  const locked = playbackState === 'locked';
  const unavailable = playbackState === 'unavailable';
  const views = t('r1tube.card.views', { count: formatCompactCount(video.viewCount, locale) });
  const date = formatRelativeTime(video.publishedAt, Date.now(), locale);

  return (
    <div className="grid gap-8 xl:grid-cols-[minmax(0,1fr)_360px]">
      {/* Primary column */}
      <div className="min-w-0 space-y-4">
        <div className="overflow-hidden rounded-xl bg-black">
          {playback?.kind === 'hosted' && (
            <video
              ref={videoRef}
              src={playback.playbackUrl}
              poster={video.thumbnailUrl ?? undefined}
              controls
              playsInline
              preload="metadata"
              className="aspect-video w-full bg-black"
              onTimeUpdate={(e) => {
                const el = e.currentTarget;
                // Report roughly every 30 seconds of unique playback.
                if (Math.floor(el.currentTime) % 30 === 0) void report(el.currentTime);
              }}
              onPause={(e) => void report(e.currentTarget.currentTime)}
              onEnded={(e) => void report(e.currentTarget.currentTime)}
            />
          )}

          {playback?.kind === 'external' && (
            <div className="aspect-video w-full">
              <iframe
                src={playback.embedUrl}
                title={video.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture"
                allowFullScreen
                className="h-full w-full border-0"
              />
            </div>
          )}

          {locked && (
            <div className="flex aspect-video flex-col items-start justify-center gap-3 overflow-y-auto bg-[var(--color-background-surface)] p-4 sm:gap-4 sm:p-8">
              <div className="flex items-center gap-2 text-[var(--color-text-primary)]">
                <Lock className="h-4 w-4 shrink-0" aria-hidden="true" />
                <span className="text-[15px] font-semibold">{t('r1tube.detail.locked.title')}</span>
              </div>
              <p className="max-w-md text-[13px] leading-relaxed text-[var(--color-text-secondary)]">
                {t('r1tube.detail.locked.body')}
              </p>
              <div className="flex w-full flex-col gap-2 sm:w-auto sm:flex-row sm:flex-wrap">
                <Button onClick={() => void buy()} disabled={purchasing} className="w-full gap-1.5 sm:w-auto">
                  {purchasing ? (
                    <Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" />
                  ) : (
                    <CreditCard className="h-4 w-4" aria-hidden="true" />
                  )}
                  {t('r1tube.detail.buyFor', { price: formatMad(video.priceCents) })}
                </Button>
                <Link href="/plans" className="w-full sm:w-auto">
                  <Button variant="secondary" className="w-full sm:w-auto">
                    {t('r1tube.detail.upgrade')}
                  </Button>
                </Link>
              </div>
              {purchaseNote && (
                <p className="text-xs text-[var(--color-on-warning-muted)]" role="status">
                  {purchaseNote}
                </p>
              )}
            </div>
          )}

          {unavailable && (
            <div className="flex aspect-video items-center justify-center bg-[var(--color-background-surface)] p-8">
              <p className="text-sm text-[var(--color-text-secondary)]">{t('r1tube.player.unavailable')}</p>
            </div>
          )}
        </div>

        <h1 className="break-words text-lg font-bold leading-snug tracking-tight text-[var(--color-text-primary)] sm:text-xl">
          {video.title}
        </h1>

        {/* Channel + actions. On a phone the four reaction controls wrap onto
            their own full-width row (right-aligned on desktop) instead of the
            `ms-auto` gutter squeezing them beside the channel name. */}
        <div className="flex flex-wrap items-center gap-3">
          <Link href={`/r1tube/channel/${video.teacherId}`} className="flex min-w-0 items-center gap-3">
            <TeacherAvatar teacherId={video.teacherId} name={video.teacherName} size={40} />
            <span className="truncate text-sm font-semibold text-[var(--color-text-primary)]">
              {video.teacherName ?? '—'}
            </span>
          </Link>

          <SubscribeButton teacherId={video.teacherId} />

          <div className="flex w-full flex-wrap items-center gap-2 sm:ms-auto sm:w-auto sm:justify-end">
            <ActionButton
              active={liked}
              onClick={() => void react('like')}
              disabled={reactionBusy}
              icon={<ThumbsUp className="h-4 w-4" aria-hidden="true" />}
              label={`${t('r1tube.watch.like')} · ${formatCompactCount(likeCount, locale)}`}
            />
            <ActionButton
              active={disliked}
              onClick={() => void react('dislike')}
              disabled={reactionBusy}
              icon={<ThumbsDown className="h-4 w-4" aria-hidden="true" />}
              label={`${t('r1tube.watch.dislike')} · ${formatCompactCount(dislikeCount, locale)}`}
            />
            <ActionButton
              active={saved}
              onClick={() => void toggleSave()}
              disabled={saveBusy}
              icon={<Bookmark className="h-4 w-4" aria-hidden="true" />}
              label={saved ? t('r1tube.watch.saved') : t('r1tube.watch.save')}
            />
            <button
              type="button"
              onClick={() => void share()}
              className="flex min-h-[44px] items-center gap-1.5 rounded-full border border-[var(--color-border-control)] px-4 py-2 text-sm font-medium text-[var(--color-text-primary)] transition-colors hover:border-[var(--color-border-emphasized)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)] focus-visible:ring-offset-2"
            >
              {copied ? <Check className="h-4 w-4" aria-hidden="true" /> : <Share2 className="h-4 w-4" aria-hidden="true" />}
              {copied ? t('r1tube.watch.copied') : t('r1tube.watch.share')}
              <span aria-live="polite" className="sr-only">
                {copied ? t('r1tube.watch.copied') : ''}
              </span>
            </button>
          </div>
        </div>

        {actionError && (
          <p className="text-xs text-[var(--color-error)]" role="alert">
            {actionError}
          </p>
        )}

        {/* Description panel */}
        <div className="rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-surface)] p-4 text-sm">
          <p className="font-medium tabular-nums text-[var(--color-text-primary)]">
            {views}
            {date ? ` · ${date}` : ''}
            {video.subject ? ` · ${video.subject}` : ''}
          </p>
          {video.description && (
            <p className="mt-2 whitespace-pre-wrap break-words [overflow-wrap:anywhere] leading-relaxed text-[var(--color-text-secondary)]">
              {video.description}
            </p>
          )}
        </div>

        {playbackState === 'ok' && (
          <p className="text-[11px] text-[var(--color-text-disabled)]">{t('r1tube.player.reportHint')}</p>
        )}

        <CommentsSection video={video} />
      </div>

      {/* Related rail */}
      <aside className="min-w-0" aria-label={t('r1tube.watch.related')}>
        <h2 className="mb-3 text-sm font-semibold uppercase tracking-[0.08em] text-[var(--color-text-secondary)]">
          {t('r1tube.watch.related')}
        </h2>
        <div className="space-y-3">
          {related.map((r) => (
            <VideoCard key={r.id} video={r} layout="row" />
          ))}
          {relatedLoading && related.length === 0 && (
            <p className="text-xs text-[var(--color-text-disabled)]">{t('r1tube.watch.relatedLoading')}</p>
          )}
          {!relatedLoading && related.length === 0 && (
            <R1Empty title={t('r1tube.empty.title')} body={t('r1tube.empty.body')} />
          )}
        </div>
      </aside>
    </div>
  );
}
