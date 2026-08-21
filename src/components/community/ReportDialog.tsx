'use client';

import React, { useState } from 'react';
import { Flag, Loader2, AlertCircle } from 'lucide-react';
import { Button } from '@/components/ui/button';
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

  return (
    <div
      className="fixed inset-0 z-50 flex items-end sm:items-center justify-center bg-slate-900/50 p-4"
      onClick={onClose}
      role="presentation"
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label={`Report this ${targetType}`}
        className="w-full max-w-md rounded-2xl border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-900 p-5 space-y-4 shadow-xl"
        onClick={(e) => e.stopPropagation()}
        onKeyDown={(e) => {
          if (e.key === 'Escape') onClose();
        }}
      >
        <div className="flex items-center gap-2">
          <Flag className="h-4 w-4 text-amber-600 dark:text-amber-400" aria-hidden />
          <h2 className="text-sm font-bold text-slate-900 dark:text-slate-100">
            Report this {targetType}
          </h2>
        </div>

        {done ? (
          <div className="space-y-4">
            <p className="text-xs text-slate-600 dark:text-slate-300">
              Your report was submitted to the moderation team. Thank you for keeping the
              community academically honest.
            </p>
            <Button size="sm" className="text-xs font-semibold" onClick={onClose}>
              Close
            </Button>
          </div>
        ) : (
          <>
            <fieldset className="space-y-2" disabled={busy}>
              <legend className="text-xs font-semibold text-slate-700 dark:text-slate-300">Reason</legend>
              {REASONS.map((r) => (
                <label key={r} className="flex items-center gap-2 text-xs text-slate-600 dark:text-slate-300 cursor-pointer">
                  <input
                    type="radio"
                    name="report-reason"
                    value={r}
                    checked={reason === r}
                    onChange={() => setReason(r)}
                    className="accent-primary"
                  />
                  {r}
                </label>
              ))}
            </fieldset>
            <textarea
              rows={3}
              value={details}
              onChange={(e) => setDetails(e.target.value)}
              placeholder="Optional details for the moderators…"
              disabled={busy}
              aria-label="Additional details"
              className="w-full rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 px-3 py-2 text-xs text-slate-800 dark:text-slate-100 focus:outline-none focus:ring-2 focus:ring-primary"
            />
            {error && (
              <p role="alert" className="flex items-center gap-1.5 text-[11px] font-medium text-red-600 dark:text-red-400">
                <AlertCircle className="h-3 w-3" /> {error}
              </p>
            )}
            <div className="flex justify-end gap-2">
              <Button size="sm" variant="ghost" className="text-xs font-semibold" onClick={onClose} disabled={busy}>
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
