import { PLANS, formatPrice, getPriceForPeriod, type BillingPeriod, type PlanId } from '@/lib/plans/config';
import { buttonVariants } from '@/components/ui/button';
import { cn } from '@/lib/utils';

const PERIOD_LABEL: Record<BillingPeriod, string> = {
  monthly: 'month',
  '3months': '3 months',
  yearly: 'year',
};

export default function CurrentPlanBanner({
  plan,
  billingPeriod,
  launchActive,
}: {
  plan: PlanId;
  billingPeriod: BillingPeriod;
  launchActive: boolean;
}) {
  const definition = PLANS[plan];
  const price = getPriceForPeriod(definition, billingPeriod);

  return (
    <section
      aria-label="Current plan"
      className="flex flex-col gap-3 rounded-xl border border-slate-200 bg-white p-4 dark:border-slate-800 dark:bg-slate-900 sm:flex-row sm:items-center sm:justify-between sm:px-5"
    >
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:text-slate-400">
          Current plan
        </p>
        <p className="mt-1 text-base font-bold tracking-tight text-slate-900 dark:text-white">
          {definition.displayName}
          <span className="ml-2 text-sm font-medium text-slate-500 dark:text-slate-400">
            {formatPrice(price)} / {PERIOD_LABEL[billingPeriod]}
          </span>
        </p>
        {launchActive && plan !== 'FREE' && (
          <p className="mt-1 text-xs text-slate-500 dark:text-slate-400">
            Free during the 7-day launch trial — no charge.
          </p>
        )}
      </div>
      <a
        href="#compare"
        className={cn(buttonVariants({ variant: 'secondary', size: 'sm' }), 'shrink-0 self-start sm:self-center')}
      >
        Compare plans
      </a>
    </section>
  );
}
