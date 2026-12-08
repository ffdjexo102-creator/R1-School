import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { getSupabasePublicConfig } from '@/lib/supabase/public-config';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { PLAN_IDS, type PlanId, type BillingPeriod } from '@/lib/plans/config';
import { getLaunchTrialInfo, isLaunchTrialActive } from '@/lib/plans/launch';
import { claimLaunchAccess } from '@/lib/launch-access/service';
import { LAUNCH_ACCESS_MESSAGE, FAILED_CLAIM, type LaunchClaimResult } from '@/lib/launch-access/types';
import { forwardToTrustedCloud, isDesktopCloudProxyActive } from '@/lib/desktop/cloud-proxy';

export const runtime = 'nodejs';

const SelectSchema = z.object({
  plan: z.enum(['FREE', 'MAX', 'X-MAX', 'ULTRA MAX'] as const),
  billingPeriod: z.enum(['monthly', '3months', 'yearly'] as const).default('monthly'),
});

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    let getUserResult = await supabase.auth.getUser();
    let gErr: any = (getUserResult as any).error;
    if (gErr && gErr.name === 'AuthRetryableFetchError' && gErr.status === 0) {
      console.warn('[plans/select] Supabase Auth unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    let user = getUserResult.data.user;
    if (!user) {
      const auth = req.headers.get('authorization') || req.headers.get('Authorization');
      const token = auth?.startsWith('Bearer ') ? auth.slice(7) : null;
      if (token) {
        try {
          const { createClient } = await import('@supabase/supabase-js');
          const { url, anonKey } = getSupabasePublicConfig();
          const tmp = createClient(url, anonKey, { auth: { persistSession: false, autoRefreshToken: false } });
          const viaAuth = await tmp.auth.getUser(token);
          if (viaAuth.data.user) user = viaAuth.data.user as any;
        } catch {}
      }
    }
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'plans-select',
      limit: 10,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const parsed = SelectSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid plan selection', details: parsed.error.flatten() }, { status: 400 });
    }

    const { plan, billingPeriod } = parsed.data;

    // During launch trial, selecting a paid plan does NOT create a paid subscription or charge.
    // It is a free trial experience. We persist the selection as the user's plan, but
    // do NOT set a paid status that would auto-charge. The launch trial overlay is what
    // makes it free — after launch ends, they remain on their selected plan but normal pricing applies.
    // For FREE, always allow.
    // For paid during launch trial, allow without payment method.
    const launchActive = isLaunchTrialActive();
    const launch = getLaunchTrialInfo();

    // Validate plan exists
    if (!PLAN_IDS.includes(plan as PlanId)) {
      return NextResponse.json({ error: 'Invalid plan' }, { status: 400 });
    }

    // -------------------------------------------------------------------------
    // Paid plans may NOT be self-granted.
    //
    // This endpoint used to write any plan — including MAX / X-MAX / ULTRA MAX
    // — with status 'active' and no payment, so a single unauthenticated POST
    // handed out a paid subscription permanently. The launch trial that was
    // meant to justify it expired on 2026-09-14, so the free path no longer
    // applies.
    //
    // Acquiring a paid plan now has exactly three legitimate routes:
    //   1. a settled payment  (no provider is configured on this deployment)
    //   2. a promotion code redeemed via POST /api/promotions/redeem, which
    //      writes the entitlement inside the same transaction as the
    //      redemption record.
    //   3. Global Free Launch Access, when the admin-managed window is live,
    //      this plan is inside it, and the caller is eligible — decided
    //      entirely inside claim_launch_access(), never by this request.
    //
    // Downgrading to FREE is always allowed, and the launch-trial overlay still
    // works if its window is reopened.
    // -------------------------------------------------------------------------
    if (plan !== 'FREE') {
      // On Desktop without service_role, delegate global Launch Access claim
      // checks to the trusted cloud endpoint; if offline, fall through to 402.
      if (isDesktopCloudProxyActive()) {
        const proxied = await forwardToTrustedCloud(req, {
          fallbackOnUnreachable: true,
          requireAuthToken: true,
        });
        if (proxied) return proxied;
      }

      // Server-authoritative launch claim. The body above already dropped any
      // client-supplied `requiresPayment`, `price`, `launchAccess`, expiry or
      // source field, so nothing here can be influenced by the caller.
      let claim: LaunchClaimResult = { ...FAILED_CLAIM, reason: 'unavailable' };
      try {
        claim = await claimLaunchAccess({ userId: user.id, plan, billingPeriod });
      } catch (e) {
        console.warn('[plans/select] launch claim threw:', (e as Error)?.message);
      }

      if (claim.ok) {
        return NextResponse.json({
          ok: true,
          plan,
          billingPeriod,
          persisted: true,
          // Server-determined: a live launch claim means no payment step.
          requiresPayment: false,
          priceCents: 0,
          launchAccess: {
            active: true,
            source: claim.source,
            grantedAt: claim.grantedAt,
            // Explicit expiry carried by the entitlement itself — it lapses on
            // its own, independently of the admin switch.
            accessExpiresAt: claim.accessExpiresAt,
            alreadyGranted: claim.alreadyGranted,
          },
          message: LAUNCH_ACCESS_MESSAGE,
        });
      }

      if (claim.reason === 'already_entitled') {
        return NextResponse.json(
          {
            error: 'You already have an active paid plan. Your existing entitlement was left untouched.',
            code: 'already_entitled',
            plan: claim.plan,
          },
          { status: 409 }
        );
      }
    }

    if (plan !== 'FREE' && !launchActive) {
      return NextResponse.json(
        {
          error: 'A paid plan requires either a settled payment or a valid promotion code.',
          code: 'payment_required',
          plan,
          billingPeriod,
          // Point the client at the checkout path rather than leaving it to guess.
          checkout: '/api/promotions/redeem',
        },
        { status: 402 }
      );
    }

    // Desktop self-service FREE plan downgrade RPC (without service_role).
    if (
      plan === 'FREE' &&
      !process.env.SUPABASE_SERVICE_ROLE_KEY &&
      process.env.R1_DESKTOP === '1' &&
      typeof (supabase as any).rpc === 'function'
    ) {
      const { error: freeRpcError } = await (supabase as any).rpc('select_my_free_plan', {
        p_billing_period: billingPeriod,
      });
      if (!freeRpcError) {
        return NextResponse.json({
          ok: true,
          plan,
          billingPeriod,
          launchTrialActive: launchActive,
          launch,
          persisted: true,
          via: 'rpc',
          message: 'Plan selected.',
        });
      }
      console.warn('[plans/select] select_my_free_plan RPC fallback triggered:', freeRpcError.code ?? freeRpcError.message);
    }

    // Try to persist via user_subscriptions (service_role). If table doesn't exist (PGRST205), fallback to success without persistence
    // — launch trial effective access is still granted via getUserEntitlement's launch overlay.
    const service = createServiceSupabaseClient();
    try {
      const { error } = await (service as any)
        .from('user_subscriptions')
        .upsert(
          {
            user_id: user.id,
            plan,
            billing_period: billingPeriod,
            status: 'active',
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'user_id' }
        );

      if (error) {
        const code = String((error as any).code || '');
        if (code === 'PGRST205' || code === '42P01' || code === 'PGRST204') {
          console.warn('[plans/select] user_subscriptions not available, falling back to profiles', code);
          // Fallback: store plan inside profiles.welcome_assessment JSON (existing column, service_role bypasses RLS)
          try {
            const { data: prof } = await (service as any).from('profiles').select('welcome_assessment').eq('id', user.id).maybeSingle();
            const wa: any = (prof as any)?.welcome_assessment || {};
            const merged = { ...wa, plan, billingPeriod, planUpdatedAt: new Date().toISOString() };
            const { error: profErr } = await (service as any).from('profiles').update({ welcome_assessment: merged }).eq('id', user.id);
            if (!profErr) {
              return NextResponse.json({
                ok: true,
                plan,
                billingPeriod,
                launchTrialActive: launchActive,
                launch,
                persisted: true,
                via: 'profiles',
                message: launchActive ? 'Plan selected — free during 7-day launch trial, no charge.' : 'Plan selected.',
              });
            }
          } catch {}
          return NextResponse.json({
            ok: true,
            plan,
            billingPeriod,
            launchTrialActive: launchActive,
            launch,
            persisted: false,
            message: launchActive ? 'Plan selected — free during 7-day launch trial, no charge.' : 'Plan selected.',
          });
        }
        console.error('[plans/select] upsert failed', error);
        return NextResponse.json({ error: 'Failed to save plan selection' }, { status: 500 });
      }
    } catch (e: any) {
      console.error('[plans/select] upsert threw', e?.message || e);
      if (launchActive) {
        try {
          const { data: prof } = await (service as any).from('profiles').select('welcome_assessment').eq('id', user.id).maybeSingle();
          const wa: any = (prof as any)?.welcome_assessment || {};
          const merged = { ...wa, plan, billingPeriod, planUpdatedAt: new Date().toISOString() };
          await (service as any).from('profiles').update({ welcome_assessment: merged }).eq('id', user.id);
        } catch {}
        return NextResponse.json({
          ok: true,
          plan,
          billingPeriod,
          launchTrialActive: true,
          launch,
          persisted: true,
          via: 'profiles',
          message: 'Plan selected — free during launch trial.',
        });
      }
      return NextResponse.json({ error: 'Failed to save plan' }, { status: 500 });
    }

    return NextResponse.json({
      ok: true,
      plan,
      billingPeriod,
      launchTrialActive: launchActive,
      launch,
      persisted: true,
      message: launchActive && plan !== 'FREE' ? 'Plan selected — free during 7-day launch trial, no payment required.' : 'Plan selected.',
    });
  } catch (err) {
    console.error('[plans/select] error', err);
    return NextResponse.json({ error: 'Failed to select plan' }, { status: 500 });
  }
}
