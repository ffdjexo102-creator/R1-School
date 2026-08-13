'use client';

import React from 'react';
import ReactMarkdown from 'react-markdown';
import remarkGfm from 'remark-gfm';
import remarkMath from 'remark-math';
import rehypeKatex from 'rehype-katex';
import 'katex/dist/katex.min.css';

interface LessonMarkdownProps {
  content: string;
  className?: string;
}

/** Math-aware markdown renderer for lesson content (primary/blue theming). */
export function LessonMarkdown({ content, className = '' }: LessonMarkdownProps) {
  return (
    <div className={`lesson-markdown ${className}`}>
      <ReactMarkdown
        remarkPlugins={[remarkGfm, remarkMath]}
        rehypePlugins={[rehypeKatex]}
        components={{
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
          p: ({ children }) => (
            <p className="text-sm leading-relaxed text-slate-700 dark:text-slate-300 mb-2">{children}</p>
          ),
          strong: ({ children }) => (
            <strong className="font-bold text-slate-900 dark:text-slate-100">{children}</strong>
          ),
          em: ({ children }) => (
            <em className="italic text-slate-600 dark:text-slate-400">{children}</em>
          ),
          ul: ({ children }) => (
            <ul className="list-disc list-outside space-y-1 mb-2 text-sm text-slate-700 dark:text-slate-300 pl-5">{children}</ul>
          ),
          ol: ({ children }) => (
            <ol className="list-decimal list-outside space-y-1 mb-2 text-sm text-slate-700 dark:text-slate-300 pl-5">{children}</ol>
          ),
          li: ({ children }) => (
            <li className="text-sm leading-relaxed">{children}</li>
          ),
          code: ({ className, children, ...props }) => {
            const isInline = !className;
            if (isInline) {
              return (
                <code className="bg-blue-50 dark:bg-blue-950/60 text-blue-700 dark:text-blue-300 px-1.5 py-0.5 rounded-md text-xs font-mono border border-blue-100 dark:border-blue-900/60" {...props}>
                  {children}
                </code>
              );
            }
            return (
              <code className="block bg-slate-900 dark:bg-slate-950 text-slate-100 p-4 rounded-xl text-xs font-mono overflow-x-auto my-2 leading-relaxed border border-slate-800" {...props}>
                {children}
              </code>
            );
          },
          pre: ({ children }) => (
            <pre className="my-2">{children}</pre>
          ),
          table: ({ children }) => (
            <div className="overflow-x-auto my-3 rounded-xl border border-slate-200 dark:border-slate-800">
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
            <th className="text-left px-3 py-2 font-bold text-blue-700 dark:text-blue-300 text-xs">{children}</th>
          ),
          td: ({ children }) => (
            <td className="px-3 py-2 text-slate-700 dark:text-slate-300 text-xs leading-relaxed">{children}</td>
          ),
          blockquote: ({ children }) => (
            <blockquote className="border-l-3 border-blue-400 dark:border-blue-500 pl-3 my-2 text-sm text-slate-600 dark:text-slate-400 italic bg-blue-50/50 dark:bg-blue-950/30 py-2 pr-3 rounded-r-lg">
              {children}
            </blockquote>
          ),
          hr: () => (
            <hr className="my-3 border-slate-200 dark:border-slate-800" />
          ),
          a: ({ href, children }) => (
            <a href={href} target="_blank" rel="noopener noreferrer" className="text-blue-600 dark:text-blue-400 hover:text-blue-800 dark:hover:text-blue-300 underline decoration-blue-300 dark:decoration-blue-700 hover:decoration-blue-500 transition-colors font-medium">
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