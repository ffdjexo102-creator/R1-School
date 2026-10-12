'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowLeft, CheckCircle2, AlertCircle, Lock } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import { alertError, btnInkPrimary, inputInk } from '@/components/landing/ink';

export default function UpdatePasswordPage() {
  const router = useRouter();
  const { updatePassword, isLoading } = useAuth();
  const [password, setPassword] = useState('');
  const [confirm, setConfirm] = useState('');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState(false);
  const [submitting, setSubmitting] = useState(false);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      return;
    }
    if (password !== confirm) {
      setError('Passwords do not match.');
      return;
    }

    setSubmitting(true);
    const res = await updatePassword(password);
    setSubmitting(false);

    if (res.success) {
      setSuccess(true);
      // Session is already established by the recovery token exchange; send
      // the user to sign in with the new password.
      setTimeout(() => router.push('/auth/login?reset=true'), 1500);
    } else {
      setError(res.error || 'Failed to update password. Please try again.');
    }
  };

  if (isLoading) {
    return (
      <div className="ink-scope flex min-h-screen items-center justify-center bg-ink-000 p-8">
        <div className="h-6 w-6 border-2 border-bone-4 border-t-transparent rounded-full animate-spin" />
      </div>
    );
  }

  return (
    <AuthShell
      title="Set a new password"
      subtitle="Choose a strong password for your account."
      brandTitle={
        <>
          New password, <em className="not-italic text-ember">same progress.</em>
        </>
      }
      brandSub="Your lessons, XP and streaks stay exactly as they were — only the key to your account changes."
      brandFooter={
        <span className="text-[13px] text-bone-3">
          Use at least 6 characters. A short passphrase beats a short guess.
        </span>
      }
    >
      <Link
        href="/auth/login"
        className="ink-underline inline-flex items-center gap-2 text-xs font-semibold text-bone-3 transition-colors hover:text-bone"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Sign In
      </Link>

      {error && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}

      {success ? (
        <div className="flex flex-col items-start gap-3 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-emerald-400" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-bone">Password updated</h3>
            <p className="text-xs leading-relaxed text-bone-2">
              Redirecting you to sign in with your new password…
            </p>
          </div>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-2">
            <label className="text-xs font-semibold text-bone-2">New Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-bone-3" />
              <Input
                type="password"
                required
                autoComplete="new-password"
                placeholder="At least 6 characters"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${inputInk} pl-10`}
              />
            </div>
          </div>

          <div className="space-y-2">
            <label className="text-xs font-semibold text-bone-2">Confirm Password</label>
            <div className="relative">
              <Lock className="absolute left-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-bone-3" />
              <Input
                type="password"
                required
                autoComplete="new-password"
                placeholder="Re-enter your new password"
                value={confirm}
                onChange={(e) => setConfirm(e.target.value)}
                className={`${inputInk} pl-10`}
              />
            </div>
          </div>

          <button type="submit" disabled={submitting} className={`${btnInkPrimary} h-12 w-full`}>
            {submitting ? (
              <div className="h-4 w-4 border-2 border-ink-0 border-t-transparent rounded-full animate-spin" />
            ) : (
              'Update Password'
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
