'use client';

import React, { useRef, useState } from 'react';
import { useRouter } from 'next/navigation';
import { LanguageField } from '@/components/layout/LanguageMenu';
import {
  Trash2,
  CheckCircle2,
  X,
  Camera,
  Loader2
} from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';
import { R1Masthead, R1Section, R1Note, R1Error } from '@/components/r1/R1';
import { R1Field, R1Textarea } from '@/components/r1/R1Forms';
import { useAuth } from '@/context/AuthContext';
import { uploadProfileAvatar, deleteProfileAvatar, isManagedAvatar } from '@/lib/supabase/social';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { useI18n } from '@/lib/i18n/provider';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

export default function SettingsPage() {
  const { user, updateProfile, updatePassword, signOut } = useAuth();
  const router = useRouter();
  const { t } = useI18n();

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
      setAvatarError(t('settings.avatarError'));
      return;
    }
    if (file.size > MAX_AVATAR_BYTES) {
      setAvatarError(t('settings.avatarTooLarge'));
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

    // Header-overflow guard: pasted image data (data:/blob: URLs) must never be
    // saved as the avatar URL — it would be mirrored into auth metadata and
    // inflate the session cookie past Node's 16 KB header limit. Upload instead.
    const trimmedAvatar = avatarUrl.trim();
    if (trimmedAvatar !== '' && !/^https?:\/\//i.test(trimmedAvatar)) {
      setAvatarError(t('settings.avatarPasted'));
      return;
    }

    try {
      // 1. Upload a pending photo (or clean up a removed/changed managed avatar).
      let finalAvatarUrl = avatarUrl;
      if (avatarFile) {
        if (!user) throw new Error(t('settings.signInAgain'));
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
        setProfileSuccess(t('settings.profileUpdated'));
        setTimeout(() => setProfileSuccess(''), 4000);
      } else {
        setProfileError(res.error || t('settings.profileFailed'));
      }
    } catch (err) {
      setAvatarError((err as Error)?.message || t('settings.photoFailed'));
    } finally {
      setAvatarUploading(false);
    }
  };

  const handleChangePassword = async (e: React.FormEvent) => {
    e.preventDefault();
    setPwdFeedback(null);

    if (newPassword.length < 6) {
      setPwdFeedback({ type: 'error', msg: t('settings.passwordTooShort') });
      return;
    }

    if (newPassword !== confirmPassword) {
      setPwdFeedback({ type: 'error', msg: t('settings.passwordMismatch') });
      return;
    }

    const res = await updatePassword(newPassword);
    if (res.success) {
      setPwdFeedback({ type: 'success', msg: t('settings.passwordUpdated') });
      setNewPassword('');
      setConfirmPassword('');
    } else {
      setPwdFeedback({ type: 'error', msg: res.error || t('settings.passwordFailed') });
    }
  };

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    await signOut();
    router.push('/auth/login');
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-6xl px-4 py-24 text-center sm:px-6">
        <p className="r1-kicker text-slate-400">{t('app.name')}</p>
        <p className="r1-display mt-3 text-2xl text-slate-900 dark:text-white">{t('settings.signInPrompt')}</p>
        <Button onClick={() => router.push('/auth/login')} className="mt-6">{t('dashboard.signIn')}</Button>
      </div>
    );
  }

  return (
    <div className="mx-auto max-w-6xl space-y-10 pb-10">
      <R1Masthead
        kicker={t('settings.account')}
        title={t('settings.title')}
        lede={t('settings.lede')}
        meta={t('settings.provider', { provider: user.provider || 'email' }) + ` · ${user.email}`}
      />

      {profileSuccess && (
        <div className="border-t border-slate-200 py-4 dark:border-slate-800">
          <p className="flex items-center gap-2 text-xs font-medium text-slate-700 dark:text-slate-300">
            <CheckCircle2 className="h-4 w-4 shrink-0 text-slate-400" aria-hidden="true" />
            {profileSuccess}
          </p>
        </div>
      )}

      {profileError && <R1Error message={profileError} />}

      <R1Section
        label={t('settings.personalDetails')}
        hint={t('settings.publicInfo')}
        action={
          <span className="text-[11px] capitalize text-slate-400">{t('settings.provider', { provider: user.provider || 'email' })}</span>
        }
      >
        <div className="border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Avatar Upload & Preview */}
            <div className="flex items-start gap-4 border-b border-slate-200 pb-4 dark:border-slate-800">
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
                  <p className="block text-xs font-semibold text-slate-700 dark:text-slate-300">{t('settings.profilePhoto')}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">{t('settings.profilePhotoHint')}</p>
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
                    {avatarUploading ? t('settings.uploading') : avatarPreview || avatarUrl ? t('settings.changePhoto') : t('settings.uploadPhoto')}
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
                      {t('settings.remove')}
                    </Button>
                  )}
                </div>
                <Input
                  placeholder={t('settings.pasteImageUrl')}
                  value={avatarUrl}
                  maxLength={2048}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setAvatarFile(null);
                    setAvatarPreview('');
                  }}
                  className="h-9 text-xs"
                />
                {avatarError && <R1Error message={avatarError} />}
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <R1Field label={t('settings.displayName')} htmlFor="settings-display-name">
                <Input
                  id="settings-display-name"
                  value={displayName}
                  maxLength={80}
                  onChange={(e) => setDisplayName(e.target.value)}
                  className="h-10 text-[13px]"
                />
              </R1Field>
              <R1Field label={t('settings.username')} htmlFor="settings-username">
                <Input
                  id="settings-username"
                  value={username.startsWith('@') ? username : `@${username}`}
                  maxLength={41}
                  onChange={(e) => setUsername(e.target.value)}
                  className="h-10 text-[13px]"
                />
              </R1Field>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <R1Field label={t('settings.emailReadOnly')} htmlFor="settings-email">
                <Input
                  id="settings-email"
                  type="email"
                  disabled
                  value={user.email}
                  className="h-10 text-[13px] bg-slate-100 dark:bg-slate-800 cursor-not-allowed"
                />
              </R1Field>
              <R1Field label={t('settings.educationalStage')} htmlFor="settings-stage">
                <Select
                  id="settings-stage"
                  value={stage}
                  onChange={(e) => setStage(e.target.value)}
                >
                  <option value="Stage 1">{t('settings.stage1')}</option>
                  <option value="Stage 2">{t('settings.stage2')}</option>
                  <option value="Stage 3">{t('settings.stage3')}</option>
                  <option value="Stage 4">{t('settings.stage4')}</option>
                </Select>
              </R1Field>
            </div>

            <R1Field label={t('settings.bio')} htmlFor="settings-bio">
              <R1Textarea
                id="settings-bio"
                value={bio}
                maxLength={500}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
              />
            </R1Field>

            <Button type="submit" className="h-10 px-6 text-xs font-semibold">
              {t('settings.saveAccount')}
            </Button>
          </form>
        </div>
      </R1Section>

      <R1Section label={t('settings.security')} hint={t('settings.passwordAuth')}>
        <div className="space-y-6 border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          {pwdFeedback && (
            pwdFeedback.type === 'success' ? (
              <p className="border-t border-slate-200 pt-3 text-xs font-medium text-slate-700 dark:border-slate-800 dark:text-slate-300" role="status">
                {pwdFeedback.msg}
              </p>
            ) : (
              <R1Error message={pwdFeedback.msg} />
            )
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <R1Field label={t('settings.newPassword')} htmlFor="settings-new-password">
                <Input
                  id="settings-new-password"
                  type="password"
                  placeholder={t('settings.minChars')}
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
                  className="h-10 text-[13px]"
                />
              </R1Field>
              <R1Field label={t('settings.confirmPassword')} htmlFor="settings-confirm-password">
                <Input
                  id="settings-confirm-password"
                  type="password"
                  placeholder={t('settings.reenterPassword')}
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className="h-10 text-[13px]"
                />
              </R1Field>
            </div>

            <Button type="submit" variant="secondary" className="h-10 border border-slate-200 text-xs font-semibold">
              {t('settings.updatePassword')}
            </Button>
          </form>
        </div>
      </R1Section>

      <R1Section label={t('settings.session')} hint={t('account.signOut')}>
        <div className="flex items-center justify-between gap-4 border-t-2 border-slate-900 pt-5 dark:border-slate-100">
          <div>
            <p className="text-[14px] font-semibold text-slate-900 dark:text-slate-100">{t('settings.signOutBody')}</p>
            <R1Note className="mt-1">{t('settings.signOutNote')}</R1Note>
          </div>
          <Button
            variant="destructive"
            size="sm"
            onClick={() => setShowDeleteModal(true)}
            className="text-xs font-semibold"
          >
            {t('settings.signOutAction')}
          </Button>
        </div>
      </R1Section>

      {/* Confirmation Modal */}
      {showDeleteModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-slate-900/60 p-4">
          <div className="relative max-h-[85vh] w-full max-w-md space-y-5 overflow-y-auto rounded-lg border border-slate-200 bg-white p-6 dark:border-slate-800 dark:bg-slate-900">
<button
              onClick={() => setShowDeleteModal(false)}
              aria-label={t('settings.closeDialog')}
              className="absolute top-4 end-4 flex h-8 w-8 items-center justify-center rounded-[6px] text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600 dark:hover:bg-slate-800"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[6px] border border-slate-200 text-slate-500 dark:border-slate-700">
              <Trash2 className="h-5 w-5" />
            </div>
            <div className="space-y-2 text-center">
              <LanguageField />
              <h3 className="r1-display text-[22px] text-slate-900 dark:text-white">{t('account.signOut')}</h3>
              <p className="text-xs leading-relaxed text-slate-500">
                {t('settings.signOutConfirm')}
              </p>
            </div>
            <R1Field label={t('settings.typeDelete')} htmlFor="settings-delete-confirm">
              <Input
                id="settings-delete-confirm"
                placeholder={t('settings.deleteConfirmPlaceholder')}
                value={deleteConfirmText}
                onChange={(e) => setDeleteConfirmText(e.target.value)}
                className="h-10 text-[13px] uppercase tabular-nums"
              />
            </R1Field>
            <div className="flex items-center gap-3 pt-2">
              <Button
                variant="outline"
                onClick={() => setShowDeleteModal(false)}
                className="flex-1 font-semibold text-xs"
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="destructive"
                disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
                onClick={handleDeleteAccount}
                className="flex-1 font-semibold text-xs"
              >
                {t('settings.confirmSignOut')}
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
