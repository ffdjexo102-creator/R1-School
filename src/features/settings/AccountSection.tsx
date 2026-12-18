// ─── R1 University: settings — account ───────────────────────────────────────
// Identity, sign-in security and the active session. All behaviour is the
// pre-existing account logic (avatar upload/remove, profile save, password
// update, sign-out): moved here so Settings reads as one product surface.
// The educational stage lives in Learning, not here, so it is edited in
// exactly one place.
//
// D-05 (2026-10-18): signing out is a routine action, so it gets its own
// lightweight confirmation (LogOut icon, Cancel / Sign out — no typed word).
// The DELETE-typed destructive gate that used to guard sign-out is preserved
// verbatim as <AccountDeletionConfirmation> (bottom of file), reserved for a
// real account-deletion action — the product has no self-service deletion API
// today, so it is deliberately not exposed as a fake "Delete account" button —
// and its gate semantics keep their own regression tests.

'use client';

import React, { useRef, useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { Camera, CheckCircle2, Loader2, LogOut, Trash2, X } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { LanguageField } from '@/components/layout/LanguageMenu';
import { R1Error, R1Note, R1Section } from '@/components/r1/R1';
import { R1Field, R1Textarea } from '@/components/r1/R1Forms';
import { UserAvatar } from '@/components/ui/UserAvatar';
import { SettingsStatus } from '@/features/settings/SettingsStatus';
import { useAuth } from '@/context/AuthContext';
import { cn } from '@/lib/utils';
import { deleteProfileAvatar, isManagedAvatar, uploadProfileAvatar } from '@/lib/supabase/social';
import { useI18n } from '@/lib/i18n/provider';

const MAX_AVATAR_BYTES = 5 * 1024 * 1024; // 5 MB

// Phones render text fields at 16px so Safari never auto-zooms the layout the
// moment a field is focused; desktop keeps the compact editorial size.
const FIELD_TYPE = 'text-base md:text-[13px]';

export function AccountSection() {
  const { user, updateProfile, updatePassword, signOut } = useAuth();
  const router = useRouter();
  const { t } = useI18n();

  // Personal info form state (seeded from the signed-in profile).
  const [displayName, setDisplayName] = useState(user?.displayName || '');
  const [username, setUsername] = useState(user?.username || '');
  const [bio, setBio] = useState(user?.bio || '');
  const [avatarUrl, setAvatarUrl] = useState(user?.avatarUrl || '');

  // Avatar upload state (file → storage → public URL on save).
  const avatarInputRef = useRef<HTMLInputElement>(null);
  const [avatarFile, setAvatarFile] = useState<File | null>(null);
  const [avatarPreview, setAvatarPreview] = useState('');
  const [avatarError, setAvatarError] = useState('');
  const [avatarUploading, setAvatarUploading] = useState(false);

  // Password state.
  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [pwdFeedback, setPwdFeedback] = useState<{ type: 'success' | 'error'; msg: string } | null>(null);

  // Status alerts.
  const [profileSuccess, setProfileSuccess] = useState('');
  const [profileError, setProfileError] = useState('');
  const [saving, setSaving] = useState(false);

  // Sign-out confirmation.
  const [showSignOutModal, setShowSignOutModal] = useState(false);

  if (!user) return null;

  const pristine =
    displayName === (user.displayName || '') &&
    username === (user.username || '') &&
    bio === (user.bio || '') &&
    avatarUrl === (user.avatarUrl || '') &&
    !avatarFile &&
    !avatarPreview;

  const resetForm = () => {
    setDisplayName(user.displayName || '');
    setUsername(user.username || '');
    setBio(user.bio || '');
    setAvatarUrl(user.avatarUrl || '');
    setAvatarFile(null);
    setAvatarPreview('');
    setAvatarError('');
    setProfileError('');
    setProfileSuccess('');
  };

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

    setSaving(true);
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
      setSaving(false);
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

  // D-05: the sign-out path is a plain routine action — no DELETE-typed gate.
  // (The gated handler lives on <AccountDeletionConfirmation> below.)
  const handleSignOut = async () => {
    setShowSignOutModal(false);
    await signOut();
    router.push('/auth/login');
  };

  return (
    <div className="space-y-10">
      <R1Section
        label={t('settings.accountInfo')}
        hint={t('settings.accountInfoHint')}
        action={
          <span className="flex items-center gap-3">
            <span className="hidden text-[11px] capitalize text-[var(--color-text-secondary)] sm:inline">
              {t('settings.provider', { provider: user.provider || 'email' })}
            </span>
            <Link
              href="/profile"
              className="whitespace-nowrap text-xs font-semibold text-[var(--color-text-accent)] underline-offset-4 hover:underline"
            >
              {t('settings.profileLink')}
            </Link>
          </span>
        }
      >
        <div className="border-t-2 border-[var(--color-border-emphasized)] pt-5">
          {profileSuccess && (
            <p className="flex items-center gap-2 pb-4 text-xs font-medium text-[var(--color-on-success-muted)]" role="status">
              <CheckCircle2 className="h-4 w-4 shrink-0 text-[var(--color-success)]" aria-hidden="true" />
              {profileSuccess}
            </p>
          )}
          {profileError && <R1Error message={profileError} />}
          <form onSubmit={handleSaveProfile} className="space-y-4">
            {/* Avatar upload & preview */}
            <div className="flex items-start gap-4 border-b border-[var(--color-border)] pb-4">
              {avatarPreview ? (
                <UserAvatar src={avatarPreview} name={displayName || user.displayName} size="lg" />
              ) : avatarUrl ? (
                <UserAvatar src={avatarUrl} name={displayName || user.displayName} size="lg" />
              ) : (
                <UserAvatar name={displayName || user.displayName} size="lg" />
              )}
              <div className="flex-1 space-y-2">
                <div>
                  <p className="block text-xs font-semibold text-[var(--color-text-primary)]">{t('settings.profilePhoto')}</p>
                  <p className="mt-0.5 text-[11px] leading-relaxed text-[var(--color-text-secondary)]">{t('settings.profilePhotoHint')}</p>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <input
                    ref={avatarInputRef}
                    type="file"
                    accept="image/*"
                    hidden
                    aria-label={t('settings.profilePhoto')}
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
                      <Loader2 className="h-3.5 w-3.5 animate-spin motion-reduce:animate-none" />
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
                      className="text-xs font-semibold text-[var(--color-text-error)] hover:opacity-80"
                    >
                      {t('settings.remove')}
                    </Button>
                  )}
                </div>
                <Input
                  placeholder={t('settings.pasteImageUrl')}
                  value={avatarUrl}
                  maxLength={2048}
                  aria-label={t('settings.pasteImageUrl')}
                  onChange={(e) => {
                    setAvatarUrl(e.target.value);
                    setAvatarFile(null);
                    setAvatarPreview('');
                  }}
                  className={cn('h-9', FIELD_TYPE)}
                />
                {avatarError && <R1Error message={avatarError} />}
              </div>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <R1Field label={t('settings.displayName')} htmlFor="settings-display-name">
                <Input
                  id="settings-display-name"
                  value={displayName}
                  maxLength={80}
                  autoComplete="name"
                  onChange={(e) => setDisplayName(e.target.value)}
                  className={cn('h-10', FIELD_TYPE)}
                />
              </R1Field>
              <R1Field label={t('settings.username')} htmlFor="settings-username">
                <Input
                  id="settings-username"
                  value={username.startsWith('@') ? username : `@${username}`}
                  maxLength={41}
                  autoComplete="username"
                  onChange={(e) => setUsername(e.target.value)}
                  className={cn('h-10', FIELD_TYPE)}
                />
              </R1Field>
            </div>

            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <R1Field label={t('settings.emailReadOnly')} htmlFor="settings-email">
                <Input
                  id="settings-email"
                  type="email"
                  disabled
                  value={user.email}
                  className={cn('h-10 cursor-not-allowed bg-[var(--color-background-surface)] opacity-75', FIELD_TYPE)}
                />
              </R1Field>
            </div>

            <R1Field label={t('settings.bio')} htmlFor="settings-bio">
              <R1Textarea
                id="settings-bio"
                value={bio}
                maxLength={500}
                onChange={(e) => setBio(e.target.value)}
                rows={3}
                className={FIELD_TYPE}
              />
            </R1Field>

            {/* The edit-state marker sits above the actions row: on a phone
                `.r1-form-actions` reverses into a full-width stack, so a chip
                inside that row would end up underneath the buttons. */}
            <SettingsStatus
              state={saving ? 'saving' : !pristine ? 'unsaved' : null}
              data-testid="settings-account-status"
            />
            <div className="flex flex-wrap items-center gap-2 r1-form-actions">
              <Button type="submit" disabled={saving || avatarUploading || pristine} className="h-10 px-6 text-xs font-semibold min-h-[44px]">
                {saving ? t('common.saving') : t('settings.saveAccount')}
              </Button>
              <Button
                type="button"
                variant="ghost"
                disabled={pristine || saving}
                onClick={resetForm}
                className="h-10 px-4 text-xs font-semibold min-h-[44px]"
              >
                {t('settings.discardChanges')}
              </Button>
            </div>
          </form>
        </div>
      </R1Section>

      <R1Section label={t('settings.security')} hint={t('settings.passwordAuth')}>
        <div className="space-y-6 border-t-2 border-[var(--color-border-emphasized)] pt-5">
          {pwdFeedback && (
            pwdFeedback.type === 'success' ? (
              <p className="border-t border-[var(--color-border)] pt-3 text-xs font-medium text-[var(--color-on-success-muted)]" role="status">
                {pwdFeedback.msg}
              </p>
            ) : (
              <R1Error message={pwdFeedback.msg} />
            )
          )}

          <form onSubmit={handleChangePassword} className="space-y-4">
            <div className="grid grid-cols-1 gap-4 md:grid-cols-2">
              <R1Field label={t('settings.newPassword')} htmlFor="settings-new-password">
                <Input
                  id="settings-new-password"
                  type="password"
                  placeholder={t('settings.minChars')}
                  value={newPassword}
                  autoComplete="new-password"
                  onChange={(e) => setNewPassword(e.target.value)}
                  className={cn('h-10', FIELD_TYPE)}
                />
              </R1Field>
              <R1Field label={t('settings.confirmPassword')} htmlFor="settings-confirm-password">
                <Input
                  id="settings-confirm-password"
                  type="password"
                  placeholder={t('settings.reenterPassword')}
                  value={confirmPassword}
                  autoComplete="new-password"
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  className={cn('h-10', FIELD_TYPE)}
                />
              </R1Field>
            </div>

            <Button type="submit" variant="secondary" className="h-10 border border-[var(--color-border)] text-xs font-semibold min-h-[44px] w-full sm:w-auto">
              {t('settings.updatePassword')}
            </Button>
          </form>
        </div>
      </R1Section>

      <R1Section label={t('settings.session')} hint={t('account.signOut')}>
        <div className="flex flex-wrap items-center justify-between gap-4 border-t-2 border-[var(--color-border-emphasized)] pt-5">
          <div>
            <p className="text-[14px] font-semibold text-[var(--color-text-primary)]">{t('settings.signOutBody')}</p>
            <R1Note className="mt-1">{t('settings.signOutNote')}</R1Note>
          </div>
          <Button
            variant="outline"
            size="sm"
            onClick={() => setShowSignOutModal(true)}
            className="text-xs font-semibold min-h-[44px] w-full sm:w-auto"
          >
            {t('settings.signOutAction')}
          </Button>
        </div>
      </R1Section>

      {/* D-05: lightweight sign-out confirmation — routine action, no typed word */}
      {showSignOutModal && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-background-scrim)] p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setShowSignOutModal(false);
          }}
          onKeyDown={(e) => {
            if (e.key === 'Escape') setShowSignOutModal(false);
          }}
        >
          <div
            className="relative max-h-[85vh] w-full max-w-md space-y-5 overflow-y-auto rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 shadow-[var(--shadow-high)]"
            role="dialog"
            aria-modal="true"
            aria-label={t('account.signOut')}
            data-testid="settings-signout-modal"
          >
            <button
              onClick={() => setShowSignOutModal(false)}
              aria-label={t('settings.closeDialog')}
              className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
              <LogOut className="h-5 w-5" />
            </div>
            <div className="space-y-2 text-center">
              <LanguageField />
              <h3 className="r1-display text-[22px] text-[var(--color-text-primary)]">{t('account.signOut')}</h3>
              <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
                {t('settings.signOutConfirm')}
              </p>
            </div>
            <div className="flex items-center gap-3 pt-2 r1-form-actions">
              <Button
                variant="outline"
                autoFocus
                onClick={() => setShowSignOutModal(false)}
                className="flex-1 text-xs font-semibold min-h-[44px]"
              >
                {t('common.cancel')}
              </Button>
              <Button
                variant="default"
                onClick={handleSignOut}
                className="flex-1 text-xs font-semibold min-h-[44px]"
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

// ─── Preserved account-deletion confirmation (D-05) ─────────────────────────
// The DELETE-typed destructive gate that used to sit in front of signing out,
// preserved verbatim: trash affordance, "type DELETE" input, and the
// case-insensitive gate before the destructive action runs. It is kept OUT of
// the settings UI until a real self-service account-deletion action exists to
// attach it to (today the product only lets admins delete OTHER users via
// /api/admin/users; exposing this as a visible "Delete account" button that
// merely signs out would be a fake-deletion affordance). Its gate semantics
// are regression-tested directly in settings.test.tsx so the safeguard cannot
// rot unnoticed.
export function AccountDeletionConfirmation({
  open,
  onClose,
}: {
  open: boolean;
  onClose: () => void;
}) {
  const { signOut } = useAuth();
  const router = useRouter();
  const { t } = useI18n();
  const [deleteConfirmText, setDeleteConfirmText] = useState('');

  const handleDeleteAccount = async () => {
    if (deleteConfirmText.trim().toUpperCase() !== 'DELETE') return;
    await signOut();
    router.push('/auth/login');
  };

  if (!open) return null;

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center bg-[var(--color-background-scrim)] p-4">
      <div
        className="relative max-h-[85vh] w-full max-w-md space-y-5 overflow-y-auto rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)] p-6 shadow-[var(--shadow-high)]"
        role="dialog"
        aria-modal="true"
        aria-label={t('account.signOut')}
        data-testid="settings-delete-modal"
      >
        <button
          onClick={onClose}
          aria-label={t('settings.closeDialog')}
          className="absolute end-4 top-4 flex h-8 w-8 items-center justify-center rounded-[var(--radius-element,8px)] text-[var(--color-text-secondary)] transition-colors hover:bg-[var(--color-overlay-hover)] hover:text-[var(--color-text-primary)] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--color-accent)]"
        >
          <X className="h-4 w-4" />
        </button>
        <div className="mx-auto flex h-10 w-10 items-center justify-center rounded-[var(--radius-element,8px)] border border-[var(--color-border)] text-[var(--color-text-secondary)]">
          <Trash2 className="h-5 w-5" />
        </div>
        <div className="space-y-2 text-center">
          <LanguageField />
          <h3 className="r1-display text-[22px] text-[var(--color-text-primary)]">{t('account.signOut')}</h3>
          <p className="text-xs leading-relaxed text-[var(--color-text-secondary)]">
            {t('settings.signOutConfirm')}
          </p>
        </div>
        <R1Field label={t('settings.typeDelete')} htmlFor="settings-delete-confirm">
          <Input
            id="settings-delete-confirm"
            placeholder={t('settings.deleteConfirmPlaceholder')}
            value={deleteConfirmText}
            onChange={(e) => setDeleteConfirmText(e.target.value)}
            className={cn('h-10 uppercase tabular-nums', FIELD_TYPE)}
          />
        </R1Field>
        <div className="flex items-center gap-3 pt-2 r1-form-actions">
          <Button
            variant="outline"
            onClick={onClose}
            className="flex-1 text-xs font-semibold min-h-[44px]"
          >
            {t('common.cancel')}
          </Button>
          <Button
            variant="destructive"
            disabled={deleteConfirmText.trim().toUpperCase() !== 'DELETE'}
            onClick={handleDeleteAccount}
            data-testid="settings-delete-confirm-button"
            className="flex-1 text-xs font-semibold min-h-[44px]"
          >
            {t('settings.confirmSignOut')}
          </Button>
        </div>
      </div>
    </div>
  );
}
