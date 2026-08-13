import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';

export async function POST(req: NextRequest) {
  // Admin-only: this endpoint probes a third-party credential and could be
  // abused as a free key-checking oracle (or quota burner) if left open.
  const auth = await requireAdmin();
  if (!auth.ok) return auth.response;

  try {
    const { apiKey } = await req.json();

    if (!apiKey || !apiKey.trim() || !apiKey.startsWith('nvapi-')) {
      return NextResponse.json(
        { success: false, message: 'Invalid key format. Nvidia API keys start with "nvapi-".' },
        { status: 400 }
      );
    }

    // Call Nvidia NIM API from server side to bypass CORS
    const nvidiaRes = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
      method: 'POST',
      headers: {
        'Authorization': `Bearer ${apiKey.trim()}`,
        'Content-Type': 'application/json',
      },
      body: JSON.stringify({
        model: 'nvidia/nemotron-3-nano-omni-30b-a3b-reasoning',
        messages: [{ role: 'user', content: 'Respond with "OK"' }],
        max_tokens: 5,
        temperature: 0.1,
      }),
    });

    if (nvidiaRes.ok) {
      return NextResponse.json({
        success: true,
        message: 'Nvidia API key authenticated successfully with Nvidia NIM!',
      });
    } else {
      const errText = await nvidiaRes.text();
      let parsedErr = errText;
      try {
        const jsonErr = JSON.parse(errText);
        parsedErr = jsonErr.detail || jsonErr.message || errText;
      } catch {
        // Keep string
      }
      return NextResponse.json({
        success: false,
        message: `Authentication failed (${nvidiaRes.status}): ${parsedErr}`,
      });
    }
  } catch (err: any) {
    console.error('Test Key Exception:', err);
    return NextResponse.json({
      success: false,
      message: 'Network error connecting to Nvidia NIM.',
    });
  }
}
