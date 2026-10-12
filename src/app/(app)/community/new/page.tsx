'use client';

import React from 'react';
import Link from 'next/link';
import { ArrowLeft } from 'lucide-react';
import Composer from '@/components/community/Composer';
import { useAuth } from '@/context/AuthContext';
import type { PostType } from '@/lib/community/types';

/**
 * Publishing surface: discussions, questions, projects, tutorials,
 * study notes, faculty announcements and the scientific-paper wizard.
 */
export default function NewContributionPage() {
  const { user } = useAuth();
  const params = new URLSearchParams(typeof window !== 'undefined' ? window.location.search : '');
  const requested = params.get('type') as PostType | null;

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <nav aria-label="Breadcrumb" className="text-xs text-slate-400">
        <Link href="/community" className="inline-flex items-center gap-1 font-semibold hover:text-slate-900 dark:hover:text-slate-100">
          <ArrowLeft className="h-3 w-3" /> Community
        </Link>
      </nav>
      <header>
        <p className="r1-kicker text-slate-400 dark:text-slate-500">R1 University · Academic community</p>
        <h1 className="r1-display mt-2 text-[30px] font-normal leading-[1.15] text-slate-900 dark:text-white">New contribution</h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-slate-500 dark:text-slate-400">
          Share academic work with the university. Scientific papers go through metadata review before publishing.
        </p>
        <div className="mt-4 space-y-[3px]" aria-hidden="true">
          <div className="r1-rule" />
          <div className="r1-rule-sub" />
        </div>
      </header>

      {user ? (
        <Composer
          viewerId={user.id}
          viewerName={user.displayName || 'Student'}
          viewerRoles={user.roles || []}
          defaultType={requested || undefined}
        />
      ) : (
        <p className="py-16 text-center text-sm text-slate-500 dark:text-slate-400">
          <Link href="/auth/login" className="font-semibold underline underline-offset-2">
            Sign in
          </Link>{' '}
          to publish to the community.
        </p>
      )}
    </div>
  );
}
