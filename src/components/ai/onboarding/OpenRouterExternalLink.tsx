'use client';

import { OPENROUTER_API_KEYS_URL } from '@/lib/ai/onboarding';
import { cn } from '@/lib/utils';

interface OpenRouterExternalLinkProps {
  children: React.ReactNode;
  className?: string;
}

/**
 * Safe external link to the OpenRouter API Keys destination. The URL is
 * centralized (OPENROUTER_API_KEYS_URL) and the link always opens in a new tab
 * with noopener+noreferrer so the opener window is never reachable from
 * OpenRouter's page.
 */
export function OpenRouterExternalLink({ children, className }: OpenRouterExternalLinkProps) {
  return (
    <a
      href={OPENROUTER_API_KEYS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('inline-flex items-center justify-center gap-2', className)}
    >
      {children}
    </a>
  );
}