'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useSearchParams } from 'next/navigation';
import { Mail, ArrowLeft, Loader2, CheckCircle2, AlertCircle } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import {
  alertError,
  alertSuccess,
  btnInkPrimary as btnPrimary,
  inputInk as inputGlass,
} from '@/components/landing/ink';

export default function VerifyEmailPage() {
  const searchParams = useSearchParams();
  const { resendConfirmationEmail } = useAuth();
  const [email, setEmail] = useState(searchParams.get('email') || '');
  const [status, setStatus] = useState<'idle' | 'sending' | 'sent' | 'error'>('idle');
  const [message, setMessage] = useState('');
  const [cooldown, setCooldown] = useState(0);

  const errorParam = searchParams.get('error');
  const verifiedParam = searchParams.get('verified');

  useEffect(() => {
    if (cooldown <= 0) return;
    const t = setTimeout(() => setCooldown((c) => c - 1), 1000);
    return () => clearTimeout(t);
  }, [cooldown]);

  const handleResend = async (e: React.FormEvent) => {
    e.preventDefault();
    if (cooldown > 0) return;
    setStatus('sending');
    setMessage('');
    const res = await resendConfirmationEmail(email);
    if (res.success) {
      setStatus('sent');
      setMessage('A new confirmation email has been sent. Check your inbox.');
      setCooldown(60);
    } else {
      setStatus('error');
      setMessage(res.error || 'Could not resend the confirmation email.');
    }
  };

  return (
    <AuthShell
      title="Verify your email"
      subtitle="Confirm your email address to activate your account."
      brandTitle={
        <>
          One last step to <em className="not-italic text-[var(--color-text-accent)]">get started.</em>
        </>
      }
      brandSub="We sent a confirmation link to your email. Click it to verify your account, then sign in."
      brandFooter={
        <p className="text-sm text-[var(--color-text-secondary)]">
          Secure your account with a verified email address.
        </p>
      }
    >
      {verifiedParam && (
        <div className={alertSuccess}>
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>Your email has been verified. You can now sign in.</span>
        </div>
      )}
      {errorParam && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>
            {errorParam === 'invalid_or_expired_link'
              ? 'That confirmation link is invalid or has expired. Request a new one below.'
              : 'Something went wrong. Request a new confirmation link below.'}
          </span>
        </div>
      )}
      {status === 'sent' && (
        <div className={alertSuccess}>
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}
      {status === 'error' && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{message}</span>
        </div>
      )}

      <form className="space-y-4" onSubmit={handleResend}>
        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[var(--color-text-primary)]">Email Address</label>
          <div className="relative">
            <Mail className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
            <Input
              type="email"
              required
              placeholder="you@example.com"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              className={`${inputGlass} ps-10`}
            />
          </div>
        </div>
        <button
          type="submit"
          disabled={status === 'sending' || cooldown > 0}
          className={`${btnPrimary} h-11 w-full`}
        >
          {status === 'sending' ? (
            <Loader2 className="h-4 w-4 animate-spin" />
          ) : cooldown > 0 ? (
            `Resend in ${cooldown}s`
          ) : (
            'Resend confirmation email'
          )}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--color-text-secondary)]">
        Already verified?{' '}
        <Link href="/auth/login" className="font-semibold text-[var(--color-text-accent)] hover:underline">
          Sign in
        </Link>
      </p>
      <p className="text-center text-sm text-[var(--color-text-secondary)]">
        <Link href="/auth/signup" className="font-semibold text-[var(--color-text-accent)] hover:underline">
          Create a new account
        </Link>
      </p>
    </AuthShell>
  );
}
