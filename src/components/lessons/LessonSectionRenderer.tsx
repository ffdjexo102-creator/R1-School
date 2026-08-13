'use client';

import React from 'react';
import {
  BookOpen,
  Lightbulb,
  Sigma,
  FlaskConical,
  AlertTriangle,
  GraduationCap,
  ListChecks,
  PenLine,
} from 'lucide-react';
import { LessonMarkdown } from '@/components/lessons/LessonMarkdown';
import { cn } from '@/lib/utils';
import { LessonSection } from '@/lib/lessons/types';

function SectionShell({
  icon,
  title,
  tone,
  children,
}: {
  icon: React.ReactNode;
  title?: string;
  tone?: 'default' | 'blue' | 'amber' | 'purple';
  children: React.ReactNode;
}) {
  return (
    <section
      className={cn(
        'rounded-2xl border p-4 sm:p-5 mb-4',
        tone === 'default' && 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900',
        tone === 'blue' && 'border-blue-200 dark:border-blue-900 bg-blue-50/60 dark:bg-blue-950/40',
        tone === 'amber' && 'border-amber-200 dark:border-amber-900 bg-amber-50/60 dark:bg-amber-950/30',
        tone === 'purple' && 'border-purple-200 dark:border-purple-900 bg-purple-50/60 dark:bg-purple-950/40',
      )}
    >
      {title && (
        <div className="flex items-center gap-2 mb-3">
          <span className="h-7 w-7 rounded-lg bg-primary/10 text-primary dark:text-blue-400 flex items-center justify-center shrink-0">
            {icon}
          </span>
          <h3 className="text-sm font-bold text-slate-900 dark:text-slate-100">{title}</h3>
        </div>
      )}
      {children}
    </section>
  );
}

export function LessonSectionRenderer({ section }: { section: LessonSection }) {
  switch (section.type) {
    case 'explanation':
      return (
        <SectionShell icon={<BookOpen className="h-3.5 w-3.5" />} title={section.title}>
          <LessonMarkdown content={section.content} />
        </SectionShell>
      );
    case 'definition':
      return (
        <SectionShell icon={<GraduationCap className="h-3.5 w-3.5" />} title={section.title || 'Definition'}>
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/80 dark:bg-blue-950/50 px-4 py-3">
            <LessonMarkdown content={section.content} />
          </div>
        </SectionShell>
      );
    case 'formula':
      return (
        <SectionShell icon={<Sigma className="h-3.5 w-3.5" />} title={section.title || 'Formula'}>
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 px-4 py-3 overflow-x-auto">
            <LessonMarkdown content={section.content} />
          </div>
        </SectionShell>
      );
    case 'example':
      return (
        <SectionShell icon={<FlaskConical className="h-3.5 w-3.5" />} title={section.title} tone="blue">
          <LessonMarkdown content={section.content} />
          {section.solution && (
            <div className="mt-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500 mb-1.5 flex items-center gap-1">
                <PenLine className="h-3 w-3" /> Solution
              </p>
              <LessonMarkdown content={section.solution} />
            </div>
          )}
        </SectionShell>
      );
    case 'note':
      return (
        <SectionShell icon={<Lightbulb className="h-3.5 w-3.5" />} title={section.title || 'Note'}>
          <LessonMarkdown content={section.content} />
        </SectionShell>
      );
    case 'warning':
      return (
        <SectionShell icon={<AlertTriangle className="h-3.5 w-3.5" />} title={section.title || 'Common mistake'} tone="amber">
          <LessonMarkdown content={section.content} />
        </SectionShell>
      );
    case 'practice':
      return (
        <SectionShell icon={<ListChecks className="h-3.5 w-3.5" />} title={section.title || 'Practice'} tone="purple">
          <LessonMarkdown content={section.content} />
          {section.solutions && (
            <div className="mt-3 rounded-xl border border-purple-200 dark:border-purple-900 bg-white dark:bg-slate-900 p-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-purple-500 mb-1.5">Solutions</p>
              <LessonMarkdown content={section.solutions} />
            </div>
          )}
        </SectionShell>
      );
    case 'summary':
      return (
        <SectionShell
          icon={<Lightbulb className="h-3.5 w-3.5" />}
          title={section.title || 'Key ideas'}
          tone="blue"
        >
          <LessonMarkdown content={section.content} />
        </SectionShell>
      );
    default:
      return null;
  }
}