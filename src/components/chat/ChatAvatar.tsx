'use client';

import { useState } from 'react';
import { cn } from '@/lib/utils';

export function getInitials(name?: string) {
  if (!name) return 'U';
  const parts = name.trim().split(/\s+/);
  if (parts.length >= 2) return `${parts[0][0]}${parts[1][0]}`.toUpperCase();
  return (name[0] || 'U').toUpperCase();
}

/**
 * Avatar for chat surfaces: renders the user's photo when an avatar URL is
 * available, otherwise falls back to a colored initials circle. If the image
 * fails to load it degrades back to initials instead of showing a broken icon.
 *
 * @param className sizing/rounding classes for the circle (e.g. "h-10 w-10 text-xs")
 */
export default function ChatAvatar({
  name,
  avatarUrl,
  className,
  online,
}: {
  name?: string;
  avatarUrl?: string;
  className?: string;
  online?: boolean;
}) {
  const [errored, setErrored] = useState(false);
  const showImage = !!avatarUrl && !errored;

  return (
    <div className="relative shrink-0">
      {showImage ? (
        <img
          src={avatarUrl}
          alt={name || 'avatar'}
          onError={() => setErrored(true)}
          className={cn('rounded-full object-cover', className)}
        />
      ) : (
        <div
          className={cn(
            'rounded-full bg-emerald-50 text-emerald-700 border border-emerald-200/80 font-semibold flex items-center justify-center select-none',
            'dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-900/70',
            className,
          )}
        >
          {getInitials(name)}
        </div>
      )}
      {online && (
        <span
          aria-label="Online"
          className="absolute bottom-0 right-0 block h-3 w-3 rounded-full bg-emerald-500 ring-2 ring-white dark:ring-slate-900"
        />
      )}
    </div>
  );
}
