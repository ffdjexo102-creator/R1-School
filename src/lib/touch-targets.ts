// ─── R1 University: touch-target helpers ────────────────────────────────────
// Shared recipes for the one mobile problem the global stylesheet cannot solve.
//
// `globals.css` already raises the HEIGHT of block-level buttons, links and
// inputs to 44px below 768px (see the `@media (max-width: 767px)` block). Two
// gaps remain, and this module names the fix for both so every page stops
// re-deriving it:
//
//   1. WIDTH is never raised. An icon button styled `p-1` around a 16px icon is
//      24px wide — the height bump turns it into a 24×44 sliver, which is worse
//      than a small square because it looks like a tall target but is not.
//   2. `min-height` does not apply to INLINE boxes, `<label>` elements, or
//      `input[type=checkbox|radio]` (globals.css pins those to 20px). A link
//      or a label that *looks* like a control silently keeps a ~16–18px target.
//
// `iconTapTarget` is the agreed spelling for an icon-only button: it keeps the
// existing icon size and padding (so desktop density is untouched) and adds
// the 44px minimum on both axes. Use `min-h-11 min-w-11` shorthands only when
// you also want the visual box to grow; prefer the constant so the intent is
// obvious and greppable.

/**
 * Class recipe for an icon-only button so its hit box is at least 44×44 on
 * touch without changing its visual size on desktop. Pass the button's own
 * visual classes (size, rounding, colour) as the argument.
 *
 * Example:
 *   <button className={iconTapTarget('rounded p-1 text-slate-400 hover:text-red-500')}>
 */
export function iconTapTarget(...classes: string[]): string {
  return ['min-h-[44px] min-w-[44px] inline-flex items-center justify-center', ...classes].join(' ');
}

/**
 * Class recipe for a control whose tap target is a wrapper (a `<label>`, an
 * inline anchor, or a checkbox cell). The 44px lives on the wrapper because
 * neither the global rule nor `min-h` reaches these boxes.
 */
export function labelTapTarget(...classes: string[]): string {
  return ['min-h-[44px] inline-flex items-center', ...classes].join(' ');
}

/** Tailwind classes for `overflow-wrap: anywhere` on user-supplied prose. */
export const WRAP_ANYWHERE = 'break-words [overflow-wrap:anywhere]';