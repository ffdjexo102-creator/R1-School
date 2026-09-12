import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import {
  validateProviderConfigInput,
  maskProviderConfig,
  MASKED_PLACEHOLDER,
  type ProviderConfig,
} from '@/lib/ai/provider-config';

export const runtime = 'nodejs';

/**
 * Admin-only AI Provider Configurations
 *   GET  /api/admin/ai-providers  → list all (masked)
 *   POST /api/admin/ai-providers  → create
 */

export async function GET() {
  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('ai_provider_configs')
    .select('*')
    .order('created_at', { ascending: false });

  if (error) {
    console.error('[admin/ai-providers] GET failed:', error.message);
    return NextResponse.json({ error: 'Failed to load provider configurations.' }, { status: 500 });
  }

  const masked = (data as ProviderConfig[]).map(maskProviderConfig);
  return NextResponse.json({ providers: masked });
}

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

  const guard = await requireAdmin();
  if (!guard.ok) return guard.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'admin-ai-providers-write',
    limit: 30,
    windowMs: 60_000,
    userId: guard.user?.id ?? null,
  });
  if (limited.response) return limited.response;

  let body: Record<string, unknown>;
  try {
    body = await req.json();
  } catch {
    return NextResponse.json({ error: 'Invalid JSON body.' }, { status: 400 });
  }

  // Normalize aliases: allow modelId / baseUrl / apiKey as well as snake_case
  const normalized: Record<string, unknown> = {
    provider: body.provider ?? '',
    name: body.name ?? '',
    model_id: (body.model_id ?? (body as Record<string, unknown>).modelId ?? '') as unknown,
    base_url: (body.base_url ?? (body as Record<string, unknown>).baseUrl ?? '') as unknown,
    api_key: (body.api_key ?? (body as Record<string, unknown>).apiKey ?? null) as unknown,
    enabled: body.enabled,
  };

  // Treat masked placeholder as "no key provided"
  if (normalized.api_key === MASKED_PLACEHOLDER) normalized.api_key = null;

  const validation = validateProviderConfigInput(normalized);
  if (!validation.ok) {
    return NextResponse.json({ error: 'Validation failed.', details: validation.errors }, { status: 400 });
  }

  // Trim / normalize before storing — never log api_key
  const toInsert = {
    provider: String(normalized.provider).trim(),
    name: String(normalized.name).trim(),
    model_id: String(normalized.model_id).trim(),
    base_url: String(normalized.base_url).trim(),
    api_key: normalized.api_key ? String(normalized.api_key).trim() : null,
    enabled: typeof normalized.enabled === 'boolean' ? normalized.enabled : true,
    created_by: guard.user.id,
  };

  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase
    .from('ai_provider_configs')
    .insert(toInsert)
    .select('*')
    .single();

  if (error) {
    console.error('[admin/ai-providers] POST failed:', error.message);
    return NextResponse.json({ error: 'Failed to create provider configuration.' }, { status: 500 });
  }

  return NextResponse.json({ provider: maskProviderConfig(data as ProviderConfig) }, { status: 201 });
}
