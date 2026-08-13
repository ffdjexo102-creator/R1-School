import { NextRequest, NextResponse } from 'next/server';
import { requireAuth } from '@/lib/auth/rbac';
import { sanitizeAiExperiment } from '@/lib/lab/experimentSchema';
import { getDefinitionByPrompt, EXPERIMENT_SEEDS } from '@/lib/lab/experiments';
import {
  AI_BUILD_MAX_PROMPT_CHARS,
  AI_BUILD_MODEL,
  AI_BUILD_TIMEOUT_MS,
  buildAiWorldSystemPrompt,
  buildResult,
  extractDefinitionJson,
  type AiBuildResult,
  type AiBuildSource,
} from '@/lib/lab/aiWorldBuilder';
import type { ExperimentDefinition } from '@/lib/lab/types';
import { buildWorldEnginePlan } from '@/lib/lab/enginePlan';

// ── AI World Builder endpoint ────────────────────────────────────────────────
// Prompt → NVIDIA NIM (reusing the platform's standard model + key resolution)
// → schema validation → capability analysis → engine plan. The model only
// produces a world specification; the physics is resolved from the capability
// graph (enginePlan) and executed by the LabEngine.

function fallbackDefinition(prompt: string): ExperimentDefinition | null {
  const p = prompt.toLowerCase();
  if (p.includes('pendulum')) return getDefinitionByPrompt('pendulum');
  if (p.includes('spring') || p.includes('oscillat')) return getDefinitionByPrompt('spring-oscillation');
  if (p.includes('projectile') || p.includes('range') || p.includes('launch')) return getDefinitionByPrompt('projectile');
  if (p.includes('force') && (p.includes('accel') || p.includes('mass') || p.includes('frict'))) return getDefinitionByPrompt('force-motion');
  if (p.includes('fall') || p.includes('height') || p.includes('gravity')) return getDefinitionByPrompt('free-fall');
  const any = EXPERIMENT_SEEDS[0];
  return any.build();
}

export async function POST(req: NextRequest) {
  try {
    const auth = await requireAuth();
    if (!auth.ok) return auth.response;

    const body = await req.json();
    const prompt = typeof body?.prompt === 'string' ? body.prompt.trim() : '';
    if (!prompt || prompt.length > AI_BUILD_MAX_PROMPT_CHARS) {
      return NextResponse.json(
        { error: `A short prompt (max ${AI_BUILD_MAX_PROMPT_CHARS} chars) is required.` },
        { status: 400 },
      );
    }

    const apiKey = process.env.NVIDIA_API_KEY || process.env.NEXT_PUBLIC_NVIDIA_API_KEY;
    if (!apiKey || !apiKey.trim() || !apiKey.trim().startsWith('nvapi-')) {
      // No key configured: the deterministic seed is the offline fallback.
      const def = fallbackDefinition(prompt);
      return NextResponse.json(buildResult(def!, 'seed'));
    }

    const payload = {
      model: AI_BUILD_MODEL,
      messages: [
        { role: 'system', content: buildAiWorldSystemPrompt() },
        { role: 'user', content: `Design a physics experiment about: ${prompt}` },
      ],
      temperature: 0.2,
      top_p: 0.9,
      max_tokens: 2500,
      stream: false,
    };

    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), AI_BUILD_TIMEOUT_MS);
    let raw = '';
    try {
      const res = await fetch('https://integrate.api.nvidia.com/v1/chat/completions', {
        method: 'POST',
        headers: {
          Authorization: `Bearer ${apiKey.trim()}`,
          'Content-Type': 'application/json',
        },
        body: JSON.stringify(payload),
        signal: controller.signal,
      });
      clearTimeout(timer);
      if (!res.ok) {
        console.warn('Lab generation NIM error', res.status);
        const def = fallbackDefinition(prompt);
        return NextResponse.json(buildResult(def!, 'seed'));
      }
      const data = await res.json();
      raw = data.choices?.[0]?.message?.content ?? '';
    } catch {
      clearTimeout(timer);
      const def = fallbackDefinition(prompt);
      return NextResponse.json(buildResult(def!, 'seed'));
    }

    const parsed = extractDefinitionJson(raw);
    if (parsed === null) {
      const def = fallbackDefinition(prompt);
      return NextResponse.json(buildResult(def!, 'seed'));
    }

    const checked = sanitizeAiExperiment(parsed);
    if (!checked.ok) {
      console.warn('Lab generation failed validation:', checked.error);
      const def = fallbackDefinition(prompt);
      return NextResponse.json(buildResult(def!, 'seed'));
    }

    return NextResponse.json(buildResult(checked.data, 'ai'));
  } catch (err) {
    console.error('Lab generation route error:', err);
    return NextResponse.json({ error: 'Internal Server Error' }, { status: 500 });
  }
}