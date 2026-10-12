// ─── R1 University: fonts ─────────────────────────────────────────────────────
// The project declared `Inter` and `Charter` in tailwind.config.js but never
// loaded them, so every screen was silently rendering an OS fallback. This is
// the first real font pipeline.
//
//   Inter            — Latin body UI. Neutral, institutional, matches the
//                      existing design language.
//   Noto Kufi Arabic — Arabic. Chosen over a decorative naskh face because it
//                      shares Inter's geometric, low-contrast skeleton, so the
//                      RTL build reads as the same product rather than a
//                      separate site. It also covers Arabic numerals and the
//                      Arabic punctuation the catalogue uses.
//   Charter          — the editorial serif for `.r1-display`, left to the OS
//                      stack because the existing design already assumes a
//                      locally available serif.
//
// `next/font` self-hosts the files, so there is no render-blocking request to
// a third party and no layout shift from a late font swap.

import { Inter, Noto_Kufi_Arabic } from 'next/font/google';

export const inter = Inter({
  subsets: ['latin'],
  display: 'swap',
  variable: '--font-inter',
  // Only Latin: Arabic text must fall through to the Arabic face rather than
  // being rendered by a Latin font that lacks the glyphs.
  preload: true,
});

export const notoKufiArabic = Noto_Kufi_Arabic({
  subsets: ['arabic'],
  display: 'swap',
  variable: '--font-arabic',
  preload: false,
});

/** Class list for `<html>`. */
export const fontVariables = `${inter.variable} ${notoKufiArabic.variable}`;

/**
 * The site font stack for one locale direction.
 *
 * Arabic comes first under `dir="rtl"` so Arabic glyphs resolve to Kufi and the
 * Latin fallbacks inside the same stack handle any embedded Latin (a formula, a
 * product name). Latin locales never reference the Arabic face at all.
 */
export const fontStackFor = (dir: 'ltr' | 'rtl'): string =>
  dir === 'rtl'
    ? 'var(--font-arabic), "Inter", system-ui, -apple-system, "Segoe UI", sans-serif'
    : '"Inter", system-ui, -apple-system, "Segoe UI", sans-serif';