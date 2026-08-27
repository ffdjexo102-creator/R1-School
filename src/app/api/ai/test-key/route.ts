import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { probeGeminiKey } from '@/lib/ai/gemini';

export async function POST(req: NextRequest) {
  const csrf = originGuard(req);
  if (csrf) return csrf;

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

    if (!apiKey || !apiKey.trim() || apiKey.trim().length < 15 || apiKey.trim().length > 200) {
      return NextResponse.json(
        { success: false, message: 'Invalid key format. Gemini API keys are 15-200 characters.' },
        { status: 400 }
      );
    }

    const { ok, status } = await probeGeminiKey(apiKey);

    if (ok) {
      return NextResponse.json({
        success: true,
        message: 'Gemini API key authenticated successfully!',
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
      message: 'Network error connecting to Gemini.',
    });
  }
}
