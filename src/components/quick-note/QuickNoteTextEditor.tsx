'use client';

/**
 * R1 University — Quick Note text editor.
 *
 * Reuses the R1Textarea control language. Multiline, native caret/selection,
 * dir="auto" for multilingual notes. The caret-anchored ref lives in the
 * provider so symbol keyboards can insert at the cursor.
 */

import { R1Textarea } from '@/components/r1/R1Forms';
import { useQuickNote } from '@/context/QuickNoteContext';

export function QuickNoteTextEditor() {
  const { text, setText, editorRef } = useQuickNote();

  return (
    <R1Textarea
      // Callback wrapper: the context holds RefObject<HTMLTextAreaElement | null>,
      // which the production type-checker (stricter RefObject variance) rejects
      // as a direct ref prop. This keeps caret access without changing the API.
      ref={(el) => {
        editorRef.current = el;
      }}
      value={text}
      onChange={(e) => setText(e.target.value)}
      placeholder="Type a note… use Math mode for symbols and preview."
      aria-label="Quick Note text"
      dir="auto"
      rows={8}
      data-testid="quick-note-textarea"
      className="min-h-[160px] flex-1 resize-none border-slate-200 bg-white dark:border-slate-700 dark:bg-slate-900"
    />
  );
}
