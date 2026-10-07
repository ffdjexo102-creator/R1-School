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
      <header className="space-y-4 border-b border-slate-200 dark:border-slate-800 pb-6">
        <p className="text-[11px] font-bold uppercase tracking-[0.2em] text-primary dark:text-blue-400">
          Scientific Paper
        </p>
        <h1 className="font-serif text-2xl md:text-3xl font-semibold leading-tight text-slate-900 dark:text-slate-100">
          {post.title}
        </h1>
        <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-sm">
          {uniqueAuthors.map((a, i) => (
            <span key={`${a}-${i}`} className="text-slate-700 dark:text-slate-300 font-serif italic">
              {a}
            </span>
          ))}
        </div>
        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs text-slate-500 dark:text-slate-400">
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

      <section aria-labelledby="paper-abstract" className="bg-slate-50 dark:bg-slate-950/50 rounded-xl border border-slate-100 dark:border-slate-800 p-5">
        <h2 id="paper-abstract" className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400 mb-2">
          Abstract
        </h2>
        <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 whitespace-pre-line">
          {post.abstract}
        </p>
      </section>

      {(post.keywords?.length ?? 0) > 0 && (
        <section aria-labelledby="paper-keywords" className="space-y-2">
          <h2 id="paper-keywords" className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            Keywords
          </h2>
          <p className="text-sm italic text-slate-600 dark:text-slate-300">{post.keywords!.join('; ')}</p>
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
        <h2 id="paper-body" className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
          Paper
        </h2>
        <div className="prose-community text-sm leading-relaxed text-slate-800 dark:text-slate-200 whitespace-pre-line font-serif">
          {post.content}
        </div>
      </section>

      {references.length > 0 && (
        <section aria-labelledby="paper-references" className="border-t border-slate-200 dark:border-slate-800 pt-5 space-y-2">
          <h2 id="paper-references" className="text-[11px] font-bold uppercase tracking-[0.16em] text-slate-500 dark:text-slate-400">
            References
          </h2>
          <ol className="space-y-1.5 list-decimal list-inside">
            {references.map((r, i) => (
              <li key={i} className="text-xs leading-relaxed text-slate-600 dark:text-slate-400">
                {r.url ? (
                  <a
                    href={r.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    className="underline decoration-slate-300 underline-offset-2 hover:text-primary"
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
          className="inline-flex items-center gap-2 rounded-lg border border-slate-200 dark:border-slate-700 px-3 py-2 text-xs font-semibold text-slate-600 dark:text-slate-300 hover:border-primary hover:text-primary"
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
