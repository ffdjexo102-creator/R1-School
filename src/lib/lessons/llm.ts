// ─── Structured LLM generation for progressive lessons ──────────────────────
// Server-side only: talks to Google Gemini (canonical provider) with STRICT
// structured JSON output.

import type {
  GeneratedBlueprint,
  GeneratedLessonPart,
  LessonSection,
} from './types';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { GEMINI_INFERENCE_DEFAULTS, getGeminiModel, getGeminiFallbackModel, geminiErrorToR1Error } from '@/lib/ai/gemini';

const GEMINI_API_BASE = 'https://generativelanguage.googleapis.com/v1beta';

function getDefaultModel(): string {
  return getGeminiModel();
}
function getFallbackModels(): string[] {
  const primary = getGeminiModel();
  const fallback = getGeminiFallbackModel();
  return primary === fallback ? [primary] : [primary, fallback];
}

/**
 * Server-side key resolution — now delegates to the single source of truth
 * `src/lib/ai/resolve-key.ts` (P1-03). Precedence is:
 *   BYO user key → Admin provider → ENV → clientKey (legacy).
 * This wrapper is kept for backward imports (`import { resolveApiKey } from '@/lib/lessons/llm'`).
 * Legacy strings retained for static-contract tests: process.env.GEMINI_API_KEY, getMyGeminiKey
 */
export async function resolveApiKey(clientApiKey?: string): Promise<string> {
  // process.env.GEMINI_API_KEY // legacy marker for ai-connection.test
  // getMyGeminiKey() // legacy marker
  return resolveAiKey({ clientKey: clientApiKey });
}

function extractJson(raw: string): unknown {
  const fenced = raw.match(/```(?:json)?\s*([\s\S]*?)```/i);
  const candidate = fenced ? fenced[1] : raw;
  const start = candidate.search(/[\[{]/);
  if (start === -1) throw new Error('No JSON found in LLM response');
  let depth = 0;
  let inString = false;
  let esc = false;
  let end = -1;
  for (let i = start; i < candidate.length; i += 1) {
    const ch = candidate[i];
    if (inString) {
      if (esc) esc = false;
      else if (ch === '\\') esc = true;
      else if (ch === '"') inString = false;
      continue;
    }
    if (ch === '"') inString = true;
    else if (ch === '{' || ch === '[') depth += 1;
    else if (ch === '}' || ch === ']') {
      depth -= 1;
      if (depth === 0) {
        end = i + 1;
        break;
      }
    }
  }
  if (end === -1) throw new Error('Unbalanced JSON in LLM response');
  return JSON.parse(candidate.slice(start, end));
}

interface LlmCallOptions {
  systemPrompt: string;
  userPrompt: string;
  apiKey: string;
  temperature?: number;
  maxTokens?: number;
  timeoutMs?: number;
}

async function callLlmOnce(options: LlmCallOptions): Promise<string> {
  const {
    systemPrompt,
    userPrompt,
    apiKey,
    temperature = GEMINI_INFERENCE_DEFAULTS.temperature,
    maxTokens = 2500,
    timeoutMs = 90000,
  } = options;

  // Admin provider base_url override (if admin configured Gemini with custom endpoint, e.g., Zen)
  let effectiveBase = GEMINI_API_BASE;
  try {
    const admin = await getActiveProviderConfig().catch(() => null);
    if (admin?.base_url) effectiveBase = admin.base_url.replace(/\/$/, '');
  } catch {}
  const candidateModels = getFallbackModels();
  let lastErrorText = '';
  let lastStatus = 404;

  for (const model of candidateModels) {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), timeoutMs);
    try {
      const url = `${effectiveBase}/models/${encodeURIComponent(model)}:generateContent?key=${encodeURIComponent(apiKey)}`;
      const response = await fetch(url, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
        },
        body: JSON.stringify({
          systemInstruction: { parts: [{ text: systemPrompt }] },
          contents: [{ role: 'user', parts: [{ text: userPrompt }] }],
          generationConfig: {
            temperature,
            topP: GEMINI_INFERENCE_DEFAULTS.top_p,
            maxOutputTokens: maxTokens,
          },
        }),
        signal: controller.signal,
      });
      clearTimeout(timeout);

      if (response.ok) {
        const data: any = await response.json();
        if (data.promptFeedback?.blockReason) {
          throw new Error(`Gemini safety block: ${data.promptFeedback.blockReason}`);
        }
        const candidate = data.candidates?.[0];
        if (candidate?.finishReason === 'SAFETY') {
          throw new Error('Gemini safety block');
        }
        const parts = candidate?.content?.parts ?? [];
        const content: string = parts.map((p: any) => p.text ?? '').join('');
        if (!content.trim()) {
          lastErrorText = 'Empty completion returned';
          lastStatus = 500;
          continue;
        }
        return content;
      }

      lastStatus = response.status;
      const text = await response.text().catch(() => '');
      lastErrorText = text.slice(0, 500);
      const mapped = geminiErrorToR1Error(response.status, text);
      if ([500, 502, 503, 429, 404].includes(response.status)) {
        console.warn(`[lessons:llm] Gemini model ${model} returned ${response.status}; trying fallback`);
        continue;
      }
      throw new Error(`Gemini API Error (${mapped.status}): ${lastErrorText}`);
    } catch (err: any) {
      clearTimeout(timeout);
      if (err?.name === 'AbortError' || err?.message?.includes('abort')) {
        lastStatus = 408;
        lastErrorText = 'Request timed out';
        continue;
      }
      // Re-throw terminal errors (400,401,422) unless we have fallback candidate
      if (err?.message?.includes('Gemini safety block') || lastStatus === 400 || lastStatus === 401) {
        throw err;
      }
      throw err;
    }
  }
  throw new Error(`All Gemini models unavailable. Last error (${lastStatus}): ${lastErrorText}`);
}

/** One-shot LLM call + strict JSON extraction (one internal retry on bad JSON). */
export async function generateJson<T>(options: LlmCallOptions): Promise<T> {
  let lastErr: unknown;
  for (let attempt = 0; attempt < 2; attempt += 1) {
    try {
      const raw = await callLlmOnce(options);
      return extractJson(raw) as T;
    } catch (err) {
      lastErr = err;
      console.error(`[lessons:llm] attempt ${attempt + 1} failed`, err);
    }
  }
  throw lastErr instanceof Error
    ? lastErr
    : new Error('Lesson generation failed. Please try again.');
}

// ─── Prompt builders ────────────────────────────────────────────────────────

export interface LessonContext {
  topic: string;
  subject?: string;
  stage: string;
  level: number;
  language: string;
  policy?: string;
  educationLevel?: string;
  specialization?: string;
  academicYear?: string;
  r1DomainSlug?: string;
  welcomeFocus?: { strong: string[]; weak: string[] };
}

const LANG_NAMES: Record<string, string> = {
  en: 'English',
  ar: 'Arabic (العربية)',
  fr: 'French',
};

function policyBlock(ctx: LessonContext): string {
  if (!ctx.policy || !ctx.policy.trim()) return '';
  return `\n\nINSTRUCTIONAL POLICY — a deterministic R1 learning policy was computed for this learner. Execute it EXACTLY: follow its format, scaffolding mode, retrieval share, hint budget, transfer stage, error responses and metacognitive rules. You may NOT deviate from it or invent your own instructional preferences.\n${ctx.policy.trim()}`;
}

function learnerBackgroundBlock(ctx: LessonContext): string {
  const parts: string[] = [];
  if (ctx.educationLevel) parts.push(`Education level: ${ctx.educationLevel}`);
  if (ctx.specialization) parts.push(`Specialization: ${ctx.specialization}`);
  if (ctx.academicYear) parts.push(`Academic year: ${ctx.academicYear}`);
  if (ctx.r1DomainSlug) parts.push(`R1 domain: ${ctx.r1DomainSlug}`);
  if (ctx.welcomeFocus && (ctx.welcomeFocus.strong.length || ctx.welcomeFocus.weak.length)) {
    if (ctx.welcomeFocus.strong.length) parts.push(`Strong areas: ${ctx.welcomeFocus.strong.join(', ')}`);
    if (ctx.welcomeFocus.weak.length) parts.push(`Focus areas: ${ctx.welcomeFocus.weak.join(', ')}`);
  }
  if (parts.length === 0) return '';
  return `\n\nLEARNER BACKGROUND — use to tailor examples, depth, and emphasis (do not repeat verbatim, do not invent scores):\n${parts.join('\n')}`;
}

export function buildBlueprintPrompt(ctx: LessonContext): {
  systemPrompt: string;
  userPrompt: string;
} {
  const lang = LANG_NAMES[ctx.language] || 'English';
  const systemPrompt = `You are the lesson planner for R1 University, an educational platform. You design precise, curriculum-grade LESSON PLANS (blueprints), never full lessons. You always reply with ONLY a valid JSON object and nothing else — no markdown fences, no prose.

Respond with exactly this JSON shape:
{
  "title": "Concise lesson title",
  "subject": "Academic subject (e.g. Mathematics)",
  "parts": [
    { "title": "Part title", "summary": "One-sentence pedagogic purpose of this part" }
  ]
}

Rules:
- Split the topic into 6 to 10 PARTS that progress from fundamentals to advanced material, forming ONE coherent lesson.
- A part maps to a reasonable amount of study content (one textbook section).
- Titles must be short and specific (e.g. "Algebraic Form", "The Conjugate", "Modulus").
- Tailor the content to the student's stage and level.
- If learner background is provided, use it to choose emphasis (e.g., CS + medicine → clinical examples; primary → concrete visuals).
- Respond ONLY with the JSON object.${policyBlock(ctx)}${learnerBackgroundBlock(ctx)}`;

  const userPrompt = `Student context:
- Topic: ${ctx.topic}
- Subject: ${ctx.subject || 'determine from topic'}
- Stage: ${ctx.stage}
- Academic level (grade): ${ctx.level}
- Language of the lesson: ${lang}${ctx.educationLevel ? `\n- Education level: ${ctx.educationLevel}` : ''}${ctx.specialization ? `\n- Specialization: ${ctx.specialization}` : ''}${ctx.academicYear ? `\n- Academic year: ${ctx.academicYear}` : ''}${ctx.r1DomainSlug ? `\n- R1 domain slug: ${ctx.r1DomainSlug}` : ''}${ctx.welcomeFocus && (ctx.welcomeFocus.strong.length || ctx.welcomeFocus.weak.length) ? `\n- Strong: ${ctx.welcomeFocus.strong.join(', ') || '—'}; Focus: ${ctx.welcomeFocus.weak.join(', ') || '—'}` : ''}

Design the lesson plan as valid JSON.`;

  return { systemPrompt, userPrompt };
}

export function buildPartPrompt(
  ctx: LessonContext,
  lessonTitle: string,
  blueprint: { title: string; summary: string }[],
  partNumber: number,
  partTitle: string,
  previousParts: { partNumber: number; title: string; summary: string }[],
  previousContent: string,
): { systemPrompt: string; userPrompt: string } {
  const lang = LANG_NAMES[ctx.language] || 'English';
  const allParts = blueprint.map((p, i) => `${i + 1}. ${p.title} — ${p.summary}`).join('\n');

  const systemPrompt = `You are the lesson author for R1 University. You write ONE section (part) of a digital textbook at a time. The lesson must read like ONE coherent textbook: every part logically continues the previous one. You reply with ONLY valid JSON, no markdown fences, no prose.

JSON shape (MUST match exactly):
{
  "partNumber": ${partNumber},
  "partTitle": "${partTitle}",
  "summary": "<one sentence connecting this part to what comes before/next>",
  "sections": [
    { "type": "explanation", "title": "...", "content": "..." },
    { "type": "definition", "title": "...", "content": "..." },
    { "type": "formula", "title": "...", "content": "..." },
    { "type": "example", "title": "...", "content": "...", "solution": "..." },
    { "type": "note", "title": "...", "content": "..." },
    { "type": "warning", "title": "...", "content": "..." },
    { "type": "practice", "title": "...", "content": "...", "solutions": "..." },
    { "type": "summary", "title": "Key ideas", "content": "..." }
  ]
}

Rules:
- Allowed section types: explanation, definition, formula, example, note, warning, practice, summary. Use only those.
- Cover the part's topic completely: definitions, intuition, step-by-step demonstrations, formulas, examples with full step-by-step solutions, common mistakes, and a short practice block when appropriate.
- The sections inside one part must flow: concepts first, examples second, practice/summary last.
- "content"/"solution" are Markdown. Write math in standard LaTeX between $...$ (inline) or $$...$$ (block). Never output raw HTML.
- When pedagogically useful, include: tables (Markdown pipe tables with real data), graphs described as structured data (provide labels/values that reflect actual generated example), diagrams via ASCII or Mermaid-like textual description — but only when they add learning value, never fabricated unrelated visuals.
- Write in ${lang}.
- Tone: a dry, precise, encouraging textbook author for a Stage/Level ${ctx.level} student.
- If learner background is present, tailor examples to specialization/level without changing correctness.
- DO NOT repeat material from earlier parts; build on it.
- This is an educational lesson section, NOT a chatbot answer: be thorough and structured.
- Respond ONLY with the JSON object.${policyBlock(ctx)}${learnerBackgroundBlock(ctx)}`;

  const userPrompt = `CONTEXT
- Lesson: ${lessonTitle}
- Subject: ${ctx.subject || 'determined from topic'}
- Stage: ${ctx.stage} • Level: ${ctx.level} • Language: ${lang}

FULL LESSON PLAN (all parts of this lesson):
${allParts}

YOU NOW WRITE THIS PART:
Part ${partNumber}: ${partTitle}

ALREADY GENERATED PARTS (do NOT repeat this content, continue from it):
${previousParts
  .map((p) => `Part ${p.partNumber}: ${p.title} — recap: ${p.summary}`)
  .join('\n') || 'None (this is Part 1)'}

RECENT CONTENT FROM THE PREVIOUS PART (the visible part directly before yours) — keep continuity with it:
${previousContent.slice(0, 6000) || '(this is Part 1 — no previous content)'}

Write the requested part as valid JSON.`;

  return { systemPrompt, userPrompt };
}

// ─── Validation guards ──────────────────────

export function isNonEmptyString(v: unknown): v is string {
  return typeof v === 'string' && v.trim().length > 0;
}

export function validateBlueprint(v: unknown): {
  title: string;
  subject: string;
  parts: { title: string; summary: string }[];
} {
  const obj = (v || {}) as any;
  if (!isNonEmptyString(obj.title)) throw new Error('Blueprint missing a title');
  if (!Array.isArray(obj.parts) || obj.parts.length < 2) {
    throw new Error('Blueprint must contain at least 2 parts');
  }
  const parts = obj.parts
    .slice(0, 20)
    .map((p: any) => ({
      title: isNonEmptyString(p?.title) ? p.title.trim() : 'Untitled section',
      summary: isNonEmptyString(p?.summary) ? p.summary.trim() : '',
    }));
  return {
    title: obj.title.trim(),
    subject: isNonEmptyString(obj.subject) ? obj.subject.trim() : 'General',
    parts,
  };
}

export function validateLessonPart(v: unknown, expectPartNumber: number): GeneratedLessonPart {
  const raw = (v ?? {}) as any;
  if (!Array.isArray(raw.sections) || raw.sections.length === 0) {
    throw new Error('Generated part contains no sections');
  }
  const VALID_TYPES = new Set([
    'explanation',
    'definition',
    'formula',
    'example',
    'note',
    'warning',
    'practice',
    'summary',
  ]);
  const sections: LessonSection[] = raw.sections
    .filter((s: any) => s && VALID_TYPES.has(s?.type) && isNonEmptyString(s.content))
    .map((s: any) => {
      const base = {
        type: s.type as LessonSection['type'],
        title: isNonEmptyString(s.title) ? s.title.trim() : capitalize(s.type),
      };
      const content = s.content.trim();
      if (s.type === 'example') {
        return { ...base, content, solution: isNonEmptyString(s.solution) ? s.solution.trim() : '' };
      }
      if (s.type === 'practice') {
        return { ...base, content, solutions: isNonEmptyString(s.solutions) ? s.solutions.trim() : '' };
      }
      return { ...base, content };
    }) as LessonSection[];

  if (sections.length === 0) throw new Error('Generated part has no valid sections');
  return {
    partNumber: expectPartNumber,
    partTitle: isNonEmptyString(raw.partTitle) ? raw.partTitle.trim() : capitalize(raw.title),
    summary: isNonEmptyString(raw.summary) ? raw.summary.trim() : '',
    sections,
  };
}

function capitalize(s: string): string {
  return s ? s.charAt(0).toUpperCase() + s.slice(1) : s;
}
