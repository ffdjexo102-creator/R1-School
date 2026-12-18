'use client';

import React, { useMemo, useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ImagePlus,
  Loader2,
  Megaphone,
  X,
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { R1Error } from '@/components/r1/R1';
import { R1Field, R1Textarea } from '@/components/r1/R1Forms';
import { cn } from '@/lib/utils';
import { MAX_IMAGES_PER_MESSAGE, validateChatImage } from '@/lib/ai/gemini';
import { uploadCommunityImage } from '@/lib/supabase/social';
import {
  createAcademicPost,
} from '@/lib/community/api';
import {
  POST_TYPE_LABELS,
  STUDENT_POST_TYPES,
  canPublishAnnouncements,
  validatePostInput,
  type PostType,
  type ReferenceItem,
} from '@/lib/community/types';
import { PaperPreview } from './PaperBody';

interface ComposerProps {
  viewerId: string;
  viewerName: string;
  viewerRoles: string[];
  defaultType?: PostType;
  onPublished?: (postId: string) => void;
}

interface StagedImage {
  id: string;
  dataUrl: string;
}

const STEPS = ['Metadata', 'Content', 'Preview & publish'] as const;

function Field({
  label,
  hint,
  children,
  htmlFor,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
  htmlFor?: string;
}) {
  return (
    <R1Field label={label} hint={hint} htmlFor={htmlFor}>
      {children}
    </R1Field>
  );
}

export default function Composer({ viewerId, viewerName, viewerRoles, defaultType = 'discussion', onPublished }: ComposerProps) {
  const router = useRouter();
  const canAnnounce = canPublishAnnouncements(viewerRoles);
  const availableTypes: PostType[] = canAnnounce
    ? [...STUDENT_POST_TYPES, 'announcement']
    : STUDENT_POST_TYPES;

  const [type, setType] = useState<PostType>(
    availableTypes.includes(defaultType) ? defaultType : 'discussion',
  );
  const isPaper = type === 'paper';

  // Shared fields
  const [title, setTitle] = useState('');
  const [content, setContent] = useState('');
  const [subject, setSubject] = useState('');
  const [topic, setTopic] = useState('');

  // Paper metadata
  const [abstract, setAbstract] = useState('');
  const [faculty, setFaculty] = useState('');
  const [level, setLevel] = useState('');
  const [keywordsRaw, setKeywordsRaw] = useState('');
  const [authorsRaw, setAuthorsRaw] = useState('');
  const [references, setReferences] = useState<ReferenceItem[]>([{ title: '', url: '' }]);
  const [attachmentUrl, setAttachmentUrl] = useState('');

  const [step, setStep] = useState(0);
  const [images, setImages] = useState<StagedImage[]>([]);
  const [imageError, setImageError] = useState('');
  const [publishing, setPublishing] = useState(false);
  const [error, setError] = useState('');
  const fileRef = useRef<HTMLInputElement>(null);

  const keywords = useMemo(
    () => keywordsRaw.split(/[,;]/).map((k) => k.trim()).filter(Boolean).slice(0, 12),
    [keywordsRaw],
  );
  const authorsList = useMemo(
    () =>
      authorsRaw
        .split(/[,;]/)
        .map((a) => a.trim())
        .filter(Boolean)
        .slice(0, 20),
    [authorsRaw],
  );

  const addImages = (files: FileList | null) => {
    if (!files?.length) return;
    setImageError('');
    Array.from(files).forEach((file) => {
      const err = validateChatImage(file);
      if (err) {
        setImageError(err);
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        if (typeof reader.result !== 'string') return;
        setImages((prev) => {
          if (prev.length >= MAX_IMAGES_PER_MESSAGE) {
            setImageError(`Maximum ${MAX_IMAGES_PER_MESSAGE} images per post.`);
            return prev;
          }
          return [
            ...prev,
            { id: `${Date.now()}-${Math.random().toString(36).slice(2, 8)}`, dataUrl: reader.result as string },
          ];
        });
      };
      reader.readAsDataURL(file);
    });
    if (fileRef.current) fileRef.current.value = '';
  };

  /** Step gate — validates only what the current step owns. */
  const canAdvance = (): boolean => {
    if (isPaper) {
      if (step === 0) {
        const probe = validatePostInput({
          postType: 'paper',
          content: 'x'.repeat(40),
          title,
          abstract,
          subject,
          faculty,
          topic,
          level,
          keywords,
          authorsList,
        });
        return probe[0].ok;
      }
      if (step === 1) return content.trim().length > 0;
      return true;
    }
    if (type === 'question' || type === 'announcement') {
      return title.trim().length >= 3 && content.trim().length >= 1;
    }
    return content.trim().length >= 1;
  };

  const stepError = (): string => {
    if (!canAdvance()) {
      if (isPaper && step === 0) return 'Complete the required paper metadata (title ≥ 6 chars, abstract ≥ 40 chars, subject, at least one keyword).';
      if (isPaper && step === 1) return 'The paper body cannot be empty.';
      if ((type === 'question' || type === 'announcement') && title.trim().length < 3)
        return 'Give your post a clear question/title (at least 3 characters).';
      return 'Write something before continuing.';
    }
    return '';
  };

  const publish = async () => {
    const input = isPaper
      ? {
          postType: 'paper' as const,
          content,
          title,
          abstract,
          subject,
          faculty,
          topic,
          level,
          keywords,
          authorsList: [...authorsList, viewerName].filter((v, i, arr) => arr.indexOf(v) === i),
          referencesList: references.filter((r) => r.title.trim()),
          attachmentUrl,
        }
      : ({
          postType: type,
          content,
          title: title.trim(),
          subject: subject.trim(),
          topic: topic.trim(),
        } as const);

    const [verdict, validationError] = validatePostInput(input);
    if (!verdict.ok) {
      setError(validationError || 'Invalid input');
      return;
    }

    setPublishing(true);
    setError('');
    try {
      let mediaUrls: string[] | undefined;
      if (images.length > 0) {
        const uploads = await Promise.all(
          images.map(async (img) => {
            const meta = img.dataUrl.slice(0, img.dataUrl.indexOf(','));
            const mime = meta.match(/^data:([^;]+)/)?.[1] || 'application/octet-stream';
            const binary = atob(img.dataUrl.slice(img.dataUrl.indexOf(',') + 1));
            const bytes = new Uint8Array(binary.length);
            for (let i = 0; i < binary.length; i += 1) bytes[i] = binary.charCodeAt(i);
            const blob = new Blob([bytes], { type: mime });
            try {
              return { ok: true as const, path: await uploadCommunityImage(viewerId, blob) };
            } catch {
              return { ok: false as const, path: '' };
            }
          }),
        );
        const failed = uploads.filter((u) => !u.ok).length;
        if (failed > 0) throw new Error(`${failed} image upload(s) failed. Try again.`);
        mediaUrls = uploads.map((u) => u.path);
      }

      const postId = await createAcademicPost(viewerId, verdict.data);
      if (mediaUrls && mediaUrls.length > 0) {
        const { updateAcademicPost } = await import('@/lib/community/api');
        await updateAcademicPost(postId, { media_urls: mediaUrls });
      }
      onPublished?.(postId);
      router.push(`/community/${postId}`);
    } catch (e) {
      setError(e instanceof Error ? e.message : 'Could not publish. Try again.');
    } finally {
      setPublishing(false);
    }
  };

  const steps = STEPS;

  return (
    <div className="space-y-6 border-t-2 border-[var(--color-border-emphasized)] pt-5">
      {/* Type selection */}
      <section aria-labelledby="composer-type" className="space-y-3">
        <h2 id="composer-type" className="r1-section-label text-[var(--color-text-secondary)]">
          Contribution type
        </h2>
        <div role="radiogroup" aria-label="Contribution type" className="flex flex-wrap gap-1.5">
          {availableTypes.map((t) => (
            <Button
              key={t}
              type="button"
              size="sm"
              variant={type === t ? 'default' : 'outline'}
              onClick={() => setType(t)}
              aria-pressed={type === t}
              className="text-xs"
            >
              {POST_TYPE_LABELS[t]}
            </Button>
          ))}
        </div>
        {type === 'announcement' && (
          <p className="flex items-center gap-1.5 text-[11px] text-[var(--color-text-secondary)]">
            <Megaphone className="h-3 w-3" /> Published with Faculty attribution and visible to the whole university.
          </p>
        )}
      </section>

      {/* Stepper (papers only) */}
      {isPaper && (
        <ol className="flex items-center gap-2 flex-wrap" aria-label="Publishing steps">
          {steps.map((s, i) => (
            <li key={s} className="flex items-center gap-2">
              <span
                aria-current={step === i ? 'step' : undefined}
                className={cn(
                  'inline-flex items-center gap-1.5 text-[11px] font-semibold',
                  i === step ? 'text-[var(--color-text-primary)]' : 'text-[var(--color-text-disabled)]',
                )}
              >
                <span
                  className={cn(
                    'flex h-5 w-5 items-center justify-center rounded-full border text-[10px] tabular-nums',
                    i === step
                      ? 'border-[var(--color-accent)] text-[var(--color-text-accent)]'
                      : i < step
                        ? 'border-[var(--color-accent)] bg-[var(--color-accent)] text-[var(--color-on-accent)]'
                        : 'border-[var(--color-border-emphasized)] text-[var(--color-text-disabled)]',
                  )}
                >
                  {i < step ? <Check className="h-3 w-3" /> : i + 1}
                </span>
                {s}
              </span>
              {i < steps.length - 1 && <span className="h-px w-4 bg-[var(--color-border)]" aria-hidden />}
            </li>
          ))}
        </ol>
      )}

      {/* ── Paper: Metadata ── */}
      {isPaper && step === 0 && (
        <section className="grid grid-cols-1 md:grid-cols-2 gap-4">
          <div className="md:col-span-2">
            <Field label="Title *" htmlFor="paper-title" hint="The full academic title of the work">
              <Input id="paper-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="The effect of spaced repetition on…" maxLength={300} />
            </Field>
          </div>
          <div className="md:col-span-2">
            <Field label="Abstract *" htmlFor="paper-abstract" hint="40–4000 characters summarizing method and findings">
              <R1Textarea id="paper-abstract" rows={5} value={abstract} onChange={(e) => setAbstract(e.target.value)} maxLength={4000} placeholder="We study…" />
            </Field>
          </div>
          <Field label="Subject *" htmlFor="paper-subject">
            <Input id="paper-subject" value={subject} onChange={(e) => setSubject(e.target.value)} placeholder="Mathematics" maxLength={150} />
          </Field>
          <Field label="Faculty" htmlFor="paper-faculty">
            <Input id="paper-faculty" value={faculty} onChange={(e) => setFaculty(e.target.value)} placeholder="Sciences" maxLength={150} />
          </Field>
          <Field label="Topic" htmlFor="paper-topic">
            <Input id="paper-topic" value={topic} onChange={(e) => setTopic(e.target.value)} placeholder="Learning science" maxLength={150} />
          </Field>
          <Field label="Educational level" htmlFor="paper-level">
            <Input id="paper-level" value={level} onChange={(e) => setLevel(e.target.value)} placeholder="Undergraduate · Stage 3" maxLength={80} />
          </Field>
          <Field label="Keywords * (comma separated)" htmlFor="paper-keywords" hint={`${keywords.length}/12`}>
            <Input id="paper-keywords" value={keywordsRaw} onChange={(e) => setKeywordsRaw(e.target.value)} placeholder="memory, education, retention" />
          </Field>
          <Field label="Co-authors (comma separated)" htmlFor="paper-authors" hint="You are added automatically as first author">
            <Input id="paper-authors" value={authorsRaw} onChange={(e) => setAuthorsRaw(e.target.value)} placeholder="A. Colleague, B. Advisor" />
          </Field>
          <div className="md:col-span-2 space-y-2">
            <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">References</p>
            {references.map((ref, i) => (
              <div key={i} className="flex flex-col sm:flex-row gap-2">
                <label className="sr-only" htmlFor={`ref-title-${i}`}>Reference {i + 1} title</label>
                <Input
                  id={`ref-title-${i}`}
                  value={ref.title}
                  onChange={(e) =>
                    setReferences((prev) => prev.map((r, j) => (j === i ? { ...r, title: e.target.value } : r)))
                  }
                  placeholder={`Reference ${i + 1} — title`}
                  className="flex-1"
                />
                <label className="sr-only" htmlFor={`ref-url-${i}`}>Reference {i + 1} URL (optional)</label>
                <Input
                  id={`ref-url-${i}`}
                  value={ref.url}
                  onChange={(e) =>
                    setReferences((prev) => prev.map((r, j) => (j === i ? { ...r, url: e.target.value } : r)))
                  }
                  placeholder="https://doi.org/…"
                  className="sm:max-w-[240px]"
                />
                <Button
                  size="icon"
                  variant="ghost"
                  aria-label={`Remove reference ${i + 1}`}
                  onClick={() => setReferences((prev) => prev.filter((_, j) => j !== i))}
                  disabled={references.length === 1}
                  className="h-9 w-9 shrink-0 text-[var(--color-text-secondary)] hover:text-[var(--color-text-error)]"
                >
                  <X className="h-3.5 w-3.5" />
                </Button>
              </div>
            ))}
            <Button size="sm" variant="outline" className="text-[11px]" onClick={() => setReferences((p) => [...p, { title: '', url: '' }])}>
              Add reference
            </Button>
          </div>
        </section>
      )}

      {/* ── Paper: Content / other types: full form ── */}
      {(isPaper ? step === 1 : true) && (
        <section className="space-y-4">
          {!isPaper && (
            <>
              {(type === 'question' || type === 'announcement') && (
                <Field label={type === 'question' ? 'Question *' : 'Title *'} htmlFor="post-title">
                  <Input id="post-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={300} placeholder={type === 'question' ? 'How do I prove…?' : 'Midterm schedule announcement'} />
                </Field>
              )}
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                <Field label="Subject (optional)" htmlFor="post-subject">
                  <Input id="post-subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={150} placeholder="Physics" />
                </Field>
                <Field label="Topic (optional)" htmlFor="post-topic">
                  <Input id="post-topic" value={topic} onChange={(e) => setTopic(e.target.value)} maxLength={150} placeholder="Mechanics" />
                </Field>
              </div>
            </>
          )}
          <Field
            label={isPaper ? 'Paper body *' : 'Content *'}
            htmlFor="post-content"
            hint={isPaper ? 'Sections, methods, results — plain text preserved line by line' : undefined}
          >
            <R1Textarea
              id="post-content"
              rows={isPaper ? 12 : 7}
              value={content}
              onChange={(e) => setContent(e.target.value)}
              maxLength={20000}
              placeholder={
                isPaper
                  ? '1. Introduction…\n\n2. Methodology…\n\n3. Results…'
                  : type === 'question'
                    ? 'Describe what you tried and where you got stuck…'
                    : 'Share your contribution with the community…'
              }
            />
          </Field>

          {!isPaper && images.length === 0 && (
            <Button type="button" variant="outline" size="sm" className="gap-1.5 text-xs" onClick={() => fileRef.current?.click()}>
              <ImagePlus className="h-3.5 w-3.5" /> Add figures or images
            </Button>
          )}
          <input ref={fileRef} type="file" accept="image/*" multiple hidden onChange={(e) => addImages(e.target.files)} aria-hidden />
          {images.length > 0 && (
            <div className="flex flex-wrap items-center gap-2">
              {images.map((img) => (
                <div key={img.id} className="relative group/img">
                  {/* eslint-disable-next-line @next/next/no-img-element */}
                  <img src={img.dataUrl} alt="Attachment preview" className="h-16 w-16 rounded-[var(--radius-element,8px)] object-cover border border-[var(--color-border)]" />
                  <button
                    type="button"
                    aria-label="Remove image"
                    onClick={() => setImages((prev) => prev.filter((i) => i.id !== img.id))}
                    className="absolute -top-2 -right-2 h-6 w-6 rounded-full bg-[var(--color-accent)] text-[var(--color-on-accent)] flex items-center justify-center hover:brightness-110"
                  >
                    <X className="h-3.5 w-3.5" />
                  </button>
                </div>
              ))}
              <span className="text-[10px] text-[var(--color-text-secondary)]">{images.length}/{MAX_IMAGES_PER_MESSAGE}</span>
            </div>
          )}
          {imageError && <R1Error message={imageError} />}

          {isPaper && (
            <div className="space-y-1">
              <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--color-text-secondary)]">Attachment link (optional)</p>
              <Input value={attachmentUrl} onChange={(e) => setAttachmentUrl(e.target.value)} placeholder="https://… PDF or dataset link" maxLength={2048} />
            </div>
          )}
        </section>
      )}

      {/* ── Paper: Preview — flows with the page scroll (the page is the
          single vertical scroll owner; no capped inner scroll region). ── */}
      {isPaper && step === 2 && (
        <section aria-label="Paper preview" className="border border-[var(--color-border)] rounded-[var(--radius-element,8px)] bg-[var(--color-background-card)] p-5 md:p-7">
          <PaperPreview
            title={title.trim()}
            abstract={abstract.trim()}
            subject={subject.trim()}
            faculty={faculty.trim()}
            topic={topic.trim()}
            level={level.trim()}
            keywords={keywords}
            authors={[...authorsList, viewerName].filter((v, i, arr) => arr.indexOf(v) === i)}
            references={references.filter((r) => r.title.trim())}
            authorName={viewerName}
          />
        </section>
      )}

      {/* ── Navigation ── */}
      <footer className="space-y-3">
        {error && <R1Error message={error} />}
        <div className="flex items-center justify-between gap-2 flex-wrap">
          <Button variant="ghost" size="sm" className="text-xs gap-1" onClick={() => router.push('/community')}>
            <ArrowLeft className="h-3.5 w-3.5" /> Back to community
          </Button>
          <div className="flex items-center gap-2">
            {isPaper && step > 0 && (
              <Button variant="outline" size="sm" className="text-xs gap-1" onClick={() => setStep(step - 1)}>
                <ArrowLeft className="h-3.5 w-3.5" /> {steps[step - 1]}
              </Button>
            )}
            {isPaper && step < 2 && (
              <Button
                size="sm"
                className="text-xs gap-1.5"
                disabled={!canAdvance()}
                title={!canAdvance() ? stepError() : undefined}
                onClick={() => {
                  setError('');
                  setStep(step + 1);
                }}
              >
                Next: {steps[step + 1]} <ArrowRight className="h-3.5 w-3.5" />
              </Button>
            )}
            {(isPaper ? step === 2 : true) && (
              <Button
                size="sm"
                className="text-xs font-semibold gap-1.5"
                onClick={publish}
                disabled={publishing || !canAdvance()}
                title={!canAdvance() ? stepError() : undefined}
              >
                {publishing ? (
                  <>
                    <Loader2 className="h-3.5 w-3.5 animate-spin" /> Publishing…
                  </>
                ) : (
                  <>
                    <Check className="h-3.5 w-3.5" /> Publish {isPaper ? 'paper' : POST_TYPE_LABELS[type].toLowerCase()}
                  </>
                )}
              </Button>
            )}
          </div>
        </div>
        {(!isPaper || step < 2) && !canAdvance() && (
          <p className="text-right text-[11px] text-[var(--color-text-secondary)]">{stepError()}</p>
        )}
      </footer>
    </div>
  );
}
