'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, ArrowRight, Phone, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import { getProviderSettings, type ProviderSettings } from '@/lib/auth/provider-settings';
import {
  alertError,
  alertSuccess,
  btnInkPrimary as btnPrimary,
  btnSocial,
  inputInk as inputGlass,
} from '@/components/landing/ink';

type AuthTab = 'email' | 'phone';

// Auth failures arrive as ?error=… (redirects from /auth/callback, and any
// GoTrue error the Site URL forwards). These params used to be read nowhere —
// the form rendered as if nothing had failed.
function loginErrorCopy(code: string): string {
  switch (code) {
    case 'access_denied':
      return 'Sign-in was cancelled. You can try again whenever you like.';
    case 'session_used':
      return 'That sign-in attempt was already used or has expired. Please sign in again.';
    case 'auth_callback_error':
      return 'We could not complete sign-in. Please try again.';
    default:
      return 'Sign-in failed. Please try again.';
  }
}

export default function LoginPage() {
  return (
    <Suspense fallback={null}>
      <LoginPageContent />
    </Suspense>
  );
}

function LoginPageContent() {
  const [tab, setTab] = useState<AuthTab>('email');
  const [showPassword, setShowPassword] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [phone, setPhone] = useState('');
  const [otpCode, setOtpCode] = useState('');
  const [otpSent, setOtpSent] = useState(false);
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);

  const { signInWithEmail, signInWithGoogle, signInWithPhone, verifyPhoneOtp } = useAuth();
  const router = useRouter();
  const searchParams = useSearchParams();

  const resetDone = searchParams.get('reset') === 'true';
  const authErrorParam = searchParams.get('error');

  // Best-effort dashboard provider discovery: hide sign-in methods the
  // Supabase project has disabled (e.g. Phone). While unknown,
  // everything is shown, so the probe can never hide a working method.
  const [providers, setProviders] = useState<ProviderSettings | null>(null);
  useEffect(() => {
    let active = true;
    getProviderSettings().then((s) => {
      if (!active) return;
      setProviders(s);
      if (s && !s.phone) setTab((t) => (t === 'phone' ? 'email' : t));
    });
    return () => {
      active = false;
    };
  }, []);

  const showGoogle = providers === null || providers.google;
  const showPhone = providers === null || providers.phone;

  // Destination after sign-in. The middleware appends ?next= for protected
  // routes — honor it, but ONLY for safe relative paths (never '//' or
  // absolute URLs, which would be an open redirect).
  const nextPath = (() => {
    const n = searchParams.get('next');
    return n && n.startsWith('/') && !n.startsWith('//') ? n : '/community';
  })();

  const handleEmailLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    const res = await signInWithEmail(email, password);
    if (res.success) {
      setSuccess('Signed in! Redirecting…');
      router.push(nextPath);
    } else {
      setError(res.error || 'Invalid email or password.');
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    const res = await signInWithGoogle(nextPath);
    if (!res.success) {
      setError(res.error || 'Google sign-in failed.');
      setLoading(false);
    }
  };

  const handleSendOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await signInWithPhone(phone);
    if (res.success) {
      setOtpSent(true);
      setSuccess('Verification code sent to your phone.');
    } else {
      setError(res.error || 'Failed to send verification code.');
    }
    setLoading(false);
  };

  const handleVerifyOtp = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setLoading(true);

    const res = await verifyPhoneOtp(phone, otpCode);
    if (res.success) {
      setSuccess('Phone verified! Redirecting…');
      router.push(nextPath);
    } else {
      setError(res.error || 'Invalid verification code.');
      setLoading(false);
    }
  };

  return (
    <AuthShell
      title="Welcome back"
      subtitle="Sign in to continue your learning journey."
      brandTitle={
        <>
          Learn without <em className="not-italic text-[var(--color-text-accent)]">limits.</em>
        </>
      }
      brandSub="Access world-class courses, AI-powered tutoring, and a vibrant learning community — all in one platform."
      brandFooter={
        <div className="flex items-center gap-4">
          <div className="flex -space-x-2.5">
            {['YS', 'KM', 'FZ', 'OH'].map((initials, i) => (
              <div
                key={i}
                className="flex h-9 w-9 items-center justify-center rounded-[var(--radius-full)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-muted)] text-[11px] font-bold text-[var(--color-text-primary)]"
              >
                {initials}
              </div>
            ))}
          </div>
          <p className="text-sm text-[var(--color-text-secondary)]">
            Join <span className="font-semibold text-[var(--color-text-primary)]">12,400+</span> students already learning
          </p>
        </div>
      }
    >
      {/* Alerts */}
      {resetDone && !error && !success && (
        <div className={alertSuccess}>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>Password has been reset. Sign in with your new password.</span>
        </div>
      )}
      {authErrorParam && !error && !success && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{loginErrorCopy(authErrorParam)}</span>
        </div>
      )}
      {error && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0 text-red-400" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className={alertSuccess}>
          <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400" />
          <span>{success}</span>
        </div>
      )}

      {/* OAuth */}
      {showGoogle && (
        <div className="grid gap-3">
          <button type="button" onClick={handleGoogle} disabled={loading} className={btnSocial}>
            <svg className="h-4 w-4" viewBox="0 0 24 24">
              <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
              <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
              <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
              <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
            </svg>
            Google
          </button>
        </div>
      )}

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-[var(--color-border)]" />
        <span className="text-xs text-[var(--color-text-secondary)]">or continue with email</span>
        <div className="h-px flex-1 bg-[var(--color-border)]" />
      </div>

      {/* Method tab switcher */}
      {showPhone && (
        <div className="grid grid-cols-2 gap-1.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-muted)] p-1">
          <button
            type="button"
            onClick={() => { setTab('email'); setError(''); setOtpSent(false); }}
            className={`flex items-center justify-center gap-1.5 rounded-[max(0px,calc(var(--radius-element,8px)-4px))] py-2 text-xs font-semibold transition-all ${tab === 'email' ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-[var(--shadow-low)]' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'}`}
          >
            <Mail className="h-3.5 w-3.5" /> Email & Password
          </button>
          <button
            type="button"
            onClick={() => { setTab('phone'); setError(''); }}
            className={`flex items-center justify-center gap-1.5 rounded-[max(0px,calc(var(--radius-element,8px)-4px))] py-2 text-xs font-semibold transition-all ${tab === 'phone' ? 'bg-[var(--color-background-surface)] text-[var(--color-text-primary)] shadow-[var(--shadow-low)]' : 'text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]'}`}
          >
            <Phone className="h-3.5 w-3.5" /> Phone Number
          </button>
        </div>
      )}

      {/* Email form */}
      {tab === 'email' && (
        <form className="space-y-4" onSubmit={handleEmailLogin}>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Email Address</label>
            <div className="relative">
              <Mail className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
              <Input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputGlass} ps-10`} />
            </div>
          </div>
          <div className="space-y-1.5">
            <div className="flex items-center justify-between">
              <label className="text-xs font-semibold text-[var(--color-text-primary)]">Password</label>
              <Link href="/auth/reset" className="text-xs font-medium text-[var(--color-text-accent)] hover:underline">
                Forgot password?
              </Link>
            </div>
            <div className="relative">
              <Lock className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
              <Input type={showPassword ? 'text' : 'password'} required placeholder="Enter your password" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputGlass} ps-10 pe-10`} />
              <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute end-3.5 top-1/2 -translate-y-1/2 text-[var(--color-icon-secondary)] hover:text-[var(--color-text-primary)]">
                {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
              </button>
            </div>
          </div>
          <button type="submit" disabled={loading} className={`${btnPrimary} h-11 w-full`}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : <><span>Sign In</span> <ArrowRight className="h-4 w-4" /></>}
          </button>
        </form>
      )}

      {/* Phone OTP: send */}
      {showPhone && tab === 'phone' && !otpSent && (
        <form className="space-y-4" onSubmit={handleSendOtp}>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Phone Number</label>
            <div className="relative">
              <Phone className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
              <Input type="tel" required placeholder="+213 555 123 456" value={phone} onChange={(e) => setPhone(e.target.value)} className={`${inputGlass} ps-10`} />
            </div>
            <p className="text-[11px] text-[var(--color-text-secondary)]">Include your country code (e.g. +213 for Algeria).</p>
          </div>
          <button type="submit" disabled={loading} className={`${btnPrimary} h-11 w-full`}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Send Verification Code'}
          </button>
        </form>
      )}

      {/* Phone OTP: verify */}
      {showPhone && tab === 'phone' && otpSent && (
        <form className="space-y-4" onSubmit={handleVerifyOtp}>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Verification Code</label>
            <Input type="text" required placeholder="123456" maxLength={6} value={otpCode} onChange={(e) => setOtpCode(e.target.value.replace(/\D/g, ''))} className="h-11 rounded-[var(--radius-element,8px)] border border-[var(--color-border-control)] bg-[var(--color-background-surface)] text-center font-mono text-lg tracking-[0.5em] text-[var(--color-text-primary)] focus:outline-none focus:border-[var(--color-accent)]" />
            <p className="text-[11px] text-[var(--color-text-secondary)]">
              Enter the 6-digit code sent to <span className="font-semibold text-[var(--color-text-primary)]">{phone}</span>.
            </p>
          </div>
          <button type="submit" disabled={loading} className={`${btnPrimary} h-11 w-full`}>
            {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Verify & Sign In'}
          </button>
          <button type="button" onClick={() => { setOtpSent(false); setOtpCode(''); }} className="w-full text-xs font-medium text-[var(--color-text-secondary)] hover:text-[var(--color-text-primary)]">
            ← Change phone number
          </button>
        </form>
      )}

      <p className="text-center text-sm text-[var(--color-text-secondary)]">
        Don&apos;t have an account?{' '}
        <Link href="/auth/signup" className="font-semibold text-[var(--color-text-accent)] hover:underline">
          Create account
        </Link>
      </p>
    </AuthShell>
  );
}
