'use client';

import { Suspense, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { AlertCircle, X } from 'lucide-react';
import { alertError } from '@/components/landing/ink';

/**
 * Friendly copy for auth failures GoTrue redirects to the Site URL as
 * `?error=&error_code=&error_description=` (supabase/auth PR #1722 sends
 * OAuth-callback errors to the Site URL instead of the redirect URL).
 *
 * The PKCE auth code is single-use: a duplicate delivery of the same
 * callback (back/forward, tab replay, retry after a slow first exchange)
 * surfaces as `flow_state_already_used` / `flow_state_not_found`.
 */
function copyFor(errorCode: string | null): string {
  switch (errorCode) {
    case 'flow_state_already_used':
    case 'flow_state_not_found':
      return 'That sign-in attempt was already completed or has expired. Please sign in again.';
    case 'access_denied':
      return 'Sign-in was cancelled. You can try again whenever you like.';
    default:
      return 'We could not complete sign-in. Please try again.';
  }
}

function AuthErrorNoticeContent() {
  const searchParams = useSearchParams();
  const [dismissed, setDismissed] = useState(false);

  const error = searchParams.get('error');
  const errorCode = searchParams.get('error_code');
  if (!error || dismissed) return null;

  return (
    <div className="fixed inset-x-0 top-20 z-[60] flex justify-center px-4" role="alert">
      <div className={`${alertError} max-w-xl shadow-lg`}>
        <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
        <span className="flex-1">{copyFor(errorCode)}</span>
        <Link href="/auth/login" className="shrink-0 font-semibold text-ember hover:underline">
          Sign in again
        </Link>
        <button
          type="button"
          onClick={() => setDismissed(true)}
          aria-label="Dismiss"
          className="shrink-0 text-bone-3 hover:text-bone"
        >
          <X className="h-4 w-4" />
        </button>
      </div>
    </div>
  );
}

/**
 * Suspense wrapper so the server component landing page can render it
 * (useSearchParams forces a client boundary during prerender).
 */
export default function AuthErrorNotice() {
  return (
    <Suspense fallback={null}>
      <AuthErrorNoticeContent />
    </Suspense>
  );
}
