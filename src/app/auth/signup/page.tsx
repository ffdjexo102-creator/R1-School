'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Mail, Lock, Eye, EyeOff, AlertCircle, CheckCircle2, Loader2, Sparkles } from 'lucide-react';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import AuthShell from '@/components/auth/AuthShell';
import {
  alertError,
  alertSuccess,
  btnPrimary,
  btnSocial,
  inputGlass,
  selectGlass,
} from '@/components/landing/glass';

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

  const { signUpWithEmail, signInWithGoogle, signInWithApple } = useAuth();
  const router = useRouter();

  const getStrength = (p: string) => {
    if (!p) return { label: '', score: 0, color: 'bg-white/15' };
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
      setSuccess('Account created! Redirecting to dashboard...');
      setTimeout(() => {
        router.push('/dashboard');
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

  const handleApple = async () => {
    setError('');
    setLoading(true);
    const res = await signInWithApple();
    if (!res.success) { setError(res.error || 'Apple sign-in failed.'); setLoading(false); }
  };

  return (
    <AuthShell
      title="Create your account"
      subtitle="Start learning in under 60 seconds."
      brandTitle={
        <>
          Start your{' '}
          <span className="bg-gradient-to-r from-blue-300 via-blue-400 to-indigo-400 bg-clip-text text-transparent">
            journey
          </span>{' '}
          today.
        </>
      }
      brandSub="Join thousands of students mastering courses with AI-powered tutoring, gamified progress, and a vibrant community."
      brandFooter={
        <div className="flex gap-5">
          {[
            { value: '15+', label: 'Levels' },
            { value: '200+', label: 'Courses' },
            { value: '12k+', label: 'Students' },
          ].map((stat) => (
            <div
              key={stat.label}
              className="rounded-2xl border border-white/10 bg-white/[0.05] px-6 py-4 text-center backdrop-blur-md"
            >
              <p className="text-2xl font-extrabold tracking-tight">{stat.value}</p>
              <p className="mt-0.5 text-xs text-white/45">{stat.label}</p>
            </div>
          ))}
        </div>
      }
    >
      {/* Alerts */}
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
      <div className="grid grid-cols-2 gap-3">
        <button type="button" onClick={handleGoogle} disabled={loading} className={btnSocial}>
          <svg className="h-4 w-4" viewBox="0 0 24 24">
            <path d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92a5.06 5.06 0 0 1-2.2 3.32v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.1z" fill="#4285F4"/>
            <path d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z" fill="#34A853"/>
            <path d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z" fill="#FBBC05"/>
            <path d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z" fill="#EA4335"/>
          </svg>
          Google
        </button>
        <button type="button" onClick={handleApple} disabled={loading} className={btnSocial}>
          <svg className="h-4 w-4" viewBox="0 0 24 24" fill="currentColor">
            <path d="M17.05 20.28c-.98.95-2.05.88-3.08.4-1.09-.5-2.08-.48-3.24 0-1.44.62-2.2.44-3.06-.4C2.79 15.25 3.51 7.59 9.05 7.31c1.35.07 2.29.74 3.08.8 1.18-.24 2.31-.93 3.57-.84 1.51.12 2.65.72 3.4 1.8-3.12 1.87-2.38 5.98.48 7.13-.57 1.5-1.31 2.99-2.54 4.09zM12.03 7.25c-.15-2.23 1.66-4.07 3.74-4.25.29 2.58-2.34 4.5-3.74 4.25z"/>
          </svg>
          Apple
        </button>
      </div>

      <div className="flex items-center gap-3">
        <div className="h-px flex-1 bg-white/10" />
        <span className="text-xs text-white/40">or sign up with email</span>
        <div className="h-px flex-1 bg-white/10" />
      </div>

      <form className="space-y-4" onSubmit={handleSubmit}>
        <div className="grid grid-cols-2 gap-3">
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white/60">Full Name</label>
            <Input required placeholder="Your name" value={fullName} onChange={(e) => setFullName(e.target.value)} className={inputGlass} />
          </div>
          <div className="space-y-1.5">
            <label className="text-xs font-semibold text-white/60">Username</label>
            <Input placeholder="@username" value={username} onChange={(e) => setUsername(e.target.value)} className={inputGlass} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-white/60">Email Address</label>
          <div className="relative">
            <Mail className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
            <Input type="email" required placeholder="you@example.com" value={email} onChange={(e) => setEmail(e.target.value)} className={`${inputGlass} pl-10`} />
          </div>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-white/60">Educational Stage</label>
          <Select value={stage} onChange={(e) => setStage(e.target.value)} className={selectGlass}>
            <option value="Stage 1" className="bg-[#171717]">Stage 1 (Primary / Early Secondary)</option>
            <option value="Stage 2" className="bg-[#171717]">Stage 2 (Middle Secondary)</option>
            <option value="Stage 3" className="bg-[#171717]">Stage 3 (Advanced Secondary)</option>
            <option value="Stage 4" className="bg-[#171717]">Stage 4 (University / Professional)</option>
          </Select>
        </div>

        <div className="space-y-1.5">
          <label className="text-xs font-semibold text-white/60">Password</label>
          <div className="relative">
            <Lock className="absolute left-3.5 top-1/2 h-4 w-4 -translate-y-1/2 text-white/30" />
            <Input type={showPassword ? 'text' : 'password'} required placeholder="Min 6 characters" value={password} onChange={(e) => setPassword(e.target.value)} className={`${inputGlass} pl-10 pr-10`} />
            <button type="button" onClick={() => setShowPassword(!showPassword)} className="absolute right-3.5 top-1/2 -translate-y-1/2 text-white/40 hover:text-white">
              {showPassword ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
            </button>
          </div>
          {password && (
            <div className="space-y-1 pt-1">
              <div className="h-1.5 w-full overflow-hidden rounded-full bg-white/10">
                <div className={`h-full transition-all duration-300 ${str.color}`} style={{ width: `${str.score}%` }} />
              </div>
              <p className="flex justify-between text-[10px] font-medium text-white/40">
                <span>Strength</span>
                <span className="font-semibold text-white/70">{str.label}</span>
              </p>
            </div>
          )}
        </div>

        <button type="submit" disabled={loading} className={`${btnPrimary} h-12 w-full`}>
          {loading ? <Loader2 className="h-4 w-4 animate-spin" /> : 'Create Account'}
        </button>
      </form>

      <p className="text-center text-sm text-white/50">
        Already have an account?{' '}
        <Link href="/auth/login" className="font-semibold text-blue-300 hover:underline">
          Sign in
        </Link>
      </p>

      <div className="flex items-center justify-center gap-2 text-[0.65rem] uppercase tracking-[0.25em] text-white/30">
        <Sparkles className="h-3 w-3 text-blue-300" /> Cinematic experience
      </div>
    </AuthShell>
  );
}