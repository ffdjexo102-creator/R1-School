'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { Mail, ArrowLeft, CheckCircle2, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import { alertError, btnInkPrimary, inputInk } from '@/components/landing/ink';

export default function ResetPasswordPage() {
  const [email, setEmail] = useState('');
  const [submitted, setSubmitted] = useState(false);
  const [error, setError] = useState('');
  const [loading, setLoading] = useState(false);
  const { resetPassword } = useAuth();

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await resetPassword(email);
    setLoading(false);
    if (res.success) {
      setSubmitted(true);
    } else {
      setError(res.error || 'Failed to send reset link.');
    }
  };

  return (
    <AuthShell
      title="Reset password"
      subtitle="Enter your registered email to receive a password reset link."
      brandTitle={
        <>
          Locked out? <em className="not-italic text-[var(--color-text-accent)]">Not for long.</em>
        </>
      }
      brandSub="R1 sends a one-time link to your registered address — open it, set a new password, and you are back where you left off."
      brandFooter={
        <span className="text-[13px] text-[var(--color-text-secondary)]">
          The link expires shortly after it is sent, for your safety.
        </span>
      }
    >
      <Link
        href="/auth/login"
        className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--color-text-secondary)] transition-colors hover:text-[var(--color-text-primary)]"
      >
        <ArrowLeft className="h-4 w-4" /> Back to Sign In
      </Link>

      {error && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}

      {submitted ? (
        <div className="flex flex-col items-start gap-3 rounded-[var(--radius-container,12px)] border border-[var(--color-border-success)] bg-[var(--color-success-muted)] px-4 py-5">
          <CheckCircle2 className="h-5 w-5 shrink-0 text-[var(--color-icon-success)]" />
          <div className="space-y-1">
            <h3 className="text-sm font-bold text-[var(--color-text-primary)]">Check your email</h3>
            <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
              We&apos;ve sent password reset instructions to{' '}
              <span className="font-semibold text-[var(--color-text-primary)]">{email}</span>.
            </p>
          </div>
          <Link href="/auth/login" className={btnInkPrimary}>
            Return to Login
          </Link>
        </div>
      ) : (
        <form className="space-y-4" onSubmit={handleSubmit}>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Email Address</label>
            <div className="relative">
              <Mail className="absolute start-3.5 top-1/2 -translate-y-1/2 h-4 w-4 text-[var(--color-icon-secondary)]" />
              <Input
                type="email"
                required
                placeholder="student@r1school.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                className={`${inputInk} ps-10`}
              />
            </div>
          </div>

          <button type="submit" disabled={loading} className={`${btnInkPrimary} h-11 w-full`}>
            {loading ? (
              <div className="h-4 w-4 border-2 border-current border-t-transparent rounded-full animate-spin" />
            ) : (
              'Send Reset Instructions'
            )}
          </button>
        </form>
      )}
    </AuthShell>
  );
}
