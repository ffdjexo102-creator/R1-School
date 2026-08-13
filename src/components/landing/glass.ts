/**
 * Shared Liquid Glass design tokens for the cinematic landing page.
 * Refined translucent surfaces: soft frost, hairline border, internal
 * highlight, restrained depth — never loud blocks of blur.
 *
 * NOTE: deliberately NO backdrop-filter. The intro timelines (GSAP) and the
 * pointer interactions (tilt / parallax / magnet) transform these surfaces
 * every frame; any backdrop blur forces the browser to re-rasterize the
 * region behind them per frame, which is the source of landing jank.
 * The static dark background makes the frosted look read identically via
 * layered translucency + inner highlight.
 */
export const glassSurface =
  'rounded-2xl border border-white/[0.14] bg-white/[0.07] ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_20px_50px_-20px_rgba(0,0,0,0.8)]';

export const glassSurfaceSoft =
  'rounded-xl border border-white/[0.12] bg-white/[0.06] ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.08),0_10px_30px_-15px_rgba(0,0,0,0.7)]';

export const glassTextPanel =
  'rounded-3xl border border-white/[0.1] bg-white/[0.08] ' +
  'shadow-[inset_0_1px_0_rgba(255,255,255,0.10),0_30px_80px_-30px_rgba(0,0,0,0.9)] ' +
  'p-8 md:p-10';

export const btnPrimary =
  'inline-flex items-center justify-center gap-2 rounded-full bg-white px-7 py-3 text-sm font-semibold text-slate-950 ' +
  'shadow-[0_10px_30px_-10px_rgba(255,255,255,0.4)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-slate-100 ' +
  'hover:shadow-[0_18px_44px_-14px_rgba(147,197,253,0.55)] active:translate-y-0 active:scale-[0.98]';

export const btnGhost =
  'inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.09] ' +
  'px-7 py-3 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/[0.13] ' +
  'active:translate-y-0 active:scale-[0.98]';

export const btnPrimarySm =
  'inline-flex items-center justify-center gap-2 rounded-full bg-white px-5 py-2 text-sm font-semibold text-slate-950 ' +
  'shadow-[0_8px_24px_-10px_rgba(255,255,255,0.4)] transition-all duration-300 hover:-translate-y-0.5 hover:bg-slate-100 ' +
  'hover:shadow-[0_16px_40px_-12px_rgba(147,197,253,0.55)] active:translate-y-0 active:scale-[0.98]';

export const btnGhostSm =
  'inline-flex items-center justify-center gap-2 rounded-full border border-white/20 bg-white/[0.09] ' +
  'px-5 py-2 text-sm font-semibold text-white transition-all duration-300 hover:-translate-y-0.5 hover:border-white/40 hover:bg-white/[0.13] ' +
  'active:translate-y-0 active:scale-[0.98]';

/* ── Auth screens ─────────────────────────────────────────────────────── */

export const inputGlass =
  'h-12 rounded-xl border-white/10 bg-white/[0.05] text-white placeholder:text-white/30 ' +
  'focus-visible:border-transparent focus-visible:ring-2 focus-visible:ring-blue-400/40';

export const selectGlass =
  'h-11 w-full rounded-xl border border-white/10 bg-white/[0.05] text-sm text-white ' +
  'hover:bg-white/[0.1] focus-within:border-transparent focus-within:ring-2 focus-within:ring-blue-400/40 ' +
  'dark:border-white/10 dark:bg-white/[0.05] dark:text-white';

export const btnSocial =
  'flex h-12 items-center justify-center gap-2 rounded-full border border-white/15 bg-white/[0.09] ' +
  'text-sm font-semibold text-white transition-colors hover:border-white/30 hover:bg-white/[0.13]';

export const alertError =
  'flex items-center gap-2.5 rounded-xl border border-red-500/25 bg-red-500/10 p-4 text-xs text-red-200';

export const alertSuccess =
  'flex items-center gap-2.5 rounded-xl border border-emerald-500/25 bg-emerald-500/10 p-4 text-xs text-emerald-200';