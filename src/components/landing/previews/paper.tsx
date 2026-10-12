'use client';

import type { ReactNode } from 'react';
import { ArrowUpRight } from 'lucide-react';

/**
 * The product's own layout atoms, rebuilt at preview scale. R1's real
 * pages are built from a hairline register system — a 2px closure rule,
 * an 11px uppercase label, 3px pill meters and margin index numerals — so
 * the miniature uses the exact same vocabulary rather than generic cards.
 */

/** Section label + the heavy rule that closes it. */
export function PaperSection({
  label,
  hint,
  action,
  children,
  className = '',
}: {
  label: string;
  hint?: string;
  action?: ReactNode;
  children: ReactNode;
  className?: string;
}) {
  return (
    <section className={className}>
      <div className="flex items-end justify-between gap-3">
        <div className="min-w-0">
          <p className="paper-kicker">{label}</p>
          {hint ? <p className="mt-1 text-[10.5px] text-paper-dim">{hint}</p> : null}
        </div>
        {action}
      </div>
      <div className="mt-1.5 h-0.5 w-full bg-paper-ink" />
      {children}
    </section>
  );
}

/** Margin index numerals — 01 / 02 / … */
export function PaperIndex({ n }: { n: number }) {
  return (
    <span className="ink-mono w-5 shrink-0 text-[10px] text-paper-dim">
      {String(n).padStart(2, '0')}
    </span>
  );
}

/**
 * The one progress idiom: label, right-aligned detail, 3px track.
 * `ember` accents progress that is "in flight"; ink accents standing.
 */
export function PaperMeter({
  value,
  label,
  detail,
  ember = false,
}: {
  value: number;
  label?: string;
  detail?: string;
  ember?: boolean;
}) {
  return (
    <div>
      {(label || detail) && (
        <div className="flex items-baseline justify-between gap-3">
          {label ? (
            <span className="text-[11.5px] font-medium text-paper-ink/80">{label}</span>
          ) : (
            <span />
          )}
          {detail ? (
            <span className="ink-mono text-[10.5px] text-paper-dim">{detail}</span>
          ) : null}
        </div>
      )}
      <div className={`paper-meter mt-1.5 ${ember ? 'paper-meter-ember' : ''}`}>
        <span style={{ width: `${Math.max(0, Math.min(100, value))}%` }} />
      </div>
    </div>
  );
}

/** Stat triplet — the dashboard's Lessons / Projects / Level ledger. */
export function PaperStats({ items }: { items: { v: string; l: string }[] }) {
  return (
    <dl className="grid grid-cols-3 gap-3 border-t border-paper-line pt-3">
      {items.map((s) => (
        <div key={s.l}>
          <dt className="paper-kicker">{s.l}</dt>
          <dd className="ink-num mt-0.5 text-[17px] leading-none text-paper-ink">{s.v}</dd>
        </div>
      ))}
    </dl>
  );
}

/** A ledger row: index, label, trailing meta, hover reveal arrow. */
export function PaperRow({
  n,
  title,
  meta,
  trailing,
  href,
  arrow = true,
}: {
  n?: number;
  title: string;
  meta?: string;
  trailing?: string;
  href?: string;
  arrow?: boolean;
}) {
  const body = (
    <>
      {typeof n === 'number' ? <PaperIndex n={n} /> : null}
      <span className="min-w-0 flex-1">
        <span className="block truncate text-[12.5px] font-semibold leading-tight text-paper-ink">
          {title}
        </span>
        {meta ? <span className="mt-0.5 block truncate text-[10.5px] text-paper-dim">{meta}</span> : null}
      </span>
      {trailing ? (
        <span className="ink-mono shrink-0 text-[10.5px] tabular-nums text-paper-dim">{trailing}</span>
      ) : null}
      {arrow ? (
        <ArrowUpRight
          aria-hidden="true"
          className="h-3.5 w-3.5 shrink-0 text-paper-line2 transition-transform duration-200 group-hover:translate-x-0.5 group-hover:text-paper-ink"
        />
      ) : null}
    </>
  );

  const cls =
    'group paper-row flex items-center gap-3 border-t border-paper-line px-1 py-2.5 last:border-b';

  return href ? (
    <a href={href} className={cls}>
      {body}
    </a>
  ) : (
    <div className={cls}>{body}</div>
  );
}
