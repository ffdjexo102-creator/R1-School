// Direction detection for multilingual R1 University (en / ar / fr)
// Content-level RTL/LTR — the app shell stays LTR; only generated lesson content
// and assistant/chat messages switch per-message.

const ARABIC_RE = /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF\uFB50-\uFDFF\uFE70-\uFEFF]/;

/**
 * True if text contains any Arabic-script character.
 * Used for per-content direction detection when no explicit language is available
 * (AI assistant messages, chat bubbles, lesson sections without lang flag).
 */
export function containsArabic(text: string): boolean {
  return ARABIC_RE.test(text);
}

/**
 * True for RTL languages. Currently only Arabic requires RTL in R1.
 */
export function isRtlLanguage(lang: string | null | undefined): boolean {
  if (!lang) return false;
  return lang.trim().toLowerCase().startsWith('ar');
}

/**
 * Detects the appropriate `dir` for a block of content.
 * - If an explicit language is supplied (e.g. AiLesson.language), that wins.
 * - Otherwise, auto-detect via Arabic script presence.
 * - Falls back to 'ltr' for English/French and for empty content.
 * We intentionally do NOT set the whole app to RTL — this runs at content/message level.
 */
export function detectContentDir(
  content: string,
  explicitLanguage?: string | null,
): 'rtl' | 'ltr' {
  if (isRtlLanguage(explicitLanguage)) return 'rtl';
  if (explicitLanguage && !isRtlLanguage(explicitLanguage)) return 'ltr';
  return containsArabic(content) ? 'rtl' : 'ltr';
}

/**
 * Convenience: returns dir and helpers for rendering.
 */
export function getDirAttributes(
  content: string,
  explicitLanguage?: string | null,
): { dir: 'rtl' | 'ltr'; isRtl: boolean } {
  const dir = detectContentDir(content, explicitLanguage);
  return { dir, isRtl: dir === 'rtl' };
}
