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

/** Flat Astryx surface container. */
export const inkPlate = 'rounded-[var(--radius-container,12px)] border border-[var(--color-border)] bg-[var(--color-background-card)]';

/** Raised Astryx card surface. */
export const inkPlateRaised = 'rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-card)] shadow-[var(--shadow-med)]';

/** A section wrapper on the landing stage. */
export const inkSection = 'ink-section relative';

/* ── Type ─────────────────────────────────────────────────────────────── */

export const inkKicker = 'text-[11px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]';

export const inkDisplay = 'font-sans font-semibold tracking-[-0.025em] leading-[1.08]';

export const inkLede = 'text-[15px] leading-relaxed text-[var(--color-text-secondary)]';

/* ── Buttons ──────────────────────────────────────────────────────────── */

const btnBase =
  'inline-flex select-none items-center justify-center gap-2 rounded-[var(--radius-element,8px)] text-[13px] font-semibold tracking-tight transition-[background-color,border-color,color,transform] duration-[var(--duration-fast,140ms)] active:scale-[0.985] disabled:pointer-events-none disabled:opacity-50 focus-visible:outline-2 focus-visible:outline-[var(--color-accent)] focus-visible:outline-offset-2';

export const btnInkPrimary = `${btnBase} bg-[var(--color-accent)] px-6 py-3 text-[var(--color-on-accent)] shadow-[var(--shadow-low)] hover:brightness-110`;

export const btnInkGhost = `${btnBase} border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-6 py-3 text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)] hover:border-[var(--color-border-emphasized)]`;

export const btnInkPrimarySm = `${btnBase} bg-[var(--color-accent)] px-4 py-2 text-[12.5px] text-[var(--color-on-accent)] hover:brightness-110`;

export const btnInkGhostSm = `${btnBase} border border-[var(--color-border-control)] bg-[var(--color-background-surface)] px-4 py-2 text-[12.5px] text-[var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]`;

export const linkInk = 'inline-flex items-center gap-1.5 text-[13px] font-semibold text-[var(--color-text-accent)] hover:underline underline-offset-4';

/* ── Form controls (authentication) ───────────────────────────────────── */

const fieldBase =
  'w-full rounded-[var(--radius-element,8px)] border bg-[var(--color-background-surface)] px-3.5 text-[14px] text-[var(--color-text-primary)] placeholder:text-[var(--color-text-disabled)] transition-colors duration-[var(--duration-fast,140ms)] focus:outline-none focus:border-[var(--color-accent)] focus:shadow-[var(--shadow-inset-selected)]';

export const inputInk = `${fieldBase} h-11 border-[var(--color-border-control)] hover:border-[var(--color-border-emphasized)]`;

export const selectInk =
  'h-11 border-[var(--color-border-control)] bg-[var(--color-background-surface)] text-[var(--color-text-primary)] hover:border-[var(--color-border-emphasized)]';

export const btnSocial =
  'flex h-11 items-center justify-center gap-2.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-surface)] text-[13px] font-semibold text-[var(--color-text-primary)] transition-colors duration-[var(--duration-fast,140ms)] hover:bg-[var(--color-overlay-hover)]';

/* ── Alerts ───────────────────────────────────────────────────────────── */

export const alertError =
  'flex items-center gap-2.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border-error)] bg-[var(--color-error-muted)] px-4 py-3 text-xs font-medium text-[var(--color-on-error-muted)]';

export const alertSuccess =
  'flex items-center gap-2.5 rounded-[var(--radius-element,8px)] border border-[var(--color-border-success)] bg-[var(--color-success-muted)] px-4 py-3 text-xs font-medium text-[var(--color-on-success-muted)]';

/* ── Structure helpers ────────────────────────────────────────────────── */

export const inkRule = 'h-px w-full bg-[var(--color-border)]';

export const inkRegister = (
  <>
    <div className="h-[2px] w-full bg-[var(--color-border-emphasized)]" />
    <div className="mt-[3px] h-px w-full bg-[var(--color-border)]" />
  </>
);

export const inkIndex = 'font-mono text-[11px] text-[var(--color-text-disabled)]';
