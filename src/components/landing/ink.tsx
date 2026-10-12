/**
 * R1 Ink — shared class tokens for the landing + authentication surfaces.
 *
 * One visual language: ink plates with hairline borders, mono micro-labels,
 * serif display headlines and a single ember accent. Nothing here uses blur
 * or translucency-as-decoration: surfaces are opaque ink, depth comes from
 * rules, spacing and the paper previews laid on top of them.
 *
 * Replaces the retired Liquid Glass token module (`glass.ts`).
 */

/* ── Surfaces ─────────────────────────────────────────────────────────── */

/** Flat ink plate with a hairline border — the default container. */
export const inkPlate = 'ink-plate rounded-lg';

/** Raised ink plate: a touch lighter on top, deep drop shadow underneath. */
export const inkPlateRaised = 'ink-plate-raised rounded-xl';

/** A section wrapper on the landing stage. */
export const inkSection = 'ink-section relative';

/* ── Type ─────────────────────────────────────────────────────────────── */

/** Mono micro-label used above every headline. */
export const inkKicker = 'ink-kicker';

/** Editorial display headline. */
export const inkDisplay = 'ink-display';

/** Secondary copy on ink. */
export const inkLede = 'text-[15px] leading-relaxed text-bone-2';

/* ── Buttons ──────────────────────────────────────────────────────────── */

const btnBase =
  'ink-magnetic inline-flex select-none items-center justify-center gap-2 rounded-full text-[13px] font-semibold tracking-tight transition-colors duration-200 disabled:pointer-events-none disabled:opacity-50';

/** Ember filled CTA — the only saturated button in the system. */
export const btnInkPrimary = `${btnBase} bg-ember px-6 py-3 text-ink-0 shadow-[0_18px_40px_-22px_rgba(242,100,48,0.9)] hover:bg-ember-2`;

/** Hairline outline CTA on ink. */
export const btnInkGhost = `${btnBase} border border-bone-4 px-6 py-3 text-bone hover:border-bone-2 hover:bg-bone/[0.06]`;

/** Compact primary for the navbar. */
export const btnInkPrimarySm = `${btnBase} bg-ember px-4 py-2 text-[12.5px] text-ink-0 hover:bg-ember-2`;

/** Compact ghost for the navbar. */
export const btnInkGhostSm = `${btnBase} border border-bone-4 px-4 py-2 text-[12.5px] text-bone hover:border-bone-2 hover:bg-bone/[0.06]`;

/** Bare link-style action with the drawn underline. */
export const linkInk = 'ink-underline inline-flex items-center gap-1.5 text-[13px] font-semibold text-bone';

/* ── Form controls (authentication) ───────────────────────────────────── */

const fieldBase =
  'w-full rounded-lg border bg-ink-050 px-3.5 text-[14px] text-bone placeholder:text-bone-3 transition-colors duration-200 focus:outline-none focus:ring-2 focus:ring-ember/50 focus:border-transparent';

export const inputInk = `${fieldBase} h-12 border-bone-4 hover:border-bone-3`;

export const selectInk =
  'h-12 border-bone-4 hover:border-bone-2 hover:bg-ink-100 dark:border-bone-4 dark:bg-ink-050 dark:text-bone dark:hover:bg-ink-100';

export const btnSocial =
  'flex h-12 items-center justify-center gap-2.5 rounded-full border border-bone-4 bg-ink-050 text-[13px] font-semibold text-bone transition-colors duration-200 hover:border-bone-2 hover:bg-ink-100';

/* ── Alerts ───────────────────────────────────────────────────────────── */

export const alertError =
  'flex items-center gap-2.5 rounded-lg border border-red-500/35 bg-red-500/10 px-4 py-3 text-xs text-red-200';

export const alertSuccess =
  'flex items-center gap-2.5 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs text-emerald-200';

/* ── Structure helpers ────────────────────────────────────────────────── */

/** Hairline rule with generous margin. */
export const inkRule = 'ink-rule w-full';

/** The heavy + hairline register pair that closes a header. */
export const inkRegister = (
  <>
    <div className="ink-rule-strong" />
    <div className="ink-rule mt-[3px]" />
  </>
);

/** Index numerals in the margin (01 / 02 / …). */
export const inkIndex = 'ink-mono text-[11px] text-bone-4';
