'use client';

import * as React from 'react';
import { AlertTriangle, CheckCircle2, Info, X } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

/**
 * Accessible native dialog shell for labs. Focus moves into the dialog on
 * open, Escape closes, focus returns to the invoker. Replaces bespoke
 * modal implementations in ported labs.
 */
export function LabDialog({
  title,
  description,
  onClose,
  children,
  wide,
}: {
  title: string;
  description?: string;
  onClose: () => void;
  children: React.ReactNode;
  wide?: boolean;
}) {
  const panelRef = React.useRef<HTMLDivElement>(null);
  const invokerRef = React.useRef<Element | null>(null);

  React.useEffect(() => {
    invokerRef.current = document.activeElement;
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      (invokerRef.current as HTMLElement | null)?.focus?.();
    };
  }, [onClose]);

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/50 p-4"
      onMouseDown={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <Card
        ref={panelRef as React.RefObject<HTMLDivElement>}
        role="dialog"
        aria-modal="true"
        aria-label={title}
        tabIndex={-1}
        className={cn('max-h-[85dvh] w-full overflow-y-auto rounded-lg shadow-none outline-none', wide ? 'max-w-3xl' : 'max-w-lg')}
      >
        <CardHeader className="flex flex-row items-start justify-between gap-3 space-y-0">
          <div>
            <p className="r1-kicker text-[var(--color-text-disabled)]">R1 University · Laboratory</p>
            <CardTitle className="r1-display mt-1 text-[22px] font-normal">{title}</CardTitle>
            {description && <CardDescription className="mt-1 text-xs">{description}</CardDescription>}
          </div>
          <Button variant="ghost" size="icon" onClick={onClose} aria-label="Close dialog">
            <X className="h-4 w-4" aria-hidden />
          </Button>
        </CardHeader>
        <CardContent>{children}</CardContent>
      </Card>
    </div>
  );
}

const noticeTone = {
  info: { icon: Info, cls: 'border-[var(--color-border)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)]' },
  success: { icon: CheckCircle2, cls: 'border-[var(--color-border-success)] bg-[var(--color-success-muted)] text-[var(--color-on-success-muted)]' },
  error: { icon: AlertTriangle, cls: 'border-[var(--color-border-error)] bg-[var(--color-error-muted)] text-[var(--color-on-error-muted)]' },
} as const;

/** Native inline notice / error / success state for labs. */
export function LabNotice({
  tone = 'info',
  children,
}: {
  tone?: keyof typeof noticeTone;
  children: React.ReactNode;
}) {
  const { icon: Icon, cls } = noticeTone[tone];
  return (
    <div role={tone === 'error' ? 'alert' : 'status'} className={cn('flex items-start gap-2 rounded-lg border px-3 py-2 text-[13px]', cls)}>
      <Icon className="mt-0.5 h-4 w-4 shrink-0" aria-hidden />
      <div className="min-w-0">{children}</div>
    </div>
  );
}

/** Native empty state for labs. */
export function LabEmpty({
  title,
  hint,
  action,
}: {
  title: string;
  hint?: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-[var(--radius-element,8px)] border border-dashed border-[var(--color-border-control)] px-4 py-8 text-center">
      <p className="text-[13px] font-semibold text-[var(--color-text-primary)]">{title}</p>
      {hint && <p className="max-w-sm text-[12px] text-[var(--color-text-secondary)]">{hint}</p>}
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}
