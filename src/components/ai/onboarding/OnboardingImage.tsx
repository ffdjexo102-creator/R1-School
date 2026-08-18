'use client';

import { useState } from 'react';
import { ImageOff } from 'lucide-react';

interface OnboardingImageProps {
  src: string;
  alt: string;
  className?: string;
}

/**
 * Responsive instructional visual for an onboarding step.
 * - fixed 16:9 aspect wrapper → no layout shift
 * - lazy loading + graceful fallback when the asset is missing
 * - rounded container consistent with the R1 University UI
 */
export function OnboardingImage({ src, alt, className }: OnboardingImageProps) {
  const [failed, setFailed] = useState(false);

  return (
    <div className={`relative aspect-video w-full overflow-hidden rounded-2xl border border-slate-200 dark:border-slate-800 bg-slate-100 dark:bg-slate-900 ${className ?? ''}`}>
      {failed ? (
        <div className="flex h-full w-full items-center justify-center gap-2 text-xs text-slate-400 dark:text-slate-500">
          <ImageOff className="h-4 w-4" />
          <span>Visual unavailable</span>
        </div>
      ) : (
        <img
          src={src}
          alt={alt}
          loading="lazy"
          onError={() => setFailed(true)}
          className="h-full w-full object-cover"
        />
      )}
    </div>
  );
}