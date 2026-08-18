'use client';

import { NVIDIA_API_KEYS_URL } from '@/lib/ai/onboarding';
import { cn } from '@/lib/utils';

interface NvidiaExternalLinkProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Safe external link to the NVIDIA API Keys destination. The URL is
 * centralized (NVIDIA_API_KEYS_URL) and the link always opens in a new tab
 * with noopener+noreferrer so the opener window is never reachable from
 * NVIDIA's page.
 */
export function NvidiaExternalLink({ children, className }: NvidiaExternalLinkProps) {
  return (
    <a
      href={NVIDIA_API_KEYS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('inline-flex items-center justify-center gap-2', className)}
    >
      {children}
    </a>
  );
}