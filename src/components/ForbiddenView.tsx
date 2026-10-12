import React from 'react';
import Link from 'next/link';

export default function ForbiddenView() {
  return (
    <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
      <p className="r1-kicker text-slate-400">R1 University</p>
      <p className="r1-display mx-auto mt-3 max-w-md text-2xl text-slate-900 dark:text-white">Access denied.</p>
      <p className="mx-auto mt-2 max-w-md text-xs leading-relaxed text-slate-500">
        You do not have the required role to view this page. If you believe this is a
        mistake, contact an administrator.
      </p>
      <div className="mt-6 flex justify-center gap-2">
        <Link
          href="/dashboard"
          className="inline-flex h-10 items-center justify-center rounded-[6px] border border-slate-200 bg-transparent px-4 text-[13px] font-semibold text-slate-800 transition-colors hover:bg-slate-100 dark:border-slate-700 dark:text-slate-100 dark:hover:bg-slate-800"
        >
          Back to overview
        </Link>
      </div>
    </div>
  );
}
