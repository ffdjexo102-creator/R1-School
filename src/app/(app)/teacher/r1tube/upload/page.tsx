// ─── R1Tube Studio — Upload ─────────────────────────────────────────────────
// Create a video, then attach its media. Two sources are supported: a local
// file (multipart upload through XHR so the progress bar is real, not a fake
// animation) or a YouTube URL import. The draft row is created first — the
// upload route requires an owned video id — and the file's duration is probed
// in the browser so the DB has a truthful value even if the probe fails
// (then `null` is sent and the server keeps whatever it had).

'use client';

import React, { useCallback, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import Link from 'next/link';
import { ArrowRight, Ban, FileVideo, Loader2, Upload, X, Youtube } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { Progress } from '@/components/ui/progress';
import { Badge } from '@/components/ui/badge';
import { StudioHeader } from '@/components/r1tube/studio/StudioShell';
import { useI18n } from '@/lib/i18n/provider';
import { iconTapTarget } from '@/lib/touch-targets';
import { EDUCATION_LEVELS } from '@/lib/r1/education';
import { ALLOWED_VIDEO_MIME_TYPES, MAX_PRICE_CENTS, MAX_VIDEO_BYTES, MIN_PRICE_CENTS } from '@/lib/r1tube/constants';

const SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'History',
  'Geography',
  'General Studies',
] as const;

type Phase = 'idle' | 'creating' | 'uploading' | 'importing' | 'done';
type Source = 'file' | 'youtube';

/** Read the real duration from the chosen file; resolves null on any failure. */
function probeDuration(file: File): Promise<number | null> {
  return new Promise((resolve) => {
    const url = URL.createObjectURL(file);
    const el = document.createElement('video');
    el.preload = 'metadata';
    const finish = (value: number | null) => {
      URL.revokeObjectURL(url);
      el.removeAttribute('src');
      resolve(value);
    };
    el.onloadedmetadata = () => {
      const d = el.duration;
      finish(Number.isFinite(d) && d > 0 ? Math.floor(d) : null);
    };
    el.onerror = () => finish(null);
    // Some containers never fire loadedmetadata; don't hang the flow on it.
    window.setTimeout(() => finish(null), 8000);
    el.src = url;
  });
}

export default function StudioUploadPage() {
  const { t, formatNumber } = useI18n();
  const router = useRouter();

  const [phase, setPhase] = useState<Phase>('idle');
  const [progress, setProgress] = useState(0);
  const [error, setError] = useState('');
  const xhrRef = useRef<XMLHttpRequest | null>(null);

  // Metadata
  const [title, setTitle] = useState('');
  const [description, setDescription] = useState('');
  const [subject, setSubject] = useState('');
  const [level, setLevel] = useState('');
  const [accessMode, setAccessMode] = useState<'free' | 'paid'>('free');
  const [priceMad, setPriceMad] = useState('5.00');

  // Source
  const [source, setSource] = useState<Source>('file');
  const [file, setFile] = useState<File | null>(null);
  const [fileError, setFileError] = useState('');
  const [youtubeUrl, setYoutubeUrl] = useState('');

  const priceCents = Math.min(
    MAX_PRICE_CENTS,
    Math.max(MIN_PRICE_CENTS, Math.round((Number(priceMad.replace(',', '.')) || 0) * 100))
  );

  const pickFile = (next: File | null) => {
    setFileError('');
    if (!next) {
      setFile(null);
      return;
    }
    if (!ALLOWED_VIDEO_MIME_TYPES.includes(next.type)) {
      setFileError(t('r1studio.upload.badType'));
      setFile(null);
      return;
    }
    if (next.size > MAX_VIDEO_BYTES) {
      setFileError(t('r1studio.upload.tooLarge'));
      setFile(null);
      return;
    }
    setFile(next);
  };

  const cancel = useCallback(() => {
    xhrRef.current?.abort();
    xhrRef.current = null;
    setPhase('idle');
    setProgress(0);
  }, []);

  const startUpload = async () => {
    if (phase !== 'idle' || !title.trim() || !file) return;
    setError('');
    setPhase('creating');
    setProgress(0);

    try {
      const duration = await probeDuration(file);

      const createRes = await fetch('/api/r1tube/videos', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({
          title: title.trim(),
          description: description.trim(),
          subject: subject || null,
          educationLevel: level || null,
          mediaKind: 'hosted',
          accessMode,
          ...(accessMode === 'paid' ? { priceCents } : {}),
          ...(duration ? { durationSeconds: duration } : {}),
        }),
      });
      const created = await createRes.json().catch(() => ({}));
      if (!createRes.ok) {
        setError(
          Array.isArray(created.details) && created.details.length
            ? String(created.details[0])
            : t('r1studio.error')
        );
        setPhase('idle');
        return;
      }

      const videoId: string = created.video?.id;
      if (!videoId) {
        setError(t('r1studio.error'));
        setPhase('idle');
        return;
      }

      setPhase('uploading');
      const form = new FormData();
      form.set('video', file);
      if (duration) form.set('durationSeconds', String(duration));

      const ok = await new Promise<boolean>((resolve) => {
        const xhr = new XMLHttpRequest();
        xhrRef.current = xhr;
        xhr.open('POST', `/api/r1tube/videos/${videoId}/upload`);
        xhr.withCredentials = true;
        xhr.upload.onprogress = (e) => {
          if (e.lengthComputable) setProgress(Math.round((e.loaded / e.total) * 100));
        };
        xhr.onload = () => resolve(xhr.status >= 200 && xhr.status < 300);
        xhr.onerror = () => resolve(false);
        xhr.onabort = () => resolve(false);
        xhr.send(form);
      });

      xhrRef.current = null;

      if (!ok) {
        setError(t('r1studio.upload.failed'));
        setPhase('idle');
        setProgress(0);
        // The draft exists — send the teacher there so the upload can be retried.
        router.push(`/teacher/r1tube/content/${videoId}`);
        return;
      }

      setProgress(100);
      setPhase('done');
      window.setTimeout(() => router.push('/teacher/r1tube/content'), 600);
    } catch {
      setError(t('r1studio.error'));
      setPhase('idle');
    }
  };

  const startImport = async () => {
    if (phase !== 'idle' || !title.trim() || !youtubeUrl.trim()) return;
    setError('');
    setPhase('importing');
    try {
      // Import creates the row from the URL's metadata server-side.
      const res = await fetch('/api/r1tube/import', {
        method: 'POST',
        headers: { 'content-type': 'application/json' },
        credentials: 'same-origin',
        body: JSON.stringify({ url: youtubeUrl.trim() }),
      });
      const body = await res.json().catch(() => ({}));
      if (!res.ok) {
        setError(body.error ? String(body.error) : t('r1studio.error'));
        setPhase('idle');
        return;
      }
      setPhase('done');
      window.setTimeout(() => router.push('/teacher/r1tube/content'), 600);
    } catch {
      setError(t('r1studio.error'));
      setPhase('idle');
    }
  };

  const busy = phase !== 'idle' && phase !== 'done';
  const canSubmit =
    title.trim() !== '' && (source === 'file' ? !!file : youtubeUrl.trim() !== '') && !busy;

  return (
    <div className="mx-auto max-w-2xl space-y-6 pb-12">
      <StudioHeader
        title={t('r1studio.upload.title')}
        description={t('r1studio.upload.lede')}
        actions={
          <Link href="/teacher/r1tube/content">
            <Button size="sm" variant="ghost" className="gap-1.5">
              <ArrowRight className="h-3.5 w-3.5 rtl:rotate-180" aria-hidden />
              {t('r1studio.nav.content')}
            </Button>
          </Link>
        }
      />

      {/* Details */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
          {t('r1studio.form.details')}
        </h2>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.title')}</span>
          <Input value={title} onChange={(e) => setTitle(e.target.value)} maxLength={180} enterKeyHint="next" className="h-10" />
        </label>
        <label className="block">
          <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">
            {t('studio.field.description')}
          </span>
          <textarea
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            rows={3}
            maxLength={5000}
            // Cap the height so the soft keyboard cannot push the Publish /
            // Import button (the last control on a tall single-column form)
            // out of reach; the field scrolls internally past this point.
            className="max-h-[35dvh] w-full rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-card)] px-3 py-2 text-sm text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] focus:outline-none focus:ring-2 focus:ring-[var(--color-accent)]"
          />
        </label>
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.subject')}</span>
            <Select
              value={subject}
              onChange={(e) => setSubject(e.target.value)}
              aria-label={t('studio.field.subject')}
            >
              <option value="">—</option>
              {SUBJECTS.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.level')}</span>
            <Select
              value={level}
              onChange={(e) => setLevel(e.target.value)}
              aria-label={t('studio.field.level')}
            >
              <option value="">—</option>
              {EDUCATION_LEVELS.map((l) => (
                <option key={l.id} value={l.id}>
                  {l.shortLabel}
                </option>
              ))}
            </Select>
          </div>
          <div>
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.access')}</span>
            <Select
              value={accessMode}
              onChange={(e) => setAccessMode(e.target.value as 'free' | 'paid')}
              aria-label={t('studio.field.access')}
            >
              <option value="free">{t('studio.access.free')}</option>
              <option value="paid">{t('studio.access.paid')}</option>
            </Select>
          </div>
          {accessMode === 'paid' && (
            <label>
              <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">{t('studio.field.price')}</span>
              <Input
                value={priceMad}
                onChange={(e) => setPriceMad(e.target.value)}
                inputMode="decimal"
                className="h-10"
              />
            </label>
          )}
        </div>
      </section>

      {/* Source */}
      <section className="space-y-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-5 shadow-[var(--shadow-low)]">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <h2 className="text-[13px] font-semibold uppercase tracking-[0.1em] text-[var(--color-text-secondary)]">
            {t('r1studio.form.media')}
          </h2>
          <div className="flex gap-1">
            <button
              onClick={() => setSource('file')}
              disabled={busy}
              className={
                'rounded-[var(--radius-element,6px)] px-2.5 py-1 text-[12px] font-medium transition-colors ' +
                (source === 'file'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')
              }
            >
              {t('r1studio.content.mediaHosted')}
            </button>
            <button
              onClick={() => setSource('youtube')}
              disabled={busy}
              className={
                'rounded-[var(--radius-element,6px)] px-2.5 py-1 text-[12px] font-medium transition-colors ' +
                (source === 'youtube'
                  ? 'bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                  : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]')
              }
            >
              {t('r1studio.content.mediaExternal')}
            </button>
          </div>
        </div>

        {source === 'file' ? (
          <div className="space-y-3">
            {file ? (
              <div className="flex items-center gap-3 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] px-3 py-2.5">
                <FileVideo className="h-4 w-4 shrink-0 text-[var(--color-text-disabled)]" aria-hidden />
                <div className="min-w-0 flex-1">
                  <p className="truncate text-[13px] font-medium text-[var(--color-text-primary)]">{file.name}</p>
                  <p className="text-[11px] tabular-nums text-[var(--color-text-disabled)]">
                    {(file.size / (1024 * 1024)).toFixed(1)} MB
                  </p>
                </div>
                {!busy && (
                  <button
                    onClick={() => setFile(null)}
                    aria-label={t('r1studio.cancel')}
                    className={iconTapTarget('-m-1 shrink-0 rounded p-1 text-[var(--color-text-disabled)] transition-colors hover:bg-[var(--color-error-muted)] hover:text-[var(--color-error)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]')}
                  >
                    <X className="h-4 w-4" aria-hidden />
                  </button>
                )}
              </div>
            ) : (
              <label className="flex cursor-pointer flex-col items-center justify-center gap-2 rounded-[var(--radius-element,8px)] border-2 border-dashed border-[var(--color-border-control)] px-4 py-10 text-center transition-colors hover:border-[var(--color-border-emphasized)]">
                <Upload className="h-6 w-6 text-[var(--color-text-disabled)]" aria-hidden />
                <span className="text-[13px] text-[var(--color-text-secondary)]">{t('r1studio.upload.drop')}</span>
                <span className="text-[11px] text-[var(--color-text-disabled)]">{t('r1studio.upload.choose')}</span>
                <input
                  type="file"
                  accept={ALLOWED_VIDEO_MIME_TYPES.join(',')}
                  onChange={(e) => pickFile(e.target.files?.[0] ?? null)}
                  className="sr-only"
                />
              </label>
            )}
            {fileError && (
              <p className="text-xs text-[var(--color-error)]" role="alert">
                {fileError}
              </p>
            )}
          </div>
        ) : (
          <label className="block">
            <span className="mb-1 block text-xs font-medium text-[var(--color-text-secondary)]">YouTube</span>
            <Input
              value={youtubeUrl}
              onChange={(e) => setYoutubeUrl(e.target.value)}
              placeholder="https://www.youtube.com/watch?v=…"
              className="h-10"
              disabled={busy}
            />
          </label>
        )}
      </section>

      {/* Progress + actions */}
      {phase === 'uploading' && (
        <div className="space-y-2 rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-4 shadow-[var(--shadow-low)]">
          <div className="flex items-center justify-between text-[12px]">
            <span className="font-medium text-[var(--color-text-primary)]">
              {progress === 0
                ? t('r1studio.upload.starting')
                : t('r1studio.upload.uploading', { percent: String(progress) })}
            </span>
            <Button size="sm" variant="ghost" onClick={cancel} className="gap-1">
              <Ban className="h-3.5 w-3.5" aria-hidden />
              {t('r1studio.cancel')}
            </Button>
          </div>
          <Progress value={progress} aria-label={t('r1studio.upload.uploading', { percent: String(progress) })} />
        </div>
      )}

      {phase === 'done' && (
        <p className="rounded-[var(--radius-element,8px)] border border-[var(--color-border-success)] bg-[var(--color-success-muted)] px-4 py-3 text-[13px] font-medium text-[var(--color-on-success-muted)]" role="status">
          {t('r1studio.upload.done')}
        </p>
      )}

      {error && (
        <p className="text-xs text-[var(--color-error)]" role="alert">
          {error}
        </p>
      )}

      {/* Publish / Import. On a phone this stacks so the primary action gets a
          full-width, easy-to-reach target and the filename/size line can wrap
          instead of forcing the row to overflow. */}
        <div className="flex flex-col-reverse items-stretch gap-3 sm:flex-row sm:items-center sm:justify-between">
          <p className="min-w-0 break-words text-[11px] text-[var(--color-text-disabled)] sm:truncate">
            {file ? `${file.name} · ${(file.size / (1024 * 1024)).toFixed(1)} MB / 100 MB` : t('r1studio.upload.lede')}
          </p>
          {source === 'file' ? (
            <Button onClick={() => void startUpload()} disabled={!canSubmit} className="w-full gap-1.5 sm:w-auto">
              {busy ? <Loader2 className="h-4 w-4 animate-spin" aria-hidden /> : <Upload className="h-4 w-4" aria-hidden />}
              {t('studio.upload')}
            </Button>
          ) : (
            <Button onClick={() => void startImport()} disabled={!canSubmit} className="w-full gap-1.5 sm:w-auto">
              {busy ? (
                <Loader2 className="h-4 w-4 animate-spin" aria-hidden />
              ) : (
                <Youtube className="h-4 w-4" aria-hidden />
              )}
              {t('studio.import')}
            </Button>
          )}
        </div>

      {source === 'file' && (
        <p className="text-[11px] leading-relaxed text-[var(--color-text-disabled)]">
          <Badge variant="outline" className="me-1.5 align-middle">
            {formatNumber(MAX_VIDEO_BYTES / (1024 * 1024))} MB
          </Badge>
          {t('r1studio.upload.lede')}
        </p>
      )}
    </div>
  );
}
