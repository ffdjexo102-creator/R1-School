'use client';

import { useEffect } from 'react';
import Link from 'next/link';
import { Button, buttonVariants } from '@/components/ui/button';

export default function Error({
  error,
  reset,
}: {
  error: Error & { digest?: string };
  reset: () => void;
}) {
  useEffect(() => {
    console.error('[r1-destruction-lab]', error);
  }, [error]);

  return (
    <div className="mx-auto flex min-h-[60dvh] w-full max-w-6xl items-center justify-center p-6">
      <div className="w-full max-w-md">
        <p className="r1-kicker text-[var(--color-text-disabled)]">R1 University · Laboratory</p>
        <h1 className="r1-display mt-2 text-[30px] font-normal leading-[1.15] text-[var(--color-text-primary)]">
          Destruction Lab failed to load
        </h1>
        <p className="mt-3 max-w-2xl text-[13.5px] leading-relaxed text-[var(--color-text-secondary)]">
          The 3D viewport needs WebGL2 and could not start. Try a modern
          desktop browser — scene authoring is not supported on all devices.
        </p>
        <div className="mt-4 space-y-[3px]" aria-hidden="true">
          <div className="r1-rule" />
          <div className="r1-rule-sub" />
        </div>
        <div className="mt-5 flex gap-2">
          <Button onClick={() => reset()}>Try again</Button>
          <Link href="/lab" className={buttonVariants({ variant: 'secondary' })}>
            Back to labs
          </Link>
        </div>
      </div>
    </div>
  );
}
