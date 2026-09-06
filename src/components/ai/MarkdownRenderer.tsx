'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';
import { detectContentDir } from '@/lib/i18n/direction';

interface MarkdownRendererProps {
  content: string;
  className?: string;
  language?: string | null;
}

export function MarkdownRenderer({ content, className = '', language }: MarkdownRendererProps) {
  const dir = detectContentDir(content, language);
  return (
    <div dir={dir} lang={language || undefined} className={`markdown-body break-words ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
          // Headings
          h1: ({ children }) => (
            <h1 className="text-lg font-bold text-slate-900 dark:text-slate-100 mt-4 mb-2 pb-1 border-b border-slate-200 dark:border-slate-800">{children}</h1>
          ),
          h2: ({ children }) => (
            <h2 className="text-base font-bold text-slate-900 dark:text-slate-100 mt-4 mb-2 pb-1 border-b border-slate-100 dark:border-slate-800">{children}</h2>
          ),
          h3: ({ children }) => (
            <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100 mt-3 mb-1.5">{children}</h3>
          ),
          h4: ({ children }) => (
            <h4 className="text-sm font-semibold text-slate-800 dark:text-slate-200 mt-2 mb-1">{children}</h4>
          ),

          // Paragraph
          p: ({ children }) => (
            <p className="text-[15px] leading-7 text-slate-700 dark:text-slate-300 mb-2 break-words">{children}</p>
          ),

          // Bold & Italic
          strong: ({ children }) => (
            <strong className="font-bold text-slate-900 dark:text-slate-100">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-slate-600 dark:text-slate-400">{children}</em>
          ),

          // Lists
          ul: ({ children }) => (
            <ul className="list-disc list-inside space-y-1 mb-2 text-sm text-slate-700 dark:text-slate-300 ps-1">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal list-inside space-y-1 mb-2 text-sm text-slate-700 dark:text-slate-300 ps-1">{children}</ol>
          ),
          li: ({ children }) => (
            <li className="text-[15px] leading-7 break-words">{children}</li>
          ),

          // Code blocks — always LTR-isolated even inside RTL
          code: ({ className, children, ...props }) => {
            const isInline = !className;
            if (isInline) {
              return (
                <code dir="ltr" style={{ unicodeBidi: 'isolate' }} className="break-all bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded-md text-xs font-mono border border-blue-100 dark:border-blue-900/60" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code dir="ltr" style={{ unicodeBidi: 'isolate' }} className="block bg-slate-900 dark:bg-slate-950 text-slate-100 p-4 rounded-xl text-xs font-mono overflow-x-auto my-2 leading-relaxed border border-slate-800 text-left" {...props}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre dir="ltr" style={{ unicodeBidi: 'isolate' }} className="my-2 overflow-x-auto text-left">
              {children}
            </pre>
          ),

          // Tables — LTR-isolated (numbers/formulas stay LTR even in RTL doc)
          table: ({ children }) => (
            <div dir="ltr" style={{ unicodeBidi: 'isolate' }} className="overflow-x-auto my-3 rounded-xl border border-slate-200 dark:border-slate-800">
              <table className="w-full text-xs border-collapse">{children}</table>
            </div>
          ),
          thead: ({ children }) => (
            <thead className="bg-blue-50 dark:bg-blue-950/60 border-b border-blue-200 dark:border-blue-900/60">{children}</thead>
          ),
          tbody: ({ children }) => (
            <tbody className="divide-y divide-slate-100 dark:divide-slate-800">{children}</tbody>
          ),
          tr: ({ children }) => (
            <tr className="hover:bg-slate-50 dark:hover:bg-slate-800/60 transition-colors">{children}</tr>
          ),
          th: ({ children }) => (
            <th className="text-left px-3 py-2 font-bold text-blue-800 dark:text-blue-300 text-xs">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-slate-700 dark:text-slate-300 text-xs leading-relaxed">{children}</td>
          ),

          // Blockquote — logical border
          blockquote: ({ children }) => (
            <blockquote className="border-s-[3px] border-blue-400 dark:border-blue-500 ps-3 my-2 text-sm text-slate-600 dark:text-slate-400 italic bg-blue-50/50 dark:bg-blue-950/30 py-2 pe-3 rounded-e-lg">
              {children}
            </blockquote>
          ),

          // Horizontal Rule
          hr: () => (
            <hr className="my-3 border-slate-200 dark:border-slate-800" />
          ),

          // Links / URLs — always LTR-isolated
          a: ({ href, children }) => (
            <a
              href={href}
              target="_blank"
              rel="noopener noreferrer"
              dir="ltr"
              style={{ unicodeBidi: 'isolate' }}
              className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline decoration-blue-300 dark:decoration-blue-700 hover:decoration-blue-500 transition-colors font-medium break-all"
            >
              {children}
            </a>
          ),
        }}
      >
        {content}
      </ReactMarkdown>
    </div>
  );
}
