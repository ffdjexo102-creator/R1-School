import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient, createServiceSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { purchaseVideoSchema } from '@/lib/r1tube/validation';
import { resolveViewer, resolveViewerAccess } from '@/lib/r1tube/server';
import {
  deriveIdempotencyKey,
  getPaymentProvider,
  PAYMENT_NOT_CONFIGURED_CODE,
} from '@/lib/r1tube/purchases';
import type { VideoRow } from '@/lib/r1tube/types';

export const runtime = 'nodejs';

type Params = { params: Promise<{ id: string }> };

/**
 * POST /api/r1tube/videos/[id]/purchase — begin a purchase.
 *
 * HONEST PAYMENT BEHAVIOUR: no provider is configured in this deployment, so
 * this route creates nothing and grants nothing — it answers 503 with
 * `payment_provider_not_configured`. There is no simulated success path, no
 * mock checkout, and no entitlement flip. When a provider is wired later,
 * `getPaymentProvider()` will return an adapter, a pending row will be
 * written here, and the provider's webhook will call the service-role RPC
 * `r1tube_complete_purchase` to grant access.
 */
export async function POST(req: NextRequest, props: Params) {
  const params = await props.params;
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const viewer = await resolveViewer();
  if (!viewer.ok) return viewer.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'r1tube-purchase',
    limit: 15,
    windowMs: 60_000,
    userId: viewer.viewer.userId,
  });
  if (limited.response) return limited.response;

  const body = await req.json().catch(() => ({}));
  const parsed = purchaseVideoSchema.safeParse(body ?? {});
  const idempotencyKey =
    parsed.success && parsed.data.idempotencyKey
      ? parsed.data.idempotencyKey
      : deriveIdempotencyKey(params.id, viewer.viewer.userId);

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('r1tube_videos')
    .select('*')
    .eq('id', params.id)
    .maybeSingle<VideoRow>();

  if (error || !data) {
    return NextResponse.json({ error: 'video_not_found' }, { status: 404 });
  }
  if (data.status !== 'published' || data.access_mode !== 'paid') {
    return NextResponse.json({ error: 'purchase_not_available' }, { status: 400 });
  }
  if (data.owner_id === viewer.viewer.userId) {
    return NextResponse.json({ error: 'owner_cannot_purchase' }, { status: 400 });
  }

  const access = await resolveViewerAccess(data, viewer.viewer);
  if (access.allowed) {
    // Already entitled via plan or purchase — nothing to buy.
    return NextResponse.json({ error: 'already_entitled', reason: access.reason }, { status: 409 });
  }

  // Provider check happens BEFORE any row is written, so a deployment without
  // payments never accumulates dangling pending purchases.
  const provider = getPaymentProvider();
  if (!provider) {
    return NextResponse.json(
      {
        error: PAYMENT_NOT_CONFIGURED_CODE,
        message:
          'Payments are not configured on this deployment. Your subscription plan still applies where it grants access.',
        videoId: data.id,
        priceCents: data.price_cents,
        currency: 'MAD',
      },
      { status: 503 }
    );
  }

  // ── Reachable only once a real provider exists ──────────────────────────
  const service = createServiceSupabaseClient();
  const { data: existing } = await service
    .from('r1tube_purchases')
    .select('id, status')
    .eq('video_id', data.id)
    .eq('user_id', viewer.viewer.userId)
    .eq('idempotency_key', idempotencyKey)
    .maybeSingle();

  let purchaseId = existing?.id as string | undefined;
  if (!purchaseId) {
    const { data: created, error: insertError } = await service
      .from('r1tube_purchases')
      .insert({
        video_id: data.id,
        user_id: viewer.viewer.userId,
        amount_cents: data.price_cents,
        currency: 'MAD',
        status: 'pending',
        provider: provider.id,
        idempotency_key: idempotencyKey,
      })
      .select('id')
      .single();
    if (insertError || !created) {
      return NextResponse.json({ error: 'purchase_start_failed' }, { status: 500 });
    }
    purchaseId = created.id;
  }

  try {
    const checkout = await provider.createCheckout({
      videoId: data.id,
      userId: viewer.viewer.userId,
      amountCents: data.price_cents,
      currency: 'MAD',
      idempotencyKey,
    });
    return NextResponse.json({
      purchaseId,
      provider: checkout.provider,
      providerReference: checkout.providerReference,
      checkoutUrl: checkout.checkoutUrl,
    });
  } catch {
    await service
      .from('r1tube_purchases')
      .update({ status: 'failed' })
      .eq('id', purchaseId)
      .eq('status', 'pending');
    return NextResponse.json({ error: 'checkout_failed' }, { status: 502 });
  }
}
