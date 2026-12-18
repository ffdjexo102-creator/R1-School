'use client';

import React, { useState } from 'react';
import Image from 'next/image';
import { cn } from '@/lib/utils';

export type AvatarSize = 'xs' | 'sm' | 'md' | 'lg' | 'xl';

const SIZE_CLASSES: Record<AvatarSize, string> = {
  xs: 'h-6 w-6 text-[9px] rounded-[var(--radius-inner,4px)]',
  sm: 'h-8 w-8 text-[10px] rounded-[var(--radius-element,8px)]',
  md: 'h-10 w-10 text-xs rounded-[var(--radius-element,8px)]',
  lg: 'h-14 w-14 text-base rounded-[var(--radius-container,12px)]',
  xl: 'h-20 w-20 text-xl rounded-[var(--radius-container,12px)]',
};

/** Intrinsic px per size — square, matches SIZE_CLASSES Tailwind h-/w- classes. */
const SIZE_PX: Record<AvatarSize, number> = {
  xs: 24,
  sm: 32,
  md: 40,
  lg: 56,
  xl: 80,
};

interface UserAvatarProps {
  /** Avatar image URL (Google OAuth, Supabase storage, or any remote URL). */
  src?: string | null;
  /** Display name used for the initials fallback. */
  name: string;
  size?: AvatarSize;
  className?: string;
  /** Tailwind classes for the initials fallback (defaults to primary). */
  fallbackClassName?: string;
  imgClassName?: string;
  title?: string;
}

/**
 * Shared R1 avatar. Renders the image when a valid URL is present and falls
 * back to initials the moment the URL is missing, invalid, or fails to load
 * (onError). Used across Settings, Profile, Navbar/Sidebar, Chat, Community,
 * dashboards and the leaderboard so avatar behavior is identical everywhere.
 */
export function UserAvatar({
  src,
  name,
  size = 'md',
  className,
  fallbackClassName,
  imgClassName,
  title,
}: UserAvatarProps) {
  const [failed, setFailed] = useState(false);
  const initials = (name || '?').slice(0, 2).toUpperCase();

  if (!src || failed) {
    return (
      <div
        title={title}
        aria-label={title || name}
        className={cn(
          'flex shrink-0 items-center justify-center bg-[var(--color-accent)] font-bold text-[var(--color-on-accent)] ring-1 ring-[var(--color-border)]',
          SIZE_CLASSES[size],
          fallbackClassName,
          className
        )}
      >
        {initials}
      </div>
    );
  }

  return (
    <Image
      src={src}
      alt={title || name}
      title={title}
      width={SIZE_PX[size]}
      height={SIZE_PX[size]}
      onError={() => setFailed(true)}
      loading="lazy"
      referrerPolicy="no-referrer"
      className={cn('shrink-0 object-cover', SIZE_CLASSES[size], imgClassName, className)}
    />
  );
}