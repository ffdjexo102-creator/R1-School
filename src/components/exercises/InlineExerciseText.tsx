'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { detectContentDir } from '@/lib/i18n/direction';

/**
 * Inline-safe text renderer for exercise items (ordering/matching).
 * - RTL auto-detected per-item (Arabic)
 * - Math ($...$) via KaTeX, LTR-isolated
 * - URLs/code LTR-isolated
 * - No block paragraph margins — suitable for list items / cards
 */
export function InlineExerciseText({
  text,
  language,
}: {
  text: string;
  language?: string | null;
}) {
  const dir = detectContentDir(text, language);
  return (
    <span dir={dir} style={{ unicodeBidi: 'isolate' }} className="break-words">
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          p: ({ children }) => <span>{children}</span>,
          strong: ({ children }) => <strong className="font-semibold text-slate-900 dark:text-slate-100">{children}</strong>,
          em: ({ children }) => <em className="italic">{children}</em>,
          code: ({ children }) => (
            <code dir="ltr" style={{ unicodeBidi: 'isolate' }} className="bg-slate-100 dark:bg-slate-800 px-1 py-0.5 rounded text-xs font-mono border border-slate-200 dark:border-slate-700 break-all">
              {children}
            </code>
          ),
          a: ({ href, children }) => (
            <a href={href} dir="ltr" style={{ unicodeBidi: 'isolate' }} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 underline break-all">
              {children}
            </a>
          ),
        }}
      >
        {text}
      </ReactMarkdown>
    </span>
  );
}
