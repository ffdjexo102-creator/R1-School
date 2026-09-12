import { PLANS, getSavings, type BillingPeriod } from '@/lib/plans/config';
import { cn } from '@/lib/utils';

const OPTIONS: { id: BillingPeriod; label: string; hint: string }[] = [
  { id: 'monthly', label: 'Monthly', hint: 'Billed every month' },
  { id: '3months', label: '3 months', hint: 'Billed every 3 months' },
  { id: 'yearly', label: 'Yearly', hint: 'Billed once a year' },
];

function discountLabel(period: BillingPeriod): string | null {
  if (period === 'monthly') return null;
  const savings = getSavings(PLANS.MAX, period);
  return savings ? `Save ${savings.percent}%` : null;
}

export default function BillingToggle({
  period,
  onChange,
}: {
  period: BillingPeriod;
  onChange: (period: BillingPeriod) => void;
}) {
  return (
    <fieldset>
      <legend className="sr-only">Billing period</legend>
      <div
        className="inline-flex items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-800 dark:bg-slate-900"
        role="radiogroup"
        aria-label="Billing period"
      >
        {OPTIONS.map((opt) => {
          const active = period === opt.id;
          const discount = discountLabel(opt.id);
          return (
            <label
              key={opt.id}
              title={opt.hint}
              className={cn(
                'cursor-pointer rounded-md px-4 py-2 text-[13px] font-semibold transition-colors',
                'focus-within:outline-none focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',
                active
                  ? 'bg-slate-900 text-white dark:bg-white dark:text-slate-900'
                  : 'text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100'
              )}
            >
              <input
                type="radio"
                name="billing-period"
                value={opt.id}
                checked={active}
                onChange={() => onChange(opt.id)}
                className="sr-only"
              />
              <span>{opt.label}</span>
              {discount && (
                <span
                  className={cn(
                    'ml-1.5 text-xs font-semibold',
                    active ? 'text-emerald-300' : 'text-emerald-600 dark:text-emerald-400'
                  )}
                >
                  {discount}
                </span>
              )}
            </label>
          );
        })}
      </div>
    </fieldset>
  );
}
