'use client';

import React from 'react';
import { getCachedCommunityImageUrl } from '@/lib/supabase/social';

/**
 * Renders a post/paper image. Accepts data:/blob:/https sources directly;
 * bare Supabase storage paths are resolved to cached signed URLs (one
 * round trip per path per session). Falls back to a skeleton while signing.
 */
export default function CommunityImage({ src, alt }: { src: string; alt: string }) {
  const direct = src.startsWith('data:') || src.startsWith('blob:') || src.startsWith('http');
  const [resolved, setResolved] = React.useState(direct ? src : '');

  React.useEffect(() => {
    if (direct || !src) return;
    let cancelled = false;
    setResolved('');
    getCachedCommunityImageUrl(src)
      .then((u) => !cancelled && setResolved(u))
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [src, direct]);

  if (!resolved) {
    return (
      <div
        className="w-full h-40 rounded-[var(--radius-element,8px)] bg-[var(--color-background-surface)] animate-pulse"
        aria-hidden
        role="presentation"
      />
    );
  }
  return (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      src={resolved}
      alt={alt}
      loading="lazy"
      className="w-full max-h-96 object-cover rounded-[var(--radius-element,8px)] border border-[var(--color-border)]"
    />
  );
}
