'use client';

import React, { useEffect, useRef, useState } from 'react';
import { Loader2 } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { R1Error } from '@/components/r1/R1';
import { R1Textarea, R1Radio } from '@/components/r1/R1Forms';
import { fileReport } from '@/lib/community/api';
import { reportSchema } from '@/lib/community/types';

const REASONS = [
  'Harassment or disrespect',
  'Academic dishonesty (plagiarism)',
  'Misinformation in academic content',
  'Spam or advertising',
  'Inappropriate content',
  'Other',
];

interface ReportDialogProps {
  targetType: 'post' | 'comment';
  targetId: string;
  reporterId: string;
  onClose: () => void;
}

/**
 * Accessible report dialog (role=dialog, focus moved inside, Esc closes).
 * Persists through the `reports` table — no fake submissions.
 */
export default function ReportDialog({ targetType, targetId, reporterId, onClose }: ReportDialogProps) {
  const [reason, setReason] = useState(REASONS[0]);
  const [details, setDetails] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [done, setDone] = useState(false);
  const panelRef = useRef<HTMLDivElement>(null);

  const submit = async () => {
    const fullReason = details.trim() ? `${reason} — ${details.trim()}` : reason;
    const parsed = reportSchema.safeParse({ reason: fullReason });
    if (!parsed.success) {
      setError(parsed.error.issues[0]?.message || 'Please describe the issue.');
      return;
    }
    setBusy(true);
    setError('');
    try {
      await fileReport(reporterId, targetType, targetId, parsed.data.reason);
      setDone(true);
    } catch {
      setError('Could not submit the report. Please try again.');
    } finally {
      setBusy(false);
    }
  };

  // Move focus inside on open and return it on close, and listen for Escape
  // at the document level: the panel only receives key events while it (or a
  // descendant) is focused, and nothing is focused until this runs.
  const closeRef = useRef<HTMLButtonElement>(null);
  const restoreRef = useRef<HTMLElement | null>(null);
  useEffect(() => {
    restoreRef.current = document.activeElement as HTMLElement | null;
    closeRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        e.preventDefault();
        onClose();
      }
    };
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('keydown', onKey);
      restoreRef.current?.focus?.();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  return (
    <div
      className="fixed inset-0 z-50 flex items-end justify-center bg-[var(--color-background-scrim)] p-0 pb-[env(safe-area-inset-bottom)] sm:items-center sm:p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        ref={panelRef}
        role="dialog"
        aria-modal="true"
        aria-label={`Report this ${targetType}`}
        // The global `[role='dialog'] { max-height: 90dvh }` clips without
        // scrolling; max-h + overflow-y-auto makes the sheet scrollable so the
        // Submit button stays reachable above an open keyboard, and the
        // safe-area padding keeps it clear of the home indicator.
        className="max-h-[100dvh] w-full max-w-md overflow-y-auto overscroll-contain rounded-t-[var(--radius-container,12px)] border border-b-0 border-[var(--color-border)] bg-[var(--color-background-card)] p-5 pb-[calc(env(safe-area-inset-bottom)+1.25rem)] space-y-4 shadow-[var(--shadow-high)] sm:max-h-[90dvh] sm:rounded-[var(--radius-container,12px)] sm:border-b sm:pb-5"
        onClick={(e) => e.stopPropagation()}
      >
        <div>
          <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]">Moderation</p>
          <h2 className="r1-display mt-1 text-[22px] text-[var(--color-text-primary)]">
            Report this {targetType}
          </h2>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-xs text-[var(--color-text-secondary)]">
              Your report was submitted to the moderation team. Thank you for keeping the
              community academically honest.
            </p>
            <Button size="sm" className="text-xs font-semibold" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : (
          <>
            <fieldset className="space-y-1" disabled={busy}>
              <legend className="text-xs font-semibold text-[var(--color-text-primary)]">Reason</legend>
              {REASONS.map((r) => (
                // A bare 20px radio (globals.css pins radios to 1.25rem) inside
                // an inline <label> is a 20px-tall target. The label fills a
                // 44px row so a whole reason is one tap.
                <R1Radio
                  key={r}
                  name="report-reason"
                  value={r}
                  checked={reason === r}
                  onChange={() => setReason(r)}
                  label={r}
                  labelClassName="min-h-[44px] w-full rounded-[var(--radius-element,8px)] px-1.5 py-1.5 hover:bg-[var(--color-overlay-hover)]"
                />
              ))}
            </fieldset>
            <R1Textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional details for the moderators…"
              disabled={busy}
              aria-label="Additional details"
              className="max-h-[30dvh] text-xs"
            />
            {error && <R1Error message={error} />}
            {/* Pinned to the bottom of the sheet so it survives the keyboard. */}
            <div className="sticky -mx-5 -mb-5 mt-1 flex justify-end gap-2 border-t border-[var(--color-border)] bg-[var(--color-background-card)] px-5 py-3 sm:static sm:mx-0 sm:mb-0 sm:border-0 sm:bg-transparent sm:px-0 sm:py-0">
              <Button ref={closeRef} size="sm" variant="ghost" className="text-xs font-semibold" onClick={onClose} disabled={busy}>
                Cancel
              </Button>
              <Button size="sm" variant="destructive" className="text-xs font-semibold gap-1.5" onClick={submit} disabled={busy}>
                {busy && <Loader2 className="h-3.5 w-3.5 animate-spin" />} Submit report
              </Button>
            </div>
          </>
        )}
      </div>
    </div>
  );
}
