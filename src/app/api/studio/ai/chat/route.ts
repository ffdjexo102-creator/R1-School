import { NextRequest, NextResponse } from 'next/server';
import { requireAdmin } from '@/lib/auth/rbac';
import { originGuard } from '@/lib/auth/origin';
import { requireWelcomeCompleted } from '@/lib/r1/guard-server';
import { rateLimit } from '@/lib/rate-limit';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import {
  studioAllowedModelIds,
  fallbackChainFor,
} from '@/features/studio/ai/models';
import { geminiErrorToR1Error, getGeminiFallbackModel, getGeminiModel } from '@/lib/ai/gemini';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

const MAX_MESSAGES = 48;
const MAX_MESSAGE_CHARS = 24_000;
const MAX_TOTAL_CHARS = 120_000;

const RATE_LIMIT_PER_WINDOW = 12;
const RATE_LIMIT_WINDOW_MS = 60_000;

function toGeminiContents(messages: any[]): Array<{ role: string; parts: any[] }> {
  const out: Array<{ role: string; parts: any[] }> = [];
  for (const m of messages) {
    if (typeof m.content !== 'string') continue;
    const role = m.role === 'assistant' ? 'model' : m.role === 'system' ? 'user' : m.role;
    // Studio messages are text-only (no image_url), but handle array just in case
    if (Array.isArray(m.content)) {
      const parts = (m.content as any[]).map((p: any) => {
        if (p.type === 'text') return { text: p.text };
        return null;
      }).filter(Boolean);
      if (parts.length) out.push({ role, parts });
    } else {
      const text = String(m.content);
      if (text.trim()) out.push({ role, parts: [{ text }] });
    }
  }
  return out;
}

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    // R1 Studio Admin-only Beta
    const auth = await requireAdmin();
    if (!auth.ok) return auth.response;

    const limited = await rateLimit({
      request: req,
      namespace: 'studio-ai-chat',
      limit: RATE_LIMIT_PER_WINDOW,
      windowMs: RATE_LIMIT_WINDOW_MS,
      userId: auth.user.id,
    });
    if (limited.response) return limited.response;

    const welcome = await requireWelcomeCompleted(auth.user.id);
    if (!welcome.ok) return welcome.response;

    const body = await req.json().catch(() => null);
    if (!body || typeof body !== 'object') {
      return NextResponse.json({ error: 'Invalid request body.' }, { status: 400 });
    }

    const messages = Array.isArray(body.messages) ? body.messages : [];
    if (messages.length === 0) {
      return NextResponse.json({ error: 'Message history is required.' }, { status: 400 });
    }
    if (messages.length > MAX_MESSAGES) {
      return NextResponse.json({ error: `Too many messages in one request (max ${MAX_MESSAGES}).` }, { status: 413 });
    }

    let totalChars = 0;
    for (const m of messages) {
      const content = typeof m?.content === 'string' ? m.content : '';
      if (typeof m?.role !== 'string' || !['system', 'user', 'assistant'].includes(m.role)) {
        return NextResponse.json({ error: 'Invalid message role.' }, { status: 400 });
      }
      totalChars += content.length;
      if (content.length > MAX_MESSAGE_CHARS) {
        return NextResponse.json({ error: `A message exceeds ${MAX_MESSAGE_CHARS} characters.` }, { status: 413 });
      }
    }
    if (totalChars > MAX_TOTAL_CHARS) {
      return NextResponse.json({ error: 'Conversation exceeds the size budget.' }, { status: 413 });
    }

    const adminProvider = await getActiveProviderConfig().catch(() => null);
    const apiKey = await resolveAiKey();
    if (!apiKey || apiKey.trim().length < 15 || apiKey.trim().length > 200) {
      return NextResponse.json(
        { error: 'Gemini API key is missing or invalid. Connect your AI in Settings to use R1 Studio.', code: 'no-key' },
        { status: 401 }
      );
    }

    const allowed = studioAllowedModelIds();
    if (adminProvider?.model_id) allowed.add(adminProvider.model_id);
    const requested = typeof body.model === 'string' ? body.model : '';
    const primary = allowed.has(requested) ? requested : [...allowed][0];
    const candidateModels = fallbackChainFor(primary).filter((id) => allowed.has(id));
    const effectiveBase = adminProvider?.base_url ? adminProvider.base_url.replace(/\/$/, '') : GEMINI_API_BASE;

    const stream = Boolean(body.stream);
    let lastStatus = 502;
    let lastErrorText = '';

    for (const candidateModel of candidateModels) {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 120_000);
      if (req.signal) req.signal.addEventListener('abort', () => controller.abort(), { once: true });

      let geminiRes: Response;
      // Studio messages may contain system role — extract systemInstruction separately
      const systemInstructionParts: string[] = [];
      const chatContents: any[] = [];
      for (const m of messages) {
        if (m.role === 'system') {
          systemInstructionParts.push(String(m.content));
        } else {
          const role = m.role === 'assistant' ? 'model' : 'user';
          chatContents.push({ role, parts: [{ text: String(m.content) }] });
        }
      }
      const payload: Record<string, unknown> = {
        contents: chatContents,
        generationConfig: { temperature: 0.4, topP: 0.95, maxOutputTokens: 4096 },
      };
      if (systemInstructionParts.length) {
        payload.systemInstruction = { parts: [{ text: systemInstructionParts.join('\n\n') }] };
      }

      const url = `${effectiveBase}/models/${encodeURIComponent(candidateModel)}:${stream ? 'streamGenerateContent' : 'generateContent'}?key=${encodeURIComponent(apiKey.trim())}${stream ? '&alt=sse' : ''}`;

      try {
        geminiRes = await fetch(url, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey.trim() },
          body: JSON.stringify(payload),
          signal: controller.signal,
        });
      } catch {
        clearTimeout(timeout);
        if (req.signal?.aborted) return new Response(null, { status: 499 });
        lastStatus = 408;
        lastErrorText = 'Upstream request timed out.';
        continue;
      }
      clearTimeout(timeout);

      if (geminiRes.ok) {
        if (stream && geminiRes.body) {
          const upstream = geminiRes.body;
          const responseStream = new ReadableStream({
            async start(controller) {
              const reader = upstream.getReader();
              const decoder = new TextDecoder();
              const encoder = new TextEncoder();
              let buffer = '';
              try {
                while (true) {
                  const { done, value } = await reader.read();
                  if (done) {
                    controller.enqueue(encoder.encode(`data: ${JSON.stringify({ done: true, model: candidateModel })}\n\n`));
                    controller.close();
                    break;
                  }
                  if (req.signal?.aborted) {
                    await reader.cancel();
                    controller.close();
                    break;
                  }
                  buffer += decoder.decode(value, { stream: true });
                  const lines = buffer.split('\n');
                  buffer = lines.pop() || '';
                  for (const line of lines) {
                    const trimmed = line.trim();
                    if (!trimmed || !trimmed.startsWith('data: ')) continue;
                    const dataStr = trimmed.slice(6).trim();
                    if (!dataStr || dataStr === '[DONE]') continue;
                    try {
                      const parsed = JSON.parse(dataStr);
                      if (parsed.promptFeedback?.blockReason) {
                        const safety = 'Response blocked by safety filters.';
                        controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: safety } }] })}\n\n`));
                        continue;
                      }
                      const cands = parsed.candidates;
                      if (Array.isArray(cands)) {
                        for (const c of cands) {
                          if (c.finishReason === 'SAFETY') {
                            controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: 'Response blocked by safety filters.' } }] })}\n\n`));
                            continue;
                          }
                          for (const p of c.content?.parts ?? []) {
                            if (typeof p.text === 'string' && p.text) {
                              controller.enqueue(encoder.encode(`data: ${JSON.stringify({ choices: [{ delta: { content: p.text } }] })}\n\n`));
                            }
                          }
                        }
                      }
                    } catch {}
                  }
                }
              } catch {
                try { controller.error(new Error('Stream interrupted')); } catch {}
              }
            },
          });
          return new Response(responseStream, {
            headers: {
              'Content-Type': 'text/event-stream',
              'Cache-Control': 'no-cache',
              Connection: 'keep-alive',
            },
          });
        }

        const data: any = await geminiRes.json();
        if (data.promptFeedback?.blockReason) {
          return NextResponse.json({ error: 'Response blocked by safety filters.' }, { status: 422 });
        }
        const parts = data.candidates?.[0]?.content?.parts ?? [];
        const text = parts.map((p: any) => p.text ?? '').join('');
        return NextResponse.json({
          message: text || '',
          model: candidateModel,
          tokens_used: data.usageMetadata?.totalTokenCount ?? 0,
        });
      }

      lastStatus = geminiRes.status;
      lastErrorText = (await geminiRes.text()).slice(0, 500);

      // Only transient errors warrant fallback — 404/401/403 are permanent for that model/key
      if ([429, 500, 502, 503].includes(geminiRes.status)) continue;
      if (geminiRes.status === 404) {
        console.warn(`[studio-ai-chat] Model ${candidateModel} not found (404) — centralized defaults are now 3.5-flash-lite / 3.1-flash-lite / 3.1-pro / 3.7-flash.`);
      }

      const mapped = geminiErrorToR1Error(geminiRes.status, lastErrorText);
      return NextResponse.json(
        { error: mapped.message },
        { status: mapped.status === 401 ? 401 : 400 }
      );
    }

    return NextResponse.json(
      { error: `All models are currently unavailable${lastErrorText ? '' : '.'} Please retry shortly.` },
      { status: lastStatus || 502 }
    );
  } catch (err) {
    if ((err as any)?.status === 499) return new Response(null, { status: 499 });
    console.error('[studio-ai-chat] exception:', err instanceof Error ? err.message : String(err));
    const mapped = err instanceof Error && (err as any).status ? geminiErrorToR1Error((err as any).status, err.message) : null;
    if (mapped) return NextResponse.json({ error: mapped.message }, { status: mapped.status });
    return NextResponse.json({ error: 'Internal server error during AI execution.' }, { status: 500 });
  }
}
