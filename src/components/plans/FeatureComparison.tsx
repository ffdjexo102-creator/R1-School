import { Check } from 'lucide-react';
import {
  PLANS,
  PLAN_IDS,
  formatPrice,
  getPriceForPeriod,
  type BillingPeriod,
  type PlanId,
} from '@/lib/plans/config';

const PERIOD_SHORT: Record<BillingPeriod, string> = {
  monthly: 'mo',
  '3months': '3 mo',
  yearly: 'yr',
};

const PERIOD_PHRASE: Record<BillingPeriod, string> = {
  monthly: 'month',
  '3months': '3 months',
  yearly: 'year',
};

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
            <span className="sr-only">Included in {PLANS[id].displayName}</span>
          </td>
        ) : (
          <td key={id} className="px-3 py-2 text-center text-slate-300 dark:text-slate-600" aria-hidden>
            —
            <span className="sr-only">Not included in {PLANS[id].displayName}</span>
          </td>
        )
      )}
    </tr>
  );
}

export default function FeatureComparison({ period }: { period: BillingPeriod }) {
  const features = allFeatures();
  const includedByFeature = new Map<string, Set<PlanId>>();
  for (const feature of features) {
    const set = new Set<PlanId>();
    for (const id of PLAN_IDS) {
      if (PLANS[id].features.includes(feature)) set.add(id);
    }
    includedByFeature.set(feature, set);
  }

  return (
    <div className="overflow-x-auto rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900">
      <table className="w-full min-w-[640px] border-collapse">
        <caption className="sr-only">
          Compare R1 University plans: price, usage limits, and included features
        </caption>
        <thead>
          <tr className="border-b border-slate-200 dark:border-slate-700">
            <th scope="col" className="w-[38%] px-3 py-3 text-left">
              <span className="sr-only">Feature</span>
            </th>
            {PLAN_IDS.map((id) => (
              <th
                key={id}
                scope="col"
                className="px-3 py-3 text-center text-sm font-bold tracking-tight text-slate-900 dark:text-white"
              >
                {PLANS[id].displayName}
                {PLANS[id].recommended && (
                  <span className="mt-0.5 block text-[10px] font-bold uppercase tracking-[0.12em] text-slate-500 dark:text-slate-400">
                    Recommended
                  </span>
                )}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          <GroupRow label={`Price per ${PERIOD_PHRASE[period]}`} />
          <ValueRow
            label="Price"
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [
                  id,
                  `${formatPrice(getPriceForPeriod(PLANS[id], period))}${PLANS[id].monthlyCents > 0 ? ` /${PERIOD_SHORT[period]}` : ''}`,
                ])
              ) as Record<PlanId, string>
            }
          />
          <GroupRow label="Usage limits" />
          <ValueRow
            label="Lessons per month"
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.lessonsPerMonth, 'Unlimited')])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label="AI Tutor messages per day"
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.aiTutorMessagesPerDay, 'Unlimited')])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label="Lab simulations"
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.labSims, 'All')])
              ) as Record<PlanId, string>
            }
          />
          <ValueRow
            label="Community posts"
            values={
              Object.fromEntries(
                PLAN_IDS.map((id) => [id, limitCell(PLANS[id].limits.communityPosts, 'Unlimited')])
              ) as Record<PlanId, string>
            }
          />
          <GroupRow label="Features" />
          {features.map((feature) => (
            <FeatureRow key={feature} label={feature} includedIn={includedByFeature.get(feature)!} />
          ))}
        </tbody>
      </table>
    </div>
  );
}
