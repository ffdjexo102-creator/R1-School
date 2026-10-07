import { PLANS, formatPrice, getPriceForPeriod, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { buttonVariants } from '@/components/ui/button';
import { useI18n } from '@/lib/i18n/provider';
import { planDisplayNameKey, PERIOD_KEYS } from '@/lib/plans/i18n-keys';
import { cn } from '@/lib/utils';

export default function CurrentPlanBanner({
  plan,
  billingPeriod,
  launchActive,
  launchMessage,
}: {
  plan: PlanId;
  billingPeriod: BillingPeriod;
  launchActive: boolean;
  /** Set when Global Free Launch Access covers this plan right now. */
  launchMessage?: string | null;
}) {
  const { t } = useI18n();
  const definition = PLANS[plan];
  const price = getPriceForPeriod(definition, billingPeriod);

  return (
    <section
      aria-label={t('plans.banner.current')}
      className="flex flex-col gap-3 rounded-lg border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-5"
    >
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          {t('plans.banner.current')}
        </p>
        <p className="mt-1 text-base font-bold tracking-tight text-slate-900 dark:text-white">
          {t(planDisplayNameKey(plan))}
          <span className="ml-2 text-sm font-medium text-slate-500 dark:text-slate-400">
            {formatPrice(price)} / {t(PERIOD_KEYS[billingPeriod])}
          </span>
        </p>
        {launchActive && plan !== 'FREE' && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            {launchMessage ?? t('plans.banner.trial')}
          </p>
        )}
      </div>
      <a
        href="#compare"
        className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'shrink-0 self-start sm:self-center')}
      >
        {t('plans.banner.compare')}
      </a>
    </section>
  );
}
