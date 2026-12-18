'use client';

import React from 'react';
import { FileText } from 'lucide-react';
import CommunityImage from './CommunityImage';
import type { AcademicPostRow } from '@/lib/community/api';
import { formatAcademicDate } from '@/lib/community/format';
import { useI18n } from '@/lib/i18n/provider';

/**
 * Full academic reading view for a scientific paper: overline, title,
 * author block, abstract, keywords, body, references — deliberately
 * publication-like rather than a social post.
 */
export function PaperBody({ post }: { post: AcademicPostRow }) {
  const { t, locale } = useI18n();
  const references = Array.isArray(post.references_list) ? post.references_list : [];
  const authors = [post.author_name || '', ...(post.authors_list || [])]
    .map((a) => a.trim())
    .filter(Boolean);
  const uniqueAuthors = Array.from(new Set(authors));

  return (
    <article className="space-y-6">
      <header className="space-y-4 border-b border-[var(--color-border)] pb-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-[var(--color-text-accent)]">
          Scientific Paper
        </p>
        <h1 className="font-serif text-2xl md:text-3xl font-semibold leading-tight text-[var(--color-text-primary)]">
          {post.title}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {uniqueAuthors.map((a, i) => (
            <span key={`${a}-${i}`} className="text-[var(--color-text-primary)] font-serif italic">
              {a}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-[var(--color-text-secondary)]">
          {post.subject && <span>{post.subject}</span>}
          {post.faculty && (
            <>
              <span aria-hidden>·</span>
              <span>{post.faculty}</span>
            </>
          )}
          {post.topic && (
            <>
              <span aria-hidden>·</span>
              <span>{post.topic}</span>
            </>
          )}
          {post.level && (
            <>
              <span aria-hidden>·</span>
              <span>{post.level}</span>
            </>
          )}
          <span aria-hidden>·</span>
          <time dateTime={post.created_at}>{t('community.published', { date: formatAcademicDate(post.created_at, locale) })}</time>
        </div>
      </header>

      <section aria-labelledby="paper-abstract" className="bg-[var(--color-background-surface)] rounded-[var(--radius-container,12px)] border border-[var(--color-border)] p-5">
        <h2 id="paper-abstract" className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--color-text-secondary)] mb-2">
          Abstract
        </h2>
        <p className="text-sm leading-relaxed text-[var(--color-text-primary)] whitespace-pre-line">
          {post.abstract}
        </p>
      </section>

      {(post.keywords?.length ?? 0) > 0 && (
        <section aria-labelledby="paper-keywords" className="space-y-2">
          <h2 id="paper-keywords" className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--color-text-secondary)]">
            Keywords
          </h2>
          <p className="text-sm italic text-[var(--color-text-secondary)]">{post.keywords!.join('; ')}</p>
        </section>
      )}

      {(post.media_urls?.length ?? 0) > 0 && (
        <section aria-label="Figures and attachments" className="grid gap-3 sm:grid-cols-2">
          {post.media_urls!.map((img, i) => (
            <CommunityImage key={i} src={img} alt={`Figure ${i + 1}`} />
          ))}
        </section>
      )}

      <section aria-labelledby="paper-body" className="space-y-2">
        <h2 id="paper-body" className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--color-text-secondary)]">
          Paper
        </h2>
        <div className="prose-community text-sm leading-relaxed text-[var(--color-text-primary)] whitespace-pre-line font-serif">
          {post.content}
        </div>
      </section>

      {references.length > 0 && (
        <section aria-labelledby="paper-references" className="border-t border-[var(--color-border)] pt-5 space-y-2">
          <h2 id="paper-references" className="text-[11px] font-bold uppercase tracking-[0.16em] text-[var(--color-text-secondary)]">
            References
          </h2>
          <ol className="space-y-1.5 list-decimal list-inside">
            {references.map((r, i) => (
              <li key={i} className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                {r.url ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-[var(--color-border-emphasized)] underline-offset-2 hover:text-[var(--color-text-accent)]"
                  >
                    {r.title}
                  </a>
                ) : (
                  r.title
                )}
              </li>
            ))}
          </ol>
        </section>
      )}

      {post.attachment_url && (
        <a
          href={post.attachment_url}
          target="_blank"
          rel="noopener noreferrer"
          className="inline-flex items-center gap-2 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] px-3 py-2 text-xs font-semibold text-[var(--color-text-primary)] hover:border-[var(--color-accent)] hover:text-[var(--color-text-accent)]"
        >
          <FileText className="h-3.5 w-3.5" /> Download attachment
        </a>
      )}
    </article>
  );
}

/** Static preview card used by the composer's publish step. */
export function PaperPreview({
  title,
  abstract,
  subject,
  faculty,
  topic,
  level,
  keywords,
  authors,
  references,
  authorName,
}: {
  title: string;
  abstract: string;
  subject: string;
  faculty: string;
  topic: string;
  level: string;
  keywords: string[];
  authors: string[];
  references: Array<{ title: string; url: string }>;
  authorName: string;
}) {
  const fake: AcademicPostRow = {
    id: 'preview',
    author_id: '',
    author_name: authorName,
    author_avatar: null,
    content: '',
    post_type: 'paper',
    title,
    abstract,
    subject,
    faculty,
    topic,
    level,
    keywords,
    authors_list: authors,
    references_list: references.filter((r) => r.title.trim()),
    attachment_url: null,
    is_pinned: false,
    likes_count: 0,
    helpful_count: 0,
    comments_count: 0,
    created_at: new Date().toISOString(),
    liked_by_me: false,
    helpful_by_me: false,
    saved_by_me: false,
  };
  return <PaperBody post={fake} />;
}
