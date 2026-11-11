// R1 Presentation Studio: the "this link does not work" state ��������������
// Shown when a public share link is invalid, expired, revoked or was
// regenerated. It is a real, readable page - never a login wall: the visitor
// is not an R1 user and never will be, and asking them to sign in would be a
// lie about what the link does.

import React from 'react';
import Link from 'next/link';
import { Link2Off } from 'lucide-react';

export function ShareLinkError({
  title = 'This link is no longer available',
  message = 'The presentation link is invalid, has been revoked, or was replaced by a new one. Ask the person who shared it for a fresh link.',
}: {
  title?: string;
  message?: string;
}) {
  return (
    <main className="flex min-h-dvh w-full items-center justify-center bg-slate-950 px-4 py-16 text-slate-100">
      <div className="w-full max-w-md text-center">
        <span className="mx-auto flex h-12 w-12 items-center justify-center rounded-full bg-white/5 text-slate-400">
          <Link2Off size={22} aria-hidden="true" />
        </span>
        <h1 className="mt-5 text-lg font-semibold tracking-tight" data-testid="share-link-error">
          {title}
        </h1>
        <p className="mt-2 text-sm leading-relaxed text-slate-400">{message}</p>
        <Link
          href="/"
          className="mt-6 inline-block rounded-lg bg-white px-4 py-2 text-sm font-semibold text-slate-900 transition-colors hover:bg-slate-200"
        >
          Go to R1 University
        </Link>
      </div>
    </main>
  );
}
