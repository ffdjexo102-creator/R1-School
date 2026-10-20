'use client';

import * as React from 'react';
import { AlertCircle } from 'lucide-react';
import { cn } from '@/lib/utils';
import { Input } from '@/components/ui/input';
import { Select } from '@/components/ui/select';

/**
 * R1 University — unified form controls.
 *
 * Every control below is derived from the Dashboard / Lessons / Curriculum
 * reference language (see `src/components/ui/input.tsx`,
 * `src/components/ui/select.tsx`, `src/components/ui/button.tsx` and
 * `src/components/r1/R1.tsx`):
 *
 * - height: h-10 default, h-8 small (`size="sm"`)
 * - text: Inter 13px (12px small), slate-900 / slate-100
 * - placeholder: slate-400
 * - background: white / slate-900, border slate-200 / slate-700
 * - radius: rounded-lg (0.5rem) for fields, rounded-[6px] for buttons,
 *   rounded-[4px] checkbox, rounded-full radio/switch
 * - focus: ring-2 ring-ring + transparent border (identical to Input)
 * - disabled: opacity-50, cursor-not-allowed
 *
 * Pages must use these (or Input / Select directly) instead of raw
 * browser-styled <input>/<select>/<textarea>. Functionality, validation,
 * keyboard navigation and accessibility are preserved — only the visual
 * treatment is unified.
 */

/* ── Field wrapper: label + control + helper/error ─────────────────────── */

export function R1Field({
  label,
  htmlFor,
  required,
  hint,
  error,
  children,
  className,
}: {
  label?: string;
  htmlFor?: string;
  required?: boolean;
  hint?: string;
  error?: string;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <div className={cn('space-y-1.5', className)}>
      {label && (
        <label
          htmlFor={htmlFor}
          className="block text-xs font-semibold text-slate-700 dark:text-slate-300"
        >
          {label}
          {required && (
            <span className="ms-1 text-red-600 dark:text-red-400" aria-hidden="true">
              *
            </span>
          )}
        </label>
      )}
      {children}
      {error ? (
        <p className="flex items-center gap-1 text-[11px] font-medium text-red-600 dark:text-red-400" role="alert">
          <AlertCircle className="h-3 w-3 shrink-0" aria-hidden="true" />
          {error}
        </p>
      ) : hint ? (
        <p className="text-[11px] leading-relaxed text-slate-400 dark:text-slate-500">{hint}</p>
      ) : null}
    </div>
  );
}

/* ── Textarea — exact Input token match ────────────────────────────────── */

export interface R1TextareaProps extends React.TextareaHTMLAttributes<HTMLTextAreaElement> {}

const R1Textarea = React.forwardRef<HTMLTextAreaElement, R1TextareaProps>(
  ({ className, ...props }, ref) => (
    <textarea
      ref={ref}
      className={cn(
        'flex min-h-[80px] w-full rounded-lg border border-slate-200 bg-white px-3 py-2 text-[13px] leading-relaxed text-slate-900 placeholder:text-slate-400 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:border-transparent disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:placeholder:text-slate-500 transition-colors',
        className,
      )}
      {...props}
    />
  ),
);
R1Textarea.displayName = 'R1Textarea';

/* ── Checkbox — native input, R1 treatment ─────────────────────────────── */

export interface R1CheckboxProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  /** Extra classes for the wrapping <label> (e.g. to widen its tap area). */
  labelClassName?: string;
}

const R1Checkbox = React.forwardRef<HTMLInputElement, R1CheckboxProps>(
  ({ className, label, labelClassName, id: idProp, ...props }, ref) => {
    const autoId = React.useId();
    const id = idProp ?? autoId;
    const box = (
      <input
        ref={ref}
        id={id}
        type="checkbox"
        className={cn(
          'r1-check h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-[4px] border border-slate-300 bg-white transition-colors',
          'checked:border-primary checked:bg-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
          'disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900 dark:checked:border-primary dark:checked:bg-primary',
          className,
        )}
        {...props}
      />
    );
    if (label === undefined) return box;
    return (
      <label
        htmlFor={id}
        className={cn(
          'inline-flex cursor-pointer items-center gap-2 text-[13px] text-slate-700 dark:text-slate-300',
          labelClassName,
        )}
      >
        {box}
        <span>{label}</span>
      </label>
    );
  },
);
R1Checkbox.displayName = 'R1Checkbox';

/* ── Radio — native input, R1 treatment ────────────────────────────────── */

export interface R1RadioProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {
  label?: React.ReactNode;
  /** Extra classes for the wrapping <label> (e.g. to widen its tap area). */
  labelClassName?: string;
}

const R1Radio = React.forwardRef<HTMLInputElement, R1RadioProps>(
  ({ className, label, labelClassName, id: idProp, ...props }, ref) => {
    const autoId = React.useId();
    const id = idProp ?? autoId;
    const dot = (
      <input
        ref={ref}
        id={id}
        type="radio"
        className={cn(
          'r1-radio h-4 w-4 shrink-0 cursor-pointer appearance-none rounded-full border border-slate-300 bg-white transition-colors',
          'checked:border-[5px] checked:border-primary focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1',
          'disabled:cursor-not-allowed disabled:opacity-50 dark:border-slate-600 dark:bg-slate-900',
          className,
        )}
        {...props}
      />
    );
    if (label === undefined) return dot;
    return (
      <label
        htmlFor={id}
        className={cn(
          'inline-flex cursor-pointer items-center gap-2 text-[13px] text-slate-700 dark:text-slate-300',
          labelClassName,
        )}
      >
        {dot}
        <span>{label}</span>
      </label>
    );
  },
);
R1Radio.displayName = 'R1Radio';

/* ── Switch — button role=switch, R1 tokens ────────────────────────────── */

export function R1Switch({
  checked,
  onCheckedChange,
  label,
  disabled,
  className,
  ariaLabel,
}: {
  checked: boolean;
  onCheckedChange: (v: boolean) => void;
  label?: React.ReactNode;
  disabled?: boolean;
  className?: string;
  ariaLabel?: string;
}) {
  return (
    <label
      className={cn(
        'inline-flex cursor-pointer items-center gap-2 text-[13px] text-slate-700 dark:text-slate-300',
        disabled && 'cursor-not-allowed opacity-50',
        className,
      )}
    >
      <button
        type="button"
        role="switch"
        aria-checked={checked}
        aria-label={ariaLabel ?? (typeof label === 'string' ? label : 'Toggle')}
        disabled={disabled}
        onClick={() => onCheckedChange(!checked)}
        onKeyDown={(e) => {
          if (e.key === 'Enter' || e.key === ' ') {
            e.preventDefault();
            onCheckedChange(!checked);
          }
        }}
        className={cn(
          'relative h-5 w-9 shrink-0 rounded-full transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-1 disabled:cursor-not-allowed',
          checked ? 'bg-primary' : 'bg-slate-200 dark:bg-slate-700',
        )}
      >
        <span
          aria-hidden="true"
          className={cn(
            'absolute top-0.5 h-4 w-4 rounded-full bg-white shadow-sm transition-transform',
            checked ? 'translate-x-4' : 'translate-x-0.5',
          )}
        />
      </button>
      {label && <span>{label}</span>}
    </label>
  );
}

/* ── Range slider — R1 meter language (3px track, navy fill) ───────────── */

export interface R1RangeProps extends Omit<React.InputHTMLAttributes<HTMLInputElement>, 'type'> {}

const R1Range = React.forwardRef<HTMLInputElement, R1RangeProps>(
  ({ className, ...props }, ref) => (
    <input
      ref={ref}
      type="range"
      className={cn('r1-range w-full cursor-pointer disabled:cursor-not-allowed disabled:opacity-50', className)}
      {...props}
    />
  ),
);
R1Range.displayName = 'R1Range';

/* ── Number input — Input tokens, normalized spinners ──────────────────── */

export interface R1NumberInputProps extends React.InputHTMLAttributes<HTMLInputElement> {}

const R1NumberInput = React.forwardRef<HTMLInputElement, R1NumberInputProps>(
  ({ className, ...props }, ref) => (
    <Input ref={ref} type="number" className={cn('r1-number tabular-nums', className)} {...props} />
  ),
);
R1NumberInput.displayName = 'R1NumberInput';

/* ── Re-exports so pages have one import for the whole control language ── */

export { Input, Select, R1Textarea, R1Checkbox, R1Radio, R1Range, R1NumberInput };
