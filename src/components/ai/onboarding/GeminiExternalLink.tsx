'use client';

import { GEMINI_API_KEYS_URL } from '@/lib/ai/gemini';
import { cn } from '@/lib/utils';

interface GeminiExternalLinkProps {
  children: React.ReactNode;
  className?: string;
}

export function GeminiExternalLink({ children, className }: GeminiExternalLinkProps) {
  return (
    <a
      href={GEMINI_API_KEYS_URL}
      target="_blank"
      rel="noopener noreferrer"
      className={cn('inline-flex items-center justify-center gap-2', className)}
    >
      {children}
    </a>
  );
}


