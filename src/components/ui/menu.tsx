'use client';

// ─── R1 University: Menu ─────────────────────────────────────────────────────
// One dropdown for the whole application.
//
// This exists because the codebase had nineteen menu-like surfaces and almost
// none of them shared a behaviour. The worst offenders were the Header account
// menu (no outside-click, no Escape, no ARIA) and the presentations `Menu`
// (no portal, so it clipped inside any scrolling ancestor; no roving focus; no
// RTL). Both are replaced by this.
//
// What it guarantees, because these are the things the ad-hoc versions missed:
//
//   • Portalled to <body>, so it is never clipped by an `overflow: hidden`
//     ancestor — the Studio canvas has several.
//   • Flips up and clamps to the viewport when there is no room below.
//   • Aligns to the INLINE start, so it opens from the correct side in RTL.
//   • Full keyboard support: ↑ ↓ Home End to move, Enter/Space to activate,
//     Escape to close — and focus returns to the trigger on close.
//   • `aria-expanded` / `aria-haspopup` / `aria-controls` on the trigger, and
//     real `role="menu"` / `role="menuitem"` on the contents.

import React, { useCallback, useEffect, useId, useLayoutEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import { useDismiss } from '@/lib/hooks/useDismiss';
import { cn } from '@/lib/utils';

export type MenuAlign = 'start' | 'end';

export interface MenuProps {
  /** Accessible name of the menu. */
  label: string;
  /** Renders inside; receives a closer so items can dismiss on activation. */
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  trigger: React.ReactNode;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  align?: MenuAlign;
  width?: string;
  /** Sizing for the trigger. Defaults to a 32px square for icon-only triggers. */
  triggerClassName?: string;
  className?: string;
}

interface Position {
  top: number;
  left: number;
  maxHeight: number;
  placement: 'bottom' | 'top';
}

const MARGIN = 8;
const VIEWPORT_PAD = 12;

export function Menu({
  label,
  children,
  trigger,
  open,
  onOpenChange,
  align = 'start',
  width = 'w-56',
  triggerClassName,
  className,
}: MenuProps) {
  const triggerRef = useRef<HTMLDivElement | null>(null);
  // The wrapper div is not focusable, so focus restoration needs the button itself.
  const buttonRef = useRef<HTMLButtonElement | null>(null);
  const panelRef = useRef<HTMLDivElement | null>(null);
  const [position, setPosition] = useState<Position | null>(null);
  const menuId = useId();
  const close = useCallback(() => onOpenChange(false), [onOpenChange]);

  // Both refs, because the panel is portalled: focusing an item fires focusin
  // on a node the trigger does not contain, and treating that as an outside
  // press would close the menu the moment it opened.
  useDismiss([triggerRef, panelRef], close, open);

  // Escape, wherever focus happens to be.
  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      e.preventDefault();
      e.stopPropagation();
      onOpenChange(false);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onOpenChange]);

  // Measure after paint so the panel never flashes at the wrong place, then
  // position it against the trigger and the viewport.
  useLayoutEffect(() => {
    if (!open) {
      setPosition(null);
      return;
    }
    const compute = () => {
      const triggerEl = triggerRef.current;
      if (!triggerEl) return;
      const rect = triggerEl.getBoundingClientRect();
      const vw = window.innerWidth;
      const vh = window.innerHeight;

      const panelWidth = panelRef.current?.offsetWidth ?? 224;
      // Try below the trigger; if that cannot fit a usable panel, flip above.
      const spaceBelow = vh - rect.bottom - MARGIN - VIEWPORT_PAD;
      const spaceAbove = rect.top - MARGIN - VIEWPORT_PAD;
      const placement: 'bottom' | 'top' = spaceBelow < 160 && spaceAbove > spaceBelow ? 'top' : 'bottom';
      // Only the side the panel actually opens on bounds it: a tall menu that
      // drops downward must not be clamped by empty space above the trigger.
      const available = placement === 'top' ? spaceAbove : spaceBelow;
      const maxHeight = Math.max(120, Math.min(available, vh - 2 * VIEWPORT_PAD));
      // scrollHeight is the content height even while maxHeight is applied, so a
      // short menu flips flush against the trigger instead of floating off it.
      const natural = panelRef.current?.scrollHeight ?? 0;
      const height = natural > 0 ? Math.min(natural, maxHeight) : maxHeight;

      // `start` means the inline start, so the anchor flips with the document
      // direction rather than being hardcoded to a physical edge.
      const inlineIsRtl = typeof document !== 'undefined' && document.documentElement.dir === 'rtl';
      const flip = align === 'end' ? !inlineIsRtl : inlineIsRtl;
      let left = flip ? rect.right - panelWidth : rect.left;
      left = Math.max(VIEWPORT_PAD, Math.min(left, vw - panelWidth - VIEWPORT_PAD));

      setPosition({
        top: placement === 'top' ? rect.top - height - MARGIN : rect.bottom + 4,
        left,
        maxHeight,
        placement,
      });
    };
    compute();
    // Re-measure on anything that can move or resize the trigger.
    window.addEventListener('resize', compute);
    window.addEventListener('scroll', compute, true);
    return () => {
      window.removeEventListener('resize', compute);
      window.removeEventListener('scroll', compute, true);
    };
  }, [open, align]);

  // Return focus to the trigger once the close has actually rendered. Doing it in
  // an effect (rather than inside the key handler) guarantees the focus lands
  // after the unmount instead of being wiped by the resulting blur.
  const wasOpen = useRef(false);
  useEffect(() => {
    if (wasOpen.current && !open) buttonRef.current?.focus();
    wasOpen.current = open;
  }, [open]);

  // Focus the first item when the menu opens, so a keyboard user lands inside.
  useEffect(() => {
    if (!open) return;
    const first = panelRef.current?.querySelector<HTMLElement>('[role="menuitem"]:not([disabled])');
    first?.focus();
  }, [open]);

  const onPanelKeyDown = (e: React.KeyboardEvent<HTMLDivElement>) => {
    if (!['ArrowDown', 'ArrowUp', 'Home', 'End'].includes(e.key)) return;
    const items = Array.from(
      panelRef.current?.querySelectorAll<HTMLElement>('[role="menuitem"]:not([disabled])') ?? [],
    );
    if (items.length === 0) return;
    e.preventDefault();
    const current = items.indexOf(document.activeElement as HTMLElement);
    if (e.key === 'Home') items[0]?.focus();
    else if (e.key === 'End') items[items.length - 1]?.focus();
    else if (e.key === 'ArrowDown') items[(current + 1 + items.length) % items.length]?.focus();
    else items[(current - 1 + items.length) % items.length]?.focus();
  };

  return (
    <div ref={triggerRef} className="relative shrink-0">
      <button
        ref={buttonRef}
        type="button"
        // The trigger is named after the menu it opens, per the menu-button
        // pattern. Without this an icon-only trigger has no accessible name.
        aria-label={label}
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls={open ? menuId : undefined}
        onClick={() => onOpenChange(!open)}
        className={cn(
          'inline-flex shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-[var(--radius-element,8px)] transition-colors',
          'hover:bg-[var(--color-overlay-hover)] focus-visible:outline-2 focus-visible:outline-[var(--color-accent)]',
          triggerClassName ?? 'h-8 w-8',
          className,
        )}
      >
        {trigger}
      </button>
      {open &&
        createPortal(
          <div
            ref={panelRef}
            id={menuId}
            role="menu"
            aria-label={label}
            aria-orientation="vertical"
            onKeyDown={onPanelKeyDown}
            style={{
              position: 'fixed',
              top: position?.top ?? -9999,
              left: position?.left ?? -9999,
              maxHeight: position?.maxHeight,
              transformOrigin: position?.placement === 'top' ? 'bottom' : 'top',
            }}
            className={cn(
              'r1-anim-menu r1-scroll-none z-[70] overflow-y-auto overscroll-contain rounded-[var(--radius-container,12px)] border border-[var(--color-border-emphasized)] bg-[var(--color-background-popover)] text-[var(--color-text-primary)] p-1 shadow-[var(--shadow-high)]',
              width,
            )}
          >
            {typeof children === 'function' ? children(close) : children}
          </div>,
          document.body,
        )}
    </div>
  );
}

export interface MenuItemProps {
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  onSelect: () => void;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
  className?: string;
}

export function MenuItem({
  label,
  icon,
  hint,
  onSelect,
  disabled,
  danger,
  active,
  className,
}: MenuItemProps) {
  return (
    <button
      type="button"
      role="menuitem"
      tabIndex={-1}
      disabled={disabled}
      onClick={onSelect}
      className={cn(
        'flex w-full items-center gap-2 rounded-[max(0px,calc(var(--radius-container,12px)-var(--spacing-1,0.25rem)))] px-2.5 py-1.5 text-start text-[length:var(--text-body-size,0.875rem)] transition-colors duration-100 motion-reduce:transition-none',
        'focus-visible:outline-none focus-visible:bg-[var(--color-overlay-hover)]',
        'disabled:pointer-events-none disabled:opacity-40',
        danger
          ? 'text-[color:var(--color-text-error)] hover:bg-[var(--color-error-muted)]'
          : active
            ? 'bg-[var(--color-accent-muted)] font-medium text-[color:var(--color-text-accent)]'
            : 'text-[color:var(--color-text-primary)] hover:bg-[var(--color-overlay-hover)]',
        className,
      )}
    >
      {icon && <span className="flex h-4 w-4 shrink-0 items-center justify-center text-[color:var(--color-icon-secondary)]">{icon}</span>}
      <span className="min-w-0 flex-1 truncate text-start">{label}</span>
      {hint && <span className="shrink-0 text-[length:var(--text-supporting-size,0.75rem)] text-[color:var(--color-text-secondary)]">{hint}</span>}
    </button>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div
      className="px-2.5 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.14em] text-[var(--color-text-secondary)]"
      aria-hidden
    >
      {children}
    </div>
  );
}

export function MenuDivider() {
  return <div role="separator" className="my-1 h-px bg-[var(--color-border)]" />;
}