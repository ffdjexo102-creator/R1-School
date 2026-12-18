'use client';

import { useEffect, useCallback } from 'react';
import { X } from 'lucide-react';

/**
 * Fullscreen image viewer (lightbox). Click an image → it opens maximized on
 * a dark overlay; close via the X button, the backdrop, or the Escape key.
 * While open, body scrolling is locked.
 */
export default function Lightbox({
  src,
  alt,
  onClose,
}: {
  src: string | null;
  alt?: string;
  onClose: () => void;
}) {
  const handleKey = useCallback(
    (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    },
    [onClose],
  );

  useEffect(() => {
    if (!src) return;
    document.addEventListener('keydown', handleKey);
    const prev = document.body.style.overflow;
    document.body.style.overflow = 'hidden';
    return () => {
      document.removeEventListener('keydown', handleKey);
      document.body.style.overflow = prev;
    };
  }, [src, handleKey]);

  if (!src) return null;

  return (
    <div
      className="fixed inset-0 z-[100] flex items-center justify-center bg-[var(--color-overlay)] p-4 backdrop-blur-sm"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-label={alt || 'Maximized image'}
    >
      <button
        type="button"
        onClick={onClose}
        className="absolute end-4 top-4 flex h-10 w-10 items-center justify-center rounded-[var(--radius-full,9999px)] border border-[var(--color-border)] bg-[var(--color-background-popover)] text-[var(--color-text-primary)] shadow-[var(--shadow-med)] transition-colors hover:bg-[var(--color-overlay-hover)]"
        title="Close (Esc)"
        aria-label="Close"
      >
        <X className="h-5 w-5" />
      </button>
      {/* eslint-disable-next-line @next/next/no-img-element */}
      <img
        src={src}
        alt={alt || 'Maximized image'}
        onClick={(e) => e.stopPropagation()}
        className="max-h-[92vh] max-w-[92vw] rounded-[var(--radius-container,12px)] object-contain shadow-[var(--shadow-high)]"
      />
    </div>
  );
}