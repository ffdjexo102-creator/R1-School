import { PLANS, getSavings, type BillingPeriod } from '@/lib/plans/config';
import { useI18n, type MessageKey } from '@/lib/i18n/provider';
import { cn } from '@/lib/utils';

/** Labels/hints are localized; the period ids sent to the API are not. */
const OPTION_KEYS: {
  id: BillingPeriod;
  label: MessageKey;
  hint: MessageKey;
}[] = [
  { id: 'monthly', label: 'plans.toggle.monthly', hint: 'plans.toggle.hint.monthly' },
  { id: '3months', label: 'plans.toggle.3months', hint: 'plans.toggle.hint.3months' },
  { id: 'yearly', label: 'plans.toggle.yearly', hint: 'plans.toggle.hint.yearly' },
];

export default function BillingToggle({
  period,
  onChange,
}: {
  period: BillingPeriod;
  onChange: (period: BillingPeriod) => void;
}) {
  const { t } = useI18n();
  const discountLabel = (p: BillingPeriod): string | null => {
    if (p === 'monthly') return null;
    const savings = getSavings(PLANS.MAX, p);
    return savings ? t('plans.savePercent', { percent: savings.percent }) : null;
  };

  return (
    <fieldset>
      <legend className="sr-only">{t('plans.toggle.legend')}</legend>
      <div
        className="flex w-full items-center gap-1 rounded-lg border border-slate-200 bg-white p-1 sm:inline-flex sm:w-auto dark:border-slate-800 dark:bg-slate-900"
        role="radiogroup"
        aria-label={t('plans.toggle.legend')}
      >
        {OPTION_KEYS.map((opt) => {
          const active = period === opt.id;
          const discount = discountLabel(opt.id);
          return (
            <label
              key={opt.id}
              title={t(opt.hint)}
              className={cn(
                'flex-1 cursor-pointer rounded-md px-2 py-2 text-center text-[13px] font-semibold transition-colors sm:flex-none sm:px-4',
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
              <span>{t(opt.label)}</span>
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
