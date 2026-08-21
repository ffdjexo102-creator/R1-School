'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { 
  Shield, 
  Smartphone, 
  Trash2, 
  CheckCircle2, 
  AlertCircle, 
  Lock, 
  User, 
  KeyRound, 
  X,
  BadgeCheck,
  Camera,
  Loader2
} from 'lucide-react';
import { Card, CardHeader, CardTitle, CardDescription, CardContent } from '@/components/ui/card';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Badge } from '@/components/ui/badge';
import { Select } from '@/components/ui/select';
import { useAuth } from '@/context/AuthContext';
import { uploadProfileAvatar, deleteProfileAvatar, isManagedAvatar } from '@/lib/supabase/social';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { cn } from '@/lib/utils';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export default function SettingsPage() {
  const { user, updateProfile, updatePassword, signOut } = useAuth();
  const router = useRouter();

  // Personal Info Form State
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [stage, setStage] = useState(user?.stage || 'Stage 1');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');

  // Avatar upload state (file → storage → public URL on save)
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Password State
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Status Alerts
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');

  // Delete Modal State
  const [showDeleteModal, setShowDeleteModal] = useState(false);
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const handleAvatarFile = (files: FileList | null) => {
    const file = files?.[0];
    if (!file) return;
    setAvatarError('');
    if (!file.type.startsWith('image/')) {
      setAvatarError('Please choose an image file (PNG, JPG, WebP…).');
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError('Image is too large — maximum 5 MB.');
      return;
    }
    const reader = new FileReader();
    reader.onload = () => {
      if (typeof reader.result === 'string') setAvatarPreview(reader.result);
    };
    reader.readAsDataURL(file);
    setAvatarFile(file);
  };

  const handleSaveProfile = async (e: React.FormEvent) => {
    e.preventDefault();
    setProfileSuccess('');
    setProfileError('');
    setAvatarError('');

    try {
      // 1. Upload a pending photo (or clean up a removed/changed managed avatar).
      let finalAvatarUrl = avatarUrl;
      if (avatarFile) {
        if (!user) throw new Error('Please sign in again to update your photo.');
        setAvatarUploading(true);
        finalAvatarUrl = await uploadProfileAvatar(user.id, avatarFile);
        setAvatarFile(null);
        setAvatarPreview('');
      } else if (!avatarUrl && user?.avatarUrl) {
        // Photo was removed — delete the storage object best-effort.
        deleteProfileAvatar(user.id).catch(() => {});
      } else if (avatarUrl && user && isManagedAvatar(user.avatarUrl) && avatarUrl !== user.avatarUrl) {
        // Photo replaced with a pasted URL — remove the old managed file.
        deleteProfileAvatar(user.id).catch(() => {});
      }

      // 2. Persist the profile (local registry + Supabase metadata + DB row).
      const res = await updateProfile({
        displayName,
        username: username.replace('@', ''),
        bio,
        stage,
        avatarUrl: finalAvatarUrl,
      });

      if (res.success) {
        // Keep the preview in sync with what was actually saved.
        setAvatarUrl(finalAvatarUrl || '');
        setProfileSuccess('Account settings updated successfully in Supabase!');
        setTimeout(() => setProfileSuccess(''), 4000);
      } else {
        setProfileError(res.error || 'Failed to update profile.');
      }
    } catch (err) {
      setAvatarError((err as Error)?.message || 'Failed to upload photo. Try again.');
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (newPassword.length < 6) {
      setPwdFeedback({ type: 'error', msg: 'Password must be at least 6 characters.' });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'error', msg: 'Passwords do not match.' });
      return;
    }

    const res = await updatePassword(newPassword);
    if (res.success) {
      setPwdFeedback({ type: 'success', msg: 'Password updated successfully in Supabase!' });
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setPwdFeedback({ type: 'error', msg: res.error || 'Failed to update password.' });
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    await signOut();
    router.push('/auth/login');
  };

  if (!user) {
    return (
      <div className="p-8 text-center space-y-4">
        <p className="text-slate-500">Please sign in to view settings.</p>
        <Button onClick={() => router.push('/auth/login')}>Sign In</Button>
      </div>
    );
  }

  return (
    <div className="max-w-3xl mx-auto space-y-8 pb-16">
      <div>
        <h1 className="text-2xl sm:text-3xl font-bold text-slate-900 tracking-tight">Account Settings</h1>
        <p className="text-sm text-slate-500 mt-1">Manage your Supabase profile, preferences, and security.</p>
      </div>

      {profileSuccess && (
        <div className="p-4 rounded-2xl bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs flex items-center gap-3">
          <CheckCircle2 className="h-5 w-5 text-emerald-600 shrink-0" />
          <span className="font-semibold">{profileSuccess}</span>
        </div>
      )}

      {profileError && (
        <div className="p-4 rounded-2xl bg-red-50 border border-red-200 text-red-800 text-xs flex items-center gap-3">
          <AlertCircle className="h-5 w-5 text-red-600 shrink-0" />
          <span className="font-semibold">{profileError}</span>
        </div>
      )}

      {/* Account Profile Settings */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center justify-between">
            <span className="flex items-center gap-2"><User className="h-5 w-5 text-primary" /> Personal Details</span>
            <Badge variant="outline" className="text-[10px] capitalize font-medium">
              Provider: {user.provider || 'email'}
            </Badge>
          </CardTitle>
          <CardDescription>Update your public account information and profile details.</CardDescription>
        </CardHeader>
        <CardContent>
          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Avatar Upload & Preview */}
            <div className="flex items-start gap-4 pb-4 border-b border-slate-100">
              {avatarPreview ? (
                <UserAvatar
                  src={avatarPreview}
                  name={displayName || user.displayName}
                  size="lg"
                />
              ) : avatarUrl ? (
                <UserAvatar src={avatarUrl} name={displayName || user.displayName} size="lg" />
              ) : (
                <UserAvatar name={displayName || user.displayName} size="lg" />
              )}
              <div className="flex-1 space-y-2">
                <div>
                  <label className="text-xs font-semibold text-slate-700">Profile Photo</label>
                  <p className="text-[11px] text-slate-400 mt-0.5">Upload a photo — it appears in chat, community and your profile.</p>
                </div>
                <div className="flex items-center gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    onChange={(e) => {
                      handleAvatarFile(e.target.files);
                      e.target.value = '';
                    }}
                  />
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    disabled={avatarUploading}
                    onClick={() => avatarInputRef.current?.click()}
                    className="gap-1.5 text-xs font-semibold"
                  >
                    {avatarUploading ? (
                      <Loader2 className="h-3.5 w-3.5 animate-spin" />
                    ) : (
                      <Camera className="h-3.5 w-3.5" />
                    )}
                    {avatarUploading ? 'Uploading…' : avatarPreview || avatarUrl ? 'Change Photo' : 'Upload Photo'}
                  </Button>
                  {(avatarPreview || avatarUrl) && (
                    <Button
                      type="button"
                      variant="ghost"
                      size="sm"
                      disabled={avatarUploading}
                      onClick={() => {
                        setAvatarFile(null);
                        setAvatarPreview('');
                        setAvatarUrl('');
                      }}
                      className="text-xs font-semibold text-red-600 hover:text-red-700"
                    >
                      Remove
                    </Button>
                  )}
                </div>
                <Input
                  placeholder="…or paste an image URL"
                  value={avatarUrl}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setAvatarFile(null);
                    setAvatarPreview('');
                  }}
                  className="h-9 text-xs"
                />
                {avatarError && (
                  <p className="text-[11px] text-red-500 flex items-center gap-1">
                    <AlertCircle className="h-3 w-3 shrink-0" /> {avatarError}
                  </p>
                )}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Display Name</label>
                <Input
                  value={displayName}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-11 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Username</label>
                <Input
                  value={username.startsWith('@') ? username : `@${username}`}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-11 text-sm"
                />
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Email Address (Read-only)</label>
                <Input
                  type="email"
                  disabled
                  value={user.email}
                  className="h-11 text-sm bg-slate-100 dark:bg-slate-800 cursor-not-allowed"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Educational Stage</label>
                <Select
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                  className="h-11"
                >
                  <option value="Stage 1">Stage 1 (Primary / Early Secondary)</option>
                  <option value="Stage 2">Stage 2 (Middle Secondary)</option>
                  <option value="Stage 3">Stage 3 (Advanced Secondary)</option>
                  <option value="Stage 4">Stage 4 (University / Professional)</option>
                </Select>
              </div>
            </div>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700">Bio</label>
              <textarea
                value={bio}
                onChange={(e) => setBio(e.target.value)}
                className="w-full rounded-xl border border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-800 dark:text-slate-100 px-3 py-2 text-sm text-slate-900 focus:outline-none focus:ring-2 focus:ring-primary focus:border-transparent resize-none h-20 transition-all"
              />
            </div>

            <Button type="submit" className="font-semibold text-xs h-10 px-6">
              Save Account Changes
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Password & Security Card */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center gap-2"><KeyRound className="h-5 w-5 text-indigo-600" /> Security & Password</CardTitle>
          <CardDescription>Update your Supabase password authentication security.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-6">
          {pwdFeedback && (
            <div className={cn(
              "p-3 rounded-xl text-xs font-medium flex items-center gap-2",
              pwdFeedback.type === 'success' ? "bg-emerald-50 text-emerald-700 border border-emerald-200 dark:bg-emerald-500/10 dark:text-emerald-400 dark:border-emerald-500/30" : "bg-red-50 text-red-700 border border-red-200 dark:bg-red-500/10 dark:text-red-400 dark:border-red-500/30"
            )}>
              {pwdFeedback.type === 'success' ? <CheckCircle2 className="h-4 w-4 text-emerald-500" /> : <AlertCircle className="h-4 w-4 text-red-500" />}
              <span>{pwdFeedback.msg}</span>
            </div>
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">New Password</label>
                <Input
                  type="password"
                  placeholder="Min 6 characters"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-11 text-sm"
                />
              </div>
              <div className="space-y-1.5">
                <label className="text-xs font-semibold text-slate-700">Confirm New Password</label>
                <Input
                  type="password"
                  placeholder="Re-enter new password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-11 text-sm"
                />
              </div>
            </div>

            <Button type="submit" variant="secondary" className="font-semibold text-xs h-10 border border-slate-200">
              Update Password
            </Button>
          </form>
        </CardContent>
      </Card>

      {/* Danger Zone */}
      <Card className="border-red-200 bg-red-50/10 dark:border-red-500/30 dark:bg-red-500/5">
        <CardHeader>
          <CardTitle className="text-red-600 flex items-center gap-2"><Trash2 className="h-5 w-5" /> Danger Zone</CardTitle>
        </CardHeader>
        <CardContent className="flex items-center justify-between">
          <div>
            <p className="text-sm font-semibold text-slate-900">Sign Out & Clear Session</p>
            <p className="text-xs text-slate-500">Sign out of your Supabase authentication session.</p>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setShowDeleteModal(true)}
            className="font-semibold text-xs"
          >
            Sign Out
          </Button>
        </CardContent>
      </Card>

      {/* Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-sm flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 rounded-3xl p-6 max-w-md w-full max-h-[85vh] overflow-y-auto space-y-5 border border-slate-200 dark:border-slate-800 shadow-elevated relative animate-in fade-in zoom-in-95">
            <button
              onClick={() => setShowDeleteModal(false)}
              aria-label="Close dialog"
              className="absolute top-4 right-4 h-9 w-9 flex items-center justify-center rounded-lg text-slate-400 hover:text-slate-600 hover:bg-slate-100 dark:hover:bg-slate-800 transition-colors"
            >
              <X className="h-5 w-5" />
            </button>
            <div className="h-12 w-12 rounded-2xl bg-red-100 dark:bg-red-500/10 text-red-600 dark:text-red-400 flex items-center justify-center mx-auto">
              <Trash2 className="h-6 w-6" />
            </div>
            <div className="text-center space-y-2">
              <h3 className="text-xl font-bold text-slate-900">Sign Out</h3>
              <p className="text-xs text-slate-600 leading-relaxed">
                Confirming will sign you out of your Supabase session.
              </p>
            </div>
            <div className="space-y-2">
              <label className="text-xs font-semibold text-slate-700">Type <span className="font-mono text-red-600">DELETE</span> to confirm:</label>
              <Input
                placeholder="DELETE"
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="h-11 font-mono text-sm uppercase"
              />
            </div>
            <div className="flex items-center gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 font-semibold text-xs"
              >
                Cancel
              </Button>
              <Button
                variant="destructive"
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="flex-1 font-semibold text-xs"
              >
                Confirm Sign Out
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
