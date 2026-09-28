// ─── R1 Presentation Studio: editor control system ───────────────────────────
// One coherent set of controls for the whole editor: buttons, icon buttons,
// toolbars, segmented switches, numeric fields and menus. Every control shares
// the same density (24 / 28 / 32px), the same 5px radius, the same hover /
// active / focus / disabled treatment, so no surface has to invent its own.
//
// Rules the system encodes:
//   · one primary action per surface — filled, everything else is quiet
//   · icon-only controls always carry a label (aria) and a tooltip (visual)
//   · hit targets stay ≥24px, focus rings stay visible, disabled never hides
//   · no decorative motion: only state transitions, all under 120ms

'use client';

import React from 'react';
import { cn } from '@/lib/utils';

type Size = 'xs' | 'sm' | 'md';

const SIZES: Record<Size, { box: string; text: string; gap: string }> = {
  xs: { box: 'h-6 min-w-6 px-1.5', text: 'text-[11px]', gap: 'gap-1' },
  sm: { box: 'h-7 min-w-7 px-2', text: 'text-xs', gap: 'gap-1.5' },
  md: { box: 'h-8 min-w-8 px-2.5', text: 'text-[13px]', gap: 'gap-1.5' },
};

const VARIANTS = {
  // Default: no chrome until hover. The workhorse of dense toolbars.
  ghost: 'text-neutral-600 hover:bg-neutral-100 hover:text-neutral-900 active:bg-neutral-200 dark:text-neutral-400 dark:hover:bg-neutral-800 dark:hover:text-neutral-100 dark:active:bg-neutral-700',
  // Slightly recessed: for controls that live on a tinted surface.
  subtle: 'bg-neutral-100 text-neutral-700 hover:bg-neutral-200 active:bg-neutral-300 dark:bg-neutral-800 dark:text-neutral-200 dark:hover:bg-neutral-700',
  // Bordered: for secondary actions that need an edge (dialog footers).
  outline: 'border border-neutral-300 bg-transparent text-neutral-700 hover:border-neutral-400 hover:bg-neutral-100 active:bg-neutral-200 dark:border-neutral-700 dark:text-neutral-300 dark:hover:border-neutral-600 dark:hover:bg-neutral-800',
  // The single loud action on a surface.
  primary: 'bg-neutral-900 text-white hover:bg-neutral-800 active:bg-neutral-950 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-white',
  // Destructive, still quiet until hover.
  danger: 'text-neutral-500 hover:bg-red-50 hover:text-red-600 active:bg-red-100 dark:text-neutral-500 dark:hover:bg-red-950/60 dark:hover:text-red-300',
} as const;

export type ButtonVariant = keyof typeof VARIANTS;

const BASE =
  'relative inline-flex select-none items-center justify-center rounded-[5px] font-medium ' +
  'transition-[background-color,color,border-color,box-shadow,transform] duration-100 ease-out ' +
  'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-offset-1 ' +
  'focus-visible:ring-neutral-900/70 focus-visible:ring-offset-white ' +
  'dark:focus-visible:ring-neutral-100/70 dark:focus-visible:ring-offset-neutral-950 ' +
  'disabled:pointer-events-none disabled:opacity-35 disabled:saturate-0 ' +
  'active:translate-y-px';

export interface ToolButtonProps extends Omit<React.ButtonHTMLAttributes<HTMLButtonElement>, 'title'> {
  /** Tooltip text, and the accessible name unless `ariaLabel` is given. */
  label: string;
  /** Rendered before the text. */
  icon?: React.ReactNode;
  size?: Size;
  variant?: ButtonVariant;
  /** Square icon-only button. */
  iconOnly?: boolean;
  active?: boolean;
  /** Shortcut hint appended to the tooltip, e.g. "Ctrl+D". */
  keys?: string;
  /** Tooltip placement. */
  tip?: 'top' | 'bottom' | 'left' | 'right';
  tipClassName?: string;
  /** Overrides the accessible name when the tooltip text is too terse. */
  ariaLabel?: string;
}

/**
 * The single button primitive. `title` is intentionally not accepted: the
 * tooltip is rendered by the system so hover, focus and disabled all look the
 * same everywhere, and the accessible name is set explicitly.
 */
export function ToolButton({
  label,
  ariaLabel,
  icon,
  size = 'sm',
  variant = 'ghost',
  iconOnly,
  active,
  keys,
  tip = 'bottom',
  tipClassName,
  className,
  disabled,
  ...rest
}: ToolButtonProps) {
  const s = SIZES[size];
  const tipPos = {
    top: 'bottom-full left-1/2 -translate-x-1/2 mb-1.5',
    bottom: 'top-full left-1/2 -translate-x-1/2 mt-1.5',
    left: 'right-full top-1/2 -translate-y-1/2 mr-1.5',
    right: 'left-full top-1/2 -translate-y-1/2 ml-1.5',
  }[tip];

  return (
    <span className="group/tip relative inline-flex">
      <button
        type="button"
        disabled={disabled}
        aria-label={ariaLabel ?? label}
        aria-pressed={active}
        className={cn(
          BASE,
          s.box,
          s.text,
          s.gap,
          iconOnly && 'px-0',
          VARIANTS[variant],
          active && 'bg-neutral-900 text-white hover:bg-neutral-900 hover:text-white active:bg-neutral-950 dark:bg-neutral-100 dark:text-neutral-900 dark:hover:bg-neutral-100',
          className,
        )}
        {...rest}
      >
        {icon}
        {!iconOnly && <span className="truncate">{label}</span>}
      </button>
      <span
        role="tooltip"
        className={cn(
          'pointer-events-none absolute z-50 hidden max-w-[15rem] flex-wrap items-center gap-1.5 whitespace-nowrap rounded-[4px] bg-neutral-900 px-1.5 py-1',
          'text-[11px] font-medium leading-none text-white shadow-lg',
          'opacity-0 transition-opacity duration-100 group-hover/tip:opacity-100 group-focus-within/tip:opacity-100',
          'dark:bg-neutral-100 dark:text-neutral-900',
          tipPos,
          tipClassName,
        )}
      >
        {label}
        {keys && <span className="text-white/55 dark:text-neutral-500">{keys}</span>}
      </span>
    </span>
  );
}

export function ToolDivider({ className }: { className?: string }) {
  return (
    <span
      aria-hidden="true"
      className={cn('mx-1 h-5 w-px shrink-0 bg-neutral-200 dark:bg-neutral-800', className)}
    />
  );
}

// ─── Segmented control ────────────────────────────────────────────────────────

export interface SegmentedProps<T extends string> {
  value: T;
  options: { value: T; label?: string; icon?: React.ReactNode; title: string; disabled?: boolean }[];
  onChange: (v: T) => void;
  size?: Size;
  className?: string;
  ariaLabel: string;
}

/** Radio group that reads as one control — alignment, layer order, etc. */
export function Segmented<T extends string>({ value, options, onChange, size = 'sm', className, ariaLabel }: SegmentedProps<T>) {
  const s = SIZES[size];
  return (
    <div
      role="radiogroup"
      aria-label={ariaLabel}
      className={cn(
        'inline-flex shrink-0 items-center gap-0.5 rounded-[6px] bg-neutral-100 p-0.5 dark:bg-neutral-800',
        className,
      )}
    >
      {options.map((o) => {
        const on = o.value === value;
        return (
          <button
            key={o.value}
            type="button"
            role="radio"
            aria-checked={on}
            aria-label={o.title}
            title={o.title}
            disabled={o.disabled}
            onClick={() => onChange(o.value)}
            className={cn(
              'inline-flex items-center justify-center gap-1 rounded-[4px] font-medium transition-colors duration-100',
              'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-neutral-900/60 dark:focus-visible:ring-neutral-100/60',
              'disabled:pointer-events-none disabled:opacity-35',
              s.box,
              s.text,
              o.label ? 'px-2' : 'px-0',
              on
                ? 'bg-white text-neutral-900 shadow-subtle dark:bg-neutral-950 dark:text-neutral-50'
                : 'text-neutral-500 hover:text-neutral-900 dark:text-neutral-400 dark:hover:text-neutral-100',
            )}
          >
            {o.icon}
            {o.label && <span className="truncate">{o.label}</span>}
          </button>
        );
      })}
    </div>
  );
}

// ─── Fields ───────────────────────────────────────────────────────────────────

const FIELD =
  'h-7 w-full min-w-0 rounded-[5px] border border-neutral-200 bg-white px-1.5 text-xs text-neutral-800 ' +
  'tabular-nums transition-colors duration-100 placeholder:text-neutral-400 ' +
  'hover:border-neutral-300 focus:border-neutral-400 focus:outline-none focus:ring-2 focus:ring-neutral-900/10 ' +
  'disabled:opacity-40 dark:border-neutral-800 dark:bg-neutral-900 dark:text-neutral-100 dark:hover:border-neutral-700 dark:focus:border-neutral-600';

export function Field({
  label,
  children,
  className,
  htmlFor,
  title,
}: {
  label?: string;
  children: React.ReactNode;
  className?: string;
  htmlFor?: string;
  title?: string;
}) {
  return (
    <label htmlFor={htmlFor} title={title} className={cn('flex min-w-0 flex-col gap-1', className)}>
      {label && <span className="text-[10px] font-medium uppercase tracking-[0.1em] text-neutral-400">{label}</span>}
      {children}
    </label>
  );
}

/**
 * A stable, unique control id. Chrome (and every password manager, and
 * assistive tech) flags a field with neither `id` nor `name`, and a wrapped
 * control with no `htmlFor` is not associated with its visible label.
 */
function useFieldId(label?: string, explicit?: string): string {
  const generated = React.useId();
  if (explicit) return explicit;
  const slug = (label ?? '').toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '');
  return slug ? `r1-${slug}-${generated}` : `r1-field-${generated}`;
}

export function TextField({
  label,
  value,
  onChange,
  placeholder,
  className,
  inputClassName,
  type = 'text',
  title,
  min,
  max,
  step,
  disabled,
  id,
}: {
  label?: string;
  value: string | number;
  onChange: (v: string) => void;
  placeholder?: string;
  className?: string;
  inputClassName?: string;
  type?: 'text' | 'number';
  title?: string;
  min?: number;
  max?: number;
  step?: number;
  disabled?: boolean;
  id?: string;
}) {
  const fieldId = useFieldId(label, id);
  return (
    <Field label={label} className={className} htmlFor={fieldId}>
      <input
        id={fieldId}
        name={fieldId}
        type={type}
        title={title}
        min={min}
        max={max}
        step={step}
        disabled={disabled}
        value={value}
        placeholder={placeholder}
        onChange={(e) => onChange(e.target.value)}
        className={cn(type === 'number' && 'r1-number', FIELD, inputClassName)}
      />
    </Field>
  );
}

export function NumberField({
  label,
  value,
  onChange,
  min,
  max,
  step,
  className,
  title,
  suffix,
  id,
}: {
  label?: string;
  value: number;
  onChange: (v: number) => void;
  min?: number;
  max?: number;
  step?: number;
  className?: string;
  title?: string;
  suffix?: string;
  id?: string;
}) {
  const fieldId = useFieldId(label, id);
  return (
    <Field label={label} className={className} title={title} htmlFor={fieldId}>
      <div className="relative">
        <input
          id={fieldId}
          name={fieldId}
          type="number"
          min={min}
          max={max}
          step={step}
          value={round(value)}
          onChange={(e) => {
            const v = Number(e.target.value);
            if (Number.isFinite(v)) onChange(v);
          }}
          className={cn('r1-number pr-5', FIELD)}
        />
        {suffix && (
          <span className="pointer-events-none absolute right-1.5 top-1/2 -translate-y-1/2 text-[10px] text-neutral-400">
            {suffix}
          </span>
        )}
      </div>
    </Field>
  );
}

function round(n: number): number {
  return Math.round(n * 100) / 100;
}

export function SelectField({
  label,
  value,
  options,
  onChange,
  className,
  title,
  id,
}: {
  label?: string;
  value: string;
  options: { label: string; value: string }[] | string[];
  onChange: (v: string) => void;
  className?: string;
  title?: string;
  id?: string;
}) {
  const fieldId = useFieldId(label, id);
  return (
    <Field label={label} className={className} htmlFor={fieldId}>
      <select
        id={fieldId}
        name={fieldId}
        title={title}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        className={cn('cursor-pointer appearance-none bg-[length:14px] bg-[right_0.4rem_center] bg-no-repeat pr-6', FIELD)}
        style={{
          backgroundImage:
            "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' width='14' height='14' viewBox='0 0 24 24' fill='none' stroke='%23737373' stroke-width='2.2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpath d='m6 9 6 6 6-6'/%3E%3C/svg%3E\")",
        }}
      >
        {options.map((o) =>
          typeof o === 'string' ? (
            <option key={o} value={o}>{o}</option>
          ) : (
            <option key={o.value} value={o.value}>{o.label}</option>
          ),
        )}
      </select>
    </Field>
  );
}

export function ColorField({
  label,
  value,
  onChange,
  className,
  allowNone,
  id,
}: {
  label?: string;
  value: string;
  onChange: (v: string) => void;
  className?: string;
  allowNone?: boolean;
  id?: string;
}) {
  const fieldId = useFieldId(label, id);
  const swatch = /^#[0-9a-fA-F]{6}$/.test(value) ? value : '#111111';
  return (
    <Field label={label} className={className} htmlFor={`${fieldId}-value`}>
      <div className="flex items-center gap-1">
        <span className="relative h-7 w-7 shrink-0 overflow-hidden rounded-[5px] border border-neutral-200 dark:border-neutral-800">
          <input
            id={`${fieldId}-swatch`}
            name={`${fieldId}-swatch`}
            type="color"
            value={swatch}
            onChange={(e) => onChange(e.target.value)}
            className="r1-color absolute inset-0 h-full w-full cursor-pointer"
            aria-label={label ? `${label} swatch` : 'Colour swatch'}
          />
        </span>
        <input
          id={`${fieldId}-value`}
          name={`${fieldId}-value`}
          value={allowNone && !value ? '—' : value}
          onChange={(e) => onChange(e.target.value)}
          aria-label={label ? `${label} value` : 'Colour value'}
          className={cn(FIELD, 'flex-1 font-mono text-[11px] uppercase')}
        />
        {allowNone && (
          <button
            type="button"
            onClick={() => onChange('')}
            aria-label="No fill"
            title="No fill"
            className="inline-flex h-7 w-7 shrink-0 items-center justify-center rounded-[5px] text-neutral-400 transition-colors hover:bg-neutral-100 hover:text-neutral-700 dark:hover:bg-neutral-800"
          >
            <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.4" strokeLinecap="round">
              <path d="M5 19 19 5" />
            </svg>
          </button>
        )}
      </div>
    </Field>
  );
}

export function CheckField({
  label,
  checked,
  onChange,
  className,
  title,
  id,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  className?: string;
  title?: string;
  id?: string;
}) {
  const fieldId = useFieldId(label, id);
  return (
    <label
      title={title}
      className={cn(
        'flex h-7 cursor-pointer select-none items-center gap-1.5 rounded-[5px] px-1 text-xs text-neutral-600 transition-colors',
        'hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
        className,
      )}
    >
      <input
        id={fieldId}
        name={fieldId}
        type="checkbox"
        checked={checked}
        onChange={(e) => onChange(e.target.checked)}
        className="r1-check h-3.5 w-3.5 shrink-0 rounded-[3px] border border-neutral-300 accent-neutral-900 dark:border-neutral-600 dark:accent-neutral-100"
      />
      <span className="truncate">{label}</span>
    </label>
  );
}

// ─── Section (the one collapsible surface) ────────────────────────────────────

export function PanelSection({
  title,
  children,
  action,
  collapsible,
  defaultOpen = true,
  dense,
  className,
}: {
  title: string;
  children: React.ReactNode;
  action?: React.ReactNode;
  collapsible?: boolean;
  defaultOpen?: boolean;
  dense?: boolean;
  className?: string;
}) {
  const [open, setOpen] = React.useState(defaultOpen);
  const expanded = collapsible ? open : true;
  return (
    <section className={cn('border-b border-neutral-200/80 last:border-b-0 dark:border-neutral-800/80', className)}>
      <div className={cn('flex items-center gap-1', dense ? 'px-2.5 py-1.5' : 'px-3 py-2')}>
        {collapsible ? (
          <button
            type="button"
            onClick={() => setOpen((v) => !v)}
            aria-expanded={expanded}
            className="flex min-w-0 flex-1 items-center gap-1 rounded text-left text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400 transition-colors hover:text-neutral-700 dark:hover:text-neutral-200"
          >
            <svg
              width="9"
              height="9"
              viewBox="0 0 24 24"
              fill="none"
              stroke="currentColor"
              strokeWidth="3"
              strokeLinecap="round"
              strokeLinejoin="round"
              className={cn('shrink-0 transition-transform duration-150', expanded ? 'rotate-90' : '')}
              aria-hidden="true"
            >
              <path d="m9 6 6 6-6 6" />
            </svg>
            <span className="truncate">{title}</span>
          </button>
        ) : (
          <h3 className="min-w-0 flex-1 truncate text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
            {title}
          </h3>
        )}
        {action}
      </div>
      {expanded && <div className={cn(dense ? 'px-2.5 pb-2' : 'px-3 pb-3')}>{children}</div>}
    </section>
  );
}

/** A labelled row of controls that always fits on one line when it can. */
export function Row({ children, className, cols = 2 }: { children: React.ReactNode; className?: string; cols?: 1 | 2 | 3 | 4 }) {
  return (
    <div
      className={cn(
        'grid gap-1.5',
        cols === 1 && 'grid-cols-1',
        cols === 2 && 'grid-cols-2',
        cols === 3 && 'grid-cols-3',
        cols === 4 && 'grid-cols-4',
        className,
      )}
    >
      {children}
    </div>
  );
}

// ─── Menu ─────────────────────────────────────────────────────────────────────

export function Menu({
  label,
  children,
  open,
  onOpenChange,
  align = 'left',
  width = 'w-56',
  trigger,
}: {
  label: string;
  children: React.ReactNode | ((close: () => void) => React.ReactNode);
  open: boolean;
  onOpenChange: (v: boolean) => void;
  align?: 'left' | 'right';
  width?: string;
  trigger?: React.ReactNode;
}) {
  const ref = React.useRef<HTMLDivElement>(null);

  React.useEffect(() => {
    if (!open) return;
    const onDown = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) onOpenChange(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    document.addEventListener('mousedown', onDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open, onOpenChange]);

  return (
    <div ref={ref} className="relative shrink-0">
      {trigger ?? (
        <ToolButton
          label={label}
          size="sm"
          aria-expanded={open}
          aria-haspopup="menu"
          onClick={() => onOpenChange(!open)}
          icon={
            <svg width="9" height="9" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
              <path d="m6 9 6 6 6-6" />
            </svg>
          }
        />
      )}
      {open && (
        <div
          role="menu"
          aria-label={label}
          className={cn(
            'absolute z-40 mt-1 max-h-[min(24rem,70vh)] overflow-y-auto overscroll-contain rounded-[8px] border border-neutral-200 bg-white p-1 shadow-elevated',
            'dark:border-neutral-800 dark:bg-neutral-900',
            align === 'right' ? 'right-0' : 'left-0',
            width,
          )}
        >
          {typeof children === 'function' ? children(() => onOpenChange(false)) : children}
        </div>
      )}
    </div>
  );
}

export function MenuItem({
  label,
  icon,
  hint,
  onClick,
  disabled,
  danger,
  active,
}: {
  label: string;
  icon?: React.ReactNode;
  hint?: string;
  onClick: () => void;
  disabled?: boolean;
  danger?: boolean;
  active?: boolean;
}) {
  return (
    <button
      type="button"
      role="menuitem"
      disabled={disabled}
      onClick={onClick}
      className={cn(
        'flex w-full items-center gap-2 rounded-[5px] px-2 py-1.5 text-left text-xs transition-colors duration-100',
        'focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-neutral-900/50 dark:focus-visible:ring-neutral-100/50',
        'disabled:pointer-events-none disabled:opacity-35',
        danger
          ? 'text-red-600 hover:bg-red-50 dark:text-red-400 dark:hover:bg-red-950/60'
          : active
            ? 'bg-neutral-100 text-neutral-900 dark:bg-neutral-800 dark:text-neutral-50'
            : 'text-neutral-700 hover:bg-neutral-100 dark:text-neutral-300 dark:hover:bg-neutral-800',
      )}
    >
      <span className="flex h-4 w-4 shrink-0 items-center justify-center text-neutral-400">{icon}</span>
      <span className="min-w-0 flex-1 truncate">{label}</span>
      {hint && <span className="shrink-0 text-[10px] text-neutral-400">{hint}</span>}
    </button>
  );
}

export function MenuLabel({ children }: { children: React.ReactNode }) {
  return (
    <div className="px-2 pb-1 pt-1.5 text-[10px] font-semibold uppercase tracking-[0.12em] text-neutral-400">
      {children}
    </div>
  );
}

export function MenuDivider() {
  return <div aria-hidden="true" className="my-1 h-px bg-neutral-200 dark:bg-neutral-800" />;
}

// ─── Small display atoms ──────────────────────────────────────────────────────

export function StatusDot({ tone }: { tone: 'idle' | 'busy' | 'ok' | 'warn' | 'error' }) {
  const map = {
    idle: 'bg-neutral-300 dark:bg-neutral-700',
    busy: 'bg-amber-500 animate-pulse',
    ok: 'bg-emerald-500',
    warn: 'bg-amber-500',
    error: 'bg-red-500',
  } as const;
  return <span aria-hidden="true" className={cn('inline-block h-1.5 w-1.5 shrink-0 rounded-full', map[tone])} />;
}

export function EmptyHint({ children }: { children: React.ReactNode }) {
  return <p className="px-1 text-[11px] leading-relaxed text-neutral-400">{children}</p>;
}
