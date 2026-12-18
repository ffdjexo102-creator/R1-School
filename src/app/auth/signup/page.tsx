'use client';

import React, { useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Loader2 } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import { getProviderSettings, type ProviderSettings } from '@/lib/auth/provider-settings';
import {
  alertError,
  alertSuccess,
  btnInkPrimary as btnPrimary,
  btnSocial,
  inputInk as inputGlass,
  selectInk as selectGlass,
} from '@/components/landing/ink';

export default function SignupPage() {
  const [showPassword, setShowPassword] = useState(false);
  const [fullName, setFullName] = useState('');
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [stage, setStage] = useState('Stage 1');
  const [error, setError] = useState('');
  const [success, setSuccess] = useState('');
  const [loading, setLoading] = useState(false);
  const [pendingEmail, setPendingEmail] = useState('');

  const { signUpWithEmail, signInWithGoogle } = useAuth();
  const router = useRouter();

  // Best-effort dashboard provider discovery: hide sign-in methods the
  // Supabase project has disabled (e.g. Phone). While unknown, everything is
  // shown, so the probe can never hide a working method.
  const [providers, setProviders] = useState<ProviderSettings | null>(null);
  useEffect(() => {
    let active = true;
    getProviderSettings().then((s) => {
      if (active) setProviders(s);
    });
    return () => {
      active = false;
    };
  }, []);

  const showGoogle = providers === null || providers.google;

  const getStrength = (p: string) => {
    if (!p) return { label: '', score: 0, color: 'bg-bone-4' };
    let s = 0;
    if (p.length >= 6) s++;
    if (p.length >= 10) s++;
    if (/[A-Z]/.test(p)) s++;
    if (/[0-9]/.test(p) || /[^A-Za-z0-9]/.test(p)) s++;
    if (s <= 1) return { label: 'Weak', score: 25, color: 'bg-red-500' };
    if (s === 2) return { label: 'Fair', score: 50, color: 'bg-amber-500' };
    if (s === 3) return { label: 'Good', score: 75, color: 'bg-sky-500' };
    return { label: 'Strong', score: 100, color: 'bg-emerald-500' };
  };
  const str = getStrength(password);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError('');
    setSuccess('');
    setLoading(true);

    if (password.length < 6) {
      setError('Password must be at least 6 characters.');
      setLoading(false);
      return;
    }

    const res = await signUpWithEmail({
      email,
      password,
      displayName: fullName,
      username: username || email.split('@')[0],
      stage,
    });

    if (res.success) {
      if (res.pendingVerification) {
        setPendingEmail(email);
        setSuccess('Account created! Redirecting to email verification...');
        setLoading(false);
        setTimeout(() => {
          router.push(`/auth/verify-email?email=${encodeURIComponent(email)}`);
        }, 500);
        return;
      }
      setSuccess('Account created! Taking you to your R1 Welcome Experience...');
      setTimeout(() => {
        router.push('/community');
      }, 500);
    } else {
      setError(res.error || 'Failed to create account.');
      setLoading(false);
    }
  };

  const handleGoogle = async () => {
    setError('');
    setLoading(true);
    const res = await signInWithGoogle();
    if (!res.success) { setError(res.error || 'Google sign-in failed.'); setLoading(false); }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start learning in under 60 seconds."
      brandTitle={
        <>
          Start your <em className="not-italic text-[var(--color-text-accent)]">journey</em> today.
        </>
      }
      brandSub="Join thousands of students mastering courses with AI-powered tutoring, gamified progress, and a vibrant community."
      brandFooter={
        <div className="grid grid-cols-3 gap-3">
          {[
            { value: '4', label: 'Stages' },
            { value: '5', label: 'Domains' },
            { value: '15', label: 'Levels' },
          ].map((stat) => (
            <div key={stat.label} className="rounded-[var(--radius-element,8px)] border border-[var(--color-border)] bg-[var(--color-background-muted)] px-4 py-3.5 text-center">
              <p className="text-xl font-extrabold tracking-tight text-[var(--color-text-primary)]">{stat.value}</p>
              <p className="mt-0.5 text-[11px] text-[var(--color-text-secondary)]">{stat.label}</p>
            </div>
          ))}
        </div>
      }
    >
      {/* Alerts */}
      {error && (
        <div className={alertError}>
          <AlertCircle className="h-4 w-4 shrink-0" />
          <span>{error}</span>
        </div>
      )}
      {success && (
        <div className={alertSuccess}>
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          <span>{success}</span>
        </div>
      )}
      {pendingEmail && (
        <p className="text-center text-sm text-[var(--color-text-secondary)]">
          Didn&apos;t receive it?{' '}
          <Link href={`/auth/verify-email?email=${encodeURIComponent(pendingEmail)}`} className="font-semibold text-[var(--color-text-accent)] hover:underline">
            Resend confirmation email
          </Link>
        </p>
      )}

      {/* OAuth */}
      {showGoogle && (
        <>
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

          <div className="flex items-center gap-3">
            <div className="h-px flex-1 bg-[var(--color-border)]" />
            <span className="text-xs text-[var(--color-text-secondary)]">or sign up with email</span>
            <div className="h-px flex-1 bg-[var(--color-border)]" />
          </div>
        </>
      )}

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-1 gap-3 min-[420px]:grid-cols-2">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Full Name</label>
            <Input required placeholder="Your name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputGlass} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-[var(--color-text-primary)]">Username</label>
            <Input placeholder="@username" value={username} onChange={(e) => setUsername(e.target.value)} className={inputGlass} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[var(--color-text-primary)]">Email Address</label>
          <div className="relative">
            <Mail className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
            <Input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputGlass} ps-10`} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[var(--color-text-primary)]">Educational Stage</label>
          <Select value={stage} onChange={(e) => setStage(e.target.value)} className={selectGlass}>
            <option value="Stage 1">Stage 1 (Primary / Early Secondary)</option>
            <option value="Stage 2">Stage 2 (Middle Secondary)</option>
            <option value="Stage 3">Stage 3 (Advanced Secondary)</option>
            <option value="Stage 4">Stage 4 (University / Professional)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-[var(--color-text-primary)]">Password</label>
          <div className="relative">
            <Lock className="absolute start-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-[var(--color-icon-secondary)]" />
            <Input type={showPassword ? 'text' : 'password'} required placeholder="Min 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputGlass} ps-10 pe-10`} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute end-3.5 top-1/2 -translate-y-1/2 text-[var(--color-icon-secondary)] hover:text-[var(--color-text-primary)]">
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {password && (
            <div className="space-y-1 pt-1">
              <div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-full)] bg-[var(--color-track)]">
                <div className={`h-full transition-all duration-300 ${str.color}`} style={{ width: `${str.score}%` }} />
              </div>
              <p className="flex justify-between text-[11px] font-medium text-[var(--color-text-secondary)]">
                <span>Strength</span>
                <span className="font-semibold text-[var(--color-text-primary)]">{str.label}</span>
              </p>
            </div>
          )}
        </div>

        <button type="submit" disabled={loading} className={`${btnPrimary} h-11 w-full`}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Account'}
        </button>
      </form>

      <p className="text-center text-sm text-[var(--color-text-secondary)]">
        Already have an account?{' '}
        <Link href="/auth/login" className="font-semibold text-[var(--color-text-accent)] hover:underline">
          Sign in
        </Link>
      </p>
    </AuthShell>
  );
}
