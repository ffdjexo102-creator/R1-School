# R1 University — Plans System Release Report 1.0.2

Date: 2026-09-09 · Baseline: 1.0.1 (`23fb6ad`) · Release: 1.0.2 · BUILD_ID `dqT5qpB98ItfsX4t_g2nH`

## 1. What shipped
Official Plans system: 4 plans (FREE / MAX / X-MAX / ULTRA MAX) with billing selector
(Monthly / 3 Months / Yearly), integer-cent DH pricing, centralized 7-day launch trial
(Sept 7–14 2026), server-side entitlements with RLS, public `/plans` UI + sidebar nav,
and lessons creation enforcement. No existing journey regressed.

Pricing (cents, DH×100): FREE 0/0/0 · MAX 2000/5820/22800 · X-MAX 5000/14550/57000 ·
ULTRA MAX 10000/29100/114000. 3-month = monthly×3×0.97 (Save 3%), yearly =
monthly×12×0.95 (Save 5%). X-MAX `recommended:true`.

## 2. Files
- NEW `src/lib/plans/config.ts`, `launch.ts`, `entitlements.ts` (+3 test files)
- NEW `src/app/api/plans/route.ts` (public, origin-guarded, 60/min),
  `src/app/api/plans/me/route.ts` (30/min), `src/app/api/plans/select/route.ts` (10/min)
- NEW `src/app/plans/page.tsx`, `src/components/plans/PlansView.tsx` (+UI test)
- NEW `supabase/migrations/20260908000001_plans.sql` — **pushed to remote** `pdioqpxvgiotuhkvbchj`
- EDIT `src/components/layout/Sidebar.tsx` (Plans nav), `src/app/api/lessons/route.ts`
  (server-side monthly lesson limit), `package.json` (1.0.2)

## 3. Fixes found during verification
1. `user_subscriptions` missing on remote (PGRST205) → profiles fallback worked for
   writes but anon reads missed rows. Pushed migration; table live.
2. `GET /api/plans/me` read via cookie client missed rows for Bearer-token callers
   (RLS, no session) → now reads via service_role scoped to verified `user.id`.
3. `GET /api/plans` docstring claimed origin/rate-limit guards it lacked → added both.
4. Added Bearer-token fallback auth to `me`/`select` (cookies remain primary).

## 4. Verification (all PASS)
- `npm run typecheck` PASS · `npx vitest run` **63 files / 782 tests PASS**
  (773 baseline + 9 new PlansView render/wiring tests: 4 plans, monthly/3-month/yearly
  prices 20/50/100 · 58.20/145.50/291 · 228/570/1,140, launch banner + 3 badges +
  3 trial CTAs, Recommended, no-payment disclaimers, sidebar/lessons/no-trust wiring)
- `npm run build` PASS — 233 pages, `/plans` ○ 6.11kB, Middleware 83.1kB
- Live API: evil Origin → 403/403 · invalid plan/billing → 400/400 · `?plan=` tamper
  ignored (FREE) · select MAX→read-back MAX/effective ULTRA MAX · burst 12 on select →
  7×200 + 5×429 · post-migration: `via user_subscriptions`, DB row X-MAX/yearly,
  cross-user anon read [] (RLS)
- Prod smoke (`NODE_ENV=production`): 30/30 `GET /api/plans` 200, `/plans` 200,
  `/` 200, zero server errors. SSR shell for `/plans` is pre-existing app-wide
  AuthProvider/AppShell loading gate (all pages), content hydrates client-side.

## 5. Launch trial semantics (unchanged)
Centralized `src/lib/plans/launch.ts` (Sept 7–14 2026). During window every user gets
`effectivePlan ULTRA MAX` free; selection persists chosen plan, no charge, no payment
method, no auto-charge after. Free plan remains.
