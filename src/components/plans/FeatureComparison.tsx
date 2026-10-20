import { Check } from 'lucide-react';
import {
  PLANS,
  PLAN_IDS,
  formatPrice,
  getPriceForPeriod,
  type BillingPeriod,
  type PlanId,
} from '@/lib/plans/config';
import { useI18n } from '@/lib/i18n/provider';
import {
  PERIOD_PHRASE_KEYS,
  PERIOD_SHORT_KEYS,
  planDisplayNameKey,
  planFeatureLabel,
} from '@/lib/plans/i18n-keys';

function limitCell(value: number | null, unlimitedLabel: string): string {
  return value === null ? unlimitedLabel : String(value);
}

/** Union of every plan's feature list, in plan order — real config data only. */
function allFeatures(): string[] {
  const seen = new Set<string>();
  const ordered: string[] = [];
  for (const id of PLAN_IDS) {
    for (const feature of PLANS[id].features) {
      if (!seen.has(feature)) {
        seen.add(feature);
        ordered.push(feature);
      }
    }
  }
  return ordered;
}

function GroupRow({ label }: { label: string }) {
  return (
    <tr>
      <th
        colSpan={PLAN_IDS.length + 1}
        className="bg-slate-50 px-3 pb-1 pt-4 text-left text-[11px] font-semibold uppercase tracking-[0.14em] text-slate-500 dark:bg-slate-900 dark:text-slate-400"
      >
        {label}
      </th>
    </tr>
  );
}

function ValueRow({
  label,
  values,
}: {
  label: string;
  values: Record<PlanId, string>;
}) {
  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <th
        scope="row"
        className="sticky left-0 bg-white px-3 py-2 text-left text-[13px] font-medium text-slate-600 dark:bg-slate-900 dark:text-slate-300"
      >
        {label}
      </th>
      {PLAN_IDS.map((id) => (
        <td
          key={id}
          className="px-3 py-2 text-center text-[13px] font-semibold tabular-nums text-slate-900 dark:text-slate-100"
        >
          {values[id]}
        </td>
      ))}
    </tr>
  );
}

function FeatureRow({ label, includedIn }: { label: string; includedIn: Set<PlanId> }) {
  const { t } = useI18n();
  const planName = (id: PlanId) => t(planDisplayNameKey(id));
  return (
    <tr className="border-t border-slate-100 dark:border-slate-800">
      <th
        scope="row"
        className="sticky left-0 max-w-[220px] bg-white px-3 py-2 text-left text-[13px] font-normal text-slate-600 dark:bg-slate-900 dark:text-slate-300"
      >
        {label}
      </th>
      {PLAN_IDS.map((id) =>
        includedIn.has(id) ? (
          <td key={id} className="px-3 py-2 text-center">
            <Check className="mx-auto h-4 w-4 text-emerald-600 dark:text-emerald-400" aria-hidden />
            <span className="sr-only">{t('plans.compare.includedIn', { plan: planName(id) })}</span>
          </td>
        ) : (
          <td key={id} className="px-3 py-2 text-center text-slate-300 dark:text-slate-600" aria-hidden>
            —
            <span className="sr-only">{t('plans.compare.notIncludedIn', { plan: planName(id) })}</span>
          </td>
        )
      )}
    </tr>
  );
}

export default function FeatureComparison({ period }: { period: BillingPeriod }) {
  const { t } = useI18n();
  const features = allFeatures();
  const featureLabel = (feature: string) => {
    const key = planFeatureLabel(feature);
    return key ? t(key) : feature;
  };
  const includedByFeature = new Map<string, Set<PlanId>>();
  for (const feature of features) {
    const set = new Set<PlanId>();
    for (const id of PLAN_IDS) {
      if (PLANS[id].features.includes(feature)) set.add(id);
    }
    includedByFeature.set(feature, set);
  }

  return (
    <div className="r1-table-scroll overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <table className="w-full min-w-[640px] border-collapse">
        <caption className="sr-only">
          {t('plans.compare.caption')}
        </caption>        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            <th scope="col" className="w-[38%] px-3 py-3 text-left">
              <span className="sr-only">{t('plans.compare.feature')}</span>
            </th>
            {PLAN_IDS.map((id) => (
              <th
                key={id}
                scope="col"
                className="px-3 py-3 text-center text-sm font-bold tracking-tight text-slate-900 dark:text-white"
              >
                {t(planDisplayNameKey(id))}
                {PLANS[id].recommended && (
                  <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                    {t('plans.recommended')}
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <GroupRow label={t('plans.compare.pricePer', { period: t(PERIOD_PHRASE_KEYS[period]) })} />
          <ValueRow
            label={t('plans.compare.price')}
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [
                  id,
                  `${formatPrice(getPriceForPeriod(PLANS[id], period))}${PLANS[id].monthlyCents > 0 ? ` /${t(PERIOD_SHORT_KEYS[period])}` : ''}`,
                ])
              ) as Record<PlanId, string>
            }
          />
          <GroupRow label={t('plans.compare.usageLimits')} />
          <ValueRow
            label={t('plans.compare.lessons')}
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.lessonsPerMonth, t('plans.unlimited'))])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label={t('plans.compare.aiMessages')}
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.aiTutorMessagesPerDay, t('plans.unlimited'))])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label={t('plans.compare.labs')}
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.labSims, t('plans.all'))])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label={t('plans.compare.community')}
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.communityPosts, t('plans.unlimited'))])
              ) as Record<PlanId, string>
            }
          />
          <GroupRow label={t('plans.compare.features')} />
          {features.map((feature) => (
            <FeatureRow key={feature} label={featureLabel(feature)} includedIn={includedByFeature.get(feature)!} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
