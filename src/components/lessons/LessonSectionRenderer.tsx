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
import { detectContentDir } from '@/lib/i18n/direction';

function SectionShell({
  icon,
  title,
  tone,
  children,
  dir,
}: {
  icon: React.ReactNode;
  title?: string;
  tone?: 'default' | 'blue' | 'amber' | 'purple';
  children: React.ReactNode;
  dir?: 'rtl' | 'ltr';
}) {
  return (
    <section
      dir={dir}
      className={cn(
        'rounded-lg border p-4 sm:p-5 mb-5 overflow-hidden',
        tone === 'default' && 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900',
        tone === 'blue' && 'border-slate-200 dark:border-slate-800 bg-slate-50/70 dark:bg-slate-900 border-s-2 border-s-primary',
        tone === 'amber' && 'border-amber-200/60 dark:border-amber-900/60 bg-amber-50/40 dark:bg-amber-950/20 border-s-2 border-s-amber-500',
        tone === 'purple' && 'border-slate-200 dark:border-slate-800 bg-white dark:bg-slate-900 border-s-2 border-s-slate-400',
      )}
    >
      {title && (
        <div className="flex items-center gap-2 mb-3">
          <span className="h-7 w-7 rounded-md bg-slate-900 text-white dark:bg-slate-800 dark:text-slate-100 flex items-center justify-center shrink-0">
            {icon}
          </span>
          <h3 dir={dir} className="text-sm font-bold tracking-tight text-slate-900 dark:text-slate-100 break-words">
            {title}
          </h3>
        </div>
      )}
      <div className="overflow-x-auto -mx-1 px-1">{children}</div>
    </section>
  );
}

export function LessonSectionRenderer({
  section,
  language,
}: {
  section: LessonSection;
  language?: string | null;
}) {
  const dirFor = (text: string) => detectContentDir(text, language);
  switch (section.type) {
    case 'explanation': {
      const dir = dirFor(`${section.title} ${section.content}`);
      return (
        <SectionShell icon={<BookOpen className="h-3.5 w-3.5" />} title={section.title} dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
        </SectionShell>
      );
    }
    case 'definition': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      return (
        <SectionShell icon={<GraduationCap className="h-3.5 w-3.5" />} title={section.title || 'Definition'} dir={dir}>
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-blue-50/80 dark:bg-blue-950/50 px-4 py-3">
            <LessonMarkdown content={section.content} language={language} />
          </div>
        </SectionShell>
      );
    }
    case 'formula': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      return (
        <SectionShell icon={<Sigma className="h-3.5 w-3.5" />} title={section.title || 'Formula'} dir={dir}>
          <div className="rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 px-4 py-3 overflow-x-auto">
            <LessonMarkdown content={section.content} language={language} />
          </div>
        </SectionShell>
      );
    }
    case 'example': {
      const dir = dirFor(`${section.title} ${section.content}`);
      const solDir = section.solution ? dirFor(section.solution) : dir;
      return (
        <SectionShell icon={<FlaskConical className="h-3.5 w-3.5" />} title={section.title} tone="blue" dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
          {section.solution && (
            <div dir={solDir} className="mt-3 rounded-xl border border-blue-200 dark:border-blue-900 bg-white dark:bg-slate-900 p-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-blue-500 mb-1.5 flex items-center gap-1">
                <PenLine className="h-3 w-3" /> Solution
              </p>
              <LessonMarkdown content={section.solution} language={language} />
            </div>
          )}
        </SectionShell>
      );
    }
    case 'note': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      return (
        <SectionShell icon={<Lightbulb className="h-3.5 w-3.5" />} title={section.title || 'Note'} dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
        </SectionShell>
      );
    }
    case 'warning': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      return (
        <SectionShell icon={<AlertTriangle className="h-3.5 w-3.5" />} title={section.title || 'Common mistake'} tone="amber" dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
        </SectionShell>
      );
    }
    case 'practice': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      const solDir = section.solutions ? dirFor(section.solutions) : dir;
      return (
        <SectionShell icon={<ListChecks className="h-3.5 w-3.5" />} title={section.title || 'Practice'} tone="purple" dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
          {section.solutions && (
            <div dir={solDir} className="mt-3 rounded-xl border border-purple-200 dark:border-purple-900 bg-white dark:bg-slate-900 p-3">
              <p className="text-[10px] font-bold uppercase tracking-widest text-purple-500 mb-1.5">Solutions</p>
              <LessonMarkdown content={section.solutions} language={language} />
            </div>
          )}
        </SectionShell>
      );
    }
    case 'summary': {
      const dir = dirFor(`${section.title || ''} ${section.content}`);
      return (
        <SectionShell icon={<Lightbulb className="h-3.5 w-3.5" />} title={section.title || 'Key ideas'} tone="blue" dir={dir}>
          <LessonMarkdown content={section.content} language={language} />
        </SectionShell>
      );
    }
    default:
      return null;
  }
}