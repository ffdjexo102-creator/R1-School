import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { probeNvidiaKey } from '@/lib/ai/nvidia-probe';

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

    if (!apiKey || !apiKey.trim() || !apiKey.startsWith('nvapi-')) {
      return NextResponse.json(
        { success: false, message: 'Invalid key format. Nvidia API keys start with "nvapi-".' },
        { status: 400 }
      );
    }

    // Shared probe — upstream errors are logged server-side, never echoed.
    const { ok, status } = await probeNvidiaKey(apiKey);

    if (ok) {
      return NextResponse.json({
        success: true,
        message: 'Nvidia API key authenticated successfully with Nvidia NIM!',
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
      message: 'Network error connecting to Nvidia NIM.',
    });
  }
}