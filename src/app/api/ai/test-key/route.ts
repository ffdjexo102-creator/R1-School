import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { probeOpenRouterKey } from '@/lib/ai/openrouter-probe';

export async function POST(req: NextRequest) {
  // CSRF: reject cross-site requests.
  const csrf = originGuard(req);
  if (csrf) return csrf;

  // Admin-only: this endpoint probes a third-party credential and could be
  // abused as a free key-checking oracle (or quota burner) if left open.
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  const limited = await rateLimit({
    request: req,
    namespace: 'ai-test-key',
    limit: 5,
    windowMs: 60_000,
  });
  if (limited.response) return limited.response;

  try {
    const { apiKey } = await req.json();

    if (!apiKey || !apiKey.trim() || !apiKey.startsWith('sk-or-v1-')) {
      return NextResponse.json(
        { success: false, message: 'Invalid key format. OpenRouter API keys start with "sk-or-v1-".' },
        { status: 400 }
      );
    }

    // Shared probe — upstream errors are logged server-side, never echoed.
    const { ok, status } = await probeOpenRouterKey(apiKey);

    if (ok) {
      return NextResponse.json({
        success: true,
        message: 'OpenRouter API key authenticated successfully!',
      });
    }
    return NextResponse.json({
      success: false,
      message: `Authentication failed (${status}).`,
    });
  } catch (err: any) {
    console.error('Test Key Exception:', err);
    return NextResponse.json({
      success: false,
      message: 'Network error connecting to OpenRouter.',
    });
  }
}