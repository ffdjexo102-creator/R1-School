import { NextRequest, NextResponse } from 'next/server';
import { z } from 'zod';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { rateLimit } from '@/lib/rate-limit';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { callGemini } from '@/lib/ai/gemini';
import { runCompletion } from '@/lib/ai/runtime';
import { resolveRequestModel } from '@/lib/ai/model-selection.server';
import {
  EDUCATION_LEVELS,
  SPECIALIZATIONS,
  UNIVERSITY_YEARS,
  type WelcomeQuestion,
  type WelcomeMCQuestion,
} from '@/lib/r1/education';
import { apiError } from '@/lib/api-error';

export const runtime = 'nodejs';

const RequestSchema = z.object({
  firstName: z.string().trim().min(1).max(60),
  lastName: z.string().trim().min(1).max(60),
  educationLevel: z.enum(['primary', 'middle', 'secondary', 'baccalaureate', 'university', 'other']),
  specialization: z.string().trim().max(80).optional().nullable(),
  academicYear: z.string().trim().max(20).optional().nullable(),
});

// ── Validation for generated questions — 3 types share one model ─────────
const OrderingQuestionSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(80).optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.literal('ordering'),
  prompt: z.string().trim().min(10).max(2000),
  items: z.array(z.object({ id: z.string().trim().min(1).max(10), text: z.string().trim().min(1).max(500) })).min(3).max(6),
  correct_order: z.array(z.string().trim().min(1).max(10)).min(3).max(6),
  explanation: z.string().trim().min(5).max(2000),
});

const MatchingQuestionSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(80).optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.literal('matching'),
  prompt: z.string().trim().min(10).max(2000),
  left_items: z.array(z.object({ id: z.string().trim().min(1).max(10), text: z.string().trim().min(1).max(400) })).min(2).max(5),
  right_items: z.array(z.object({ id: z.string().trim().min(1).max(10), text: z.string().trim().min(1).max(400) })).min(2).max(5),
  correct_pairs: z.array(z.object({ leftId: z.string().trim().min(1).max(10), rightId: z.string().trim().min(1).max(10) })).min(2).max(5),
  explanation: z.string().trim().min(5).max(2000),
});

const MCQuestionSchema = z.object({
  subject: z.string().trim().min(1).max(80),
  topic: z.string().trim().min(1).max(80).optional(),
  difficulty: z.number().int().min(1).max(5),
  question_type: z.enum(['multiple_choice', 'passage']),
  prompt: z.string().trim().min(10).max(2000),
  passage: z.string().trim().max(3000).optional(),
  options: z.array(z.string().trim().min(1).max(500)).length(4),
  correct_answer: z.number().int().min(0).max(3),
  explanation: z.string().trim().min(5).max(2000),
});

const GeneratedQuestionSchema = z.discriminatedUnion('question_type', [
  MCQuestionSchema,
  OrderingQuestionSchema,
  MatchingQuestionSchema,
]);

const GeneratedPayloadSchema = z.object({
  questions: z.array(GeneratedQuestionSchema).min(8).max(12),
});

function fallbackQuestions(ctx: z.infer<typeof RequestSchema>): WelcomeQuestion[] {
  const isUni = ctx.educationLevel === 'university' || ctx.educationLevel === 'other';
  const spec = ctx.specialization ? SPECIALIZATIONS.find((s) => s.slug === ctx.specialization)?.name ?? ctx.specialization : null;
  const yearLabel = ctx.academicYear ? UNIVERSITY_YEARS.find((y) => y.id === ctx.academicYear)?.label ?? ctx.academicYear : null;

  if (isUni && spec) {
    // Specialized fallback: 10 questions primarily in specialization + 2 foundational
    const base: Omit<WelcomeMCQuestion, 'id'>[] = [
      {
        subject: spec,
        topic: 'Fundamentals',
        difficulty: 2,
        question_type: 'multiple_choice',
        prompt: `In ${spec}, which concept best describes the foundational principle that underpins most introductory ${yearLabel ?? 'undergraduate'} work in this field?`,
        options: [
          'Core theoretical model taught in first-year courses',
          'An unrelated historical anecdote',
          'A deprecated technique no longer used',
          'A purely administrative procedure',
        ],
        correct_answer: 0,
        explanation: 'The core theoretical model is the foundation for further study.',
      },
      {
        subject: spec,
        topic: 'Applied reasoning',
        difficulty: 3,
        question_type: 'multiple_choice',
        prompt: `A ${spec} student in ${yearLabel ?? 'year 2'} must solve a practical problem in their field. Which approach demonstrates transfer of knowledge?`,
        options: [
          'Copying a previous answer without adaptation',
          'Applying the core principle to a novel context and checking assumptions',
          'Guessing based on surface features',
          'Avoiding the problem entirely',
        ],
        correct_answer: 1,
        explanation: 'Transfer is applying principles to novel contexts thoughtfully.',
      },
      {
        subject: spec,
        topic: 'Methodology',
        difficulty: 3,
        question_type: 'passage',
        passage:
          'A researcher in your field publishes a study with a small sample, no control group, and claims strong generalizability. The paper is popular on social media.',
        prompt: 'What is the most important limitation to address before accepting the claim?',
        options: [
          'The social media popularity confirms validity',
          'Lack of control and small sample undermine causal and general claims',
          'Only the writing quality matters',
          'Funding source alone determines validity',
        ],
        correct_answer: 1,
        explanation: 'Methodological limits must be addressed before accepting broad claims.',
      },
      {
        subject: spec,
        topic: 'Analysis',
        difficulty: 3,
        question_type: 'multiple_choice',
        prompt: `In ${spec}, two competing models explain the same data. How should you decide?`,
        options: [
          'Choose the model with the prettier diagram',
          'Compare predictive accuracy, parsimony, and falsifiability on new data',
          'Choose the older model by default',
          'Avoid comparing models',
        ],
        correct_answer: 1,
        explanation: 'Model comparison uses prediction, parsimony, and falsifiability.',
      },
      {
        subject: spec,
        topic: 'Ethics',
        difficulty: 2,
        question_type: 'multiple_choice',
        prompt: `An ethical dilemma in ${spec} involves trade-offs between participants' welfare and research progress. The best first step is:`,
        options: [
          'Ignore welfare for speed',
          'Apply the relevant ethical framework, identify stakeholders, and seek oversight',
          'Hide the dilemma from reviewers',
          'Proceed without review',
        ],
        correct_answer: 1,
        explanation: 'Ethical reasoning requires frameworks, stakeholders, and oversight.',
      },
      {
        subject: spec,
        topic: 'Communication',
        difficulty: 2,
        question_type: 'multiple_choice',
        prompt: 'When presenting results in your field, what makes an argument persuasive?',
        options: [
          'Jargon without evidence',
          'Clear evidence, honest limits, and reproducible reasoning',
          'Emotional appeal alone',
          'Length alone',
        ],
        correct_answer: 1,
        explanation: 'Strong arguments combine evidence, limits, and reproducibility.',
      },
      {
        subject: spec,
        topic: 'Quantitative reasoning',
        difficulty: 3,
        question_type: 'multiple_choice',
        prompt: 'A dataset in your field shows correlation between two variables. What is the correct interpretation?',
        options: [
          'Correlation proves causation',
          'Correlation suggests a relationship that needs controlled investigation',
          'Correlation is meaningless',
          'Correlation should be ignored',
        ],
        correct_answer: 1,
        explanation: 'Correlation warrants further controlled investigation.',
      },
      {
        subject: spec,
        topic: 'Design',
        difficulty: 4,
        question_type: 'multiple_choice',
        prompt: `Design a small project in ${spec} for a ${yearLabel ?? 'second-year'} student. What matters most?`,
        options: [
          'Feasibility, clear objectives, appropriate methods, and evaluation criteria',
          'Choosing the hardest possible topic regardless of resources',
          'Copying a project verbatim',
          'No planning needed',
        ],
        correct_answer: 0,
        explanation: 'Good project design balances feasibility, objectives, methods, and evaluation.',
      },
      {
        subject: 'Mathematics',
        topic: 'Foundational',
        difficulty: 2,
        question_type: 'multiple_choice',
        prompt: 'If 3x - 5 = 16, what is x?',
        options: ['5', '7', '9', '11'],
        correct_answer: 1,
        explanation: '3x = 21, so x = 7.',
      },
      {
        subject: 'Critical thinking',
        topic: 'Reasoning',
        difficulty: 2,
        question_type: 'multiple_choice',
        prompt: 'Which is an example of a well-formed argument?',
        options: [
          'A claim with no evidence',
          'A claim supported by relevant evidence and a warrant linking them',
          'Repeating the claim louder',
          'Citing popularity alone',
        ],
        correct_answer: 1,
        explanation: 'Well-formed arguments link claim, evidence, and warrant.',
      },
    ];
    return base.map((q, i) => ({ ...q, id: `welcome-fallback-uni-${i}-${Date.now()}` }));
  }

  // General academic assessment (primary/middle/secondary/baccalaureate): 10 questions across subjects
  const general: Omit<WelcomeMCQuestion, 'id'>[] = [
    {
      subject: 'Mathematics',
      topic: 'Arithmetic',
      difficulty: 1,
      question_type: 'multiple_choice',
      prompt: 'What is 7 × 8?',
      options: ['54', '56', '64', '72'],
      correct_answer: 1,
      explanation: '7 × 8 = 56.',
    },
    {
      subject: 'Mathematics',
      topic: 'Fractions',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'Which is largest: 1/2, 2/5, 3/7, 5/9?',
      options: ['1/2', '2/5', '3/7', '5/9'],
      correct_answer: 3,
      explanation: '5/9 ≈ 0.556 is the largest.',
    },
    {
      subject: 'Physics',
      topic: 'Motion',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'A car travels 60 km in 1.5 hours. What is its average speed?',
      options: ['30 km/h', '40 km/h', '60 km/h', '90 km/h'],
      correct_answer: 1,
      explanation: '60 ÷ 1.5 = 40 km/h.',
    },
    {
      subject: 'Science',
      topic: 'Biology',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'Which organ is responsible for pumping blood?',
      options: ['Lung', 'Brain', 'Heart', 'Kidney'],
      correct_answer: 2,
      explanation: 'The heart pumps blood through the circulatory system.',
    },
    {
      subject: 'History',
      topic: 'General',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'The Renaissance is most associated with:',
      options: ['A revival of art and learning in Europe', 'The invention of gunpowder in China', 'Early Antarctic exploration', 'The industrial mining boom'],
      correct_answer: 0,
      explanation: 'The Renaissance revived art, science, and classical learning in Europe.',
    },
    {
      subject: 'Geography',
      topic: 'Physical',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'Which line divides Earth into Northern and Southern Hemispheres?',
      options: ['Prime Meridian', 'Equator', 'Tropic of Cancer', 'Arctic Circle'],
      correct_answer: 1,
      explanation: 'The Equator divides the hemispheres.',
    },
    {
      subject: 'Languages',
      topic: 'Reading comprehension',
      difficulty: 3,
      question_type: 'passage',
      passage:
        'Libraries have long been more than storehouses of books. In many communities they act as quiet classrooms, where anyone can learn without fee or formal enrollment. The librarian’s role has shifted from guardian of collections to guide for inquiry — helping visitors turn curiosity into structured questions.',
      prompt: 'What is the main idea of the passage?',
      options: [
        'Libraries are outdated',
        'Libraries support open learning and inquiry beyond just storing books',
        'Only books matter in libraries',
        'Librarians no longer work in libraries',
      ],
      correct_answer: 1,
      explanation: 'The passage emphasizes libraries as open learning spaces and librarians as guides.',
    },
    {
      subject: 'Science',
      topic: 'Chemistry',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'H2O is the chemical formula for:',
      options: ['Hydrogen peroxide', 'Water', 'Carbon dioxide', 'Salt'],
      correct_answer: 1,
      explanation: 'H2O is water.',
    },
    {
      subject: 'Mathematics',
      topic: 'Algebra',
      difficulty: 3,
      question_type: 'multiple_choice',
      prompt: 'Solve for x: 2x + 3 = 11',
      options: ['2', '4', '6', '8'],
      correct_answer: 1,
      explanation: '2x = 8, so x = 4.',
    },
    {
      subject: 'History',
      topic: 'Civics',
      difficulty: 2,
      question_type: 'multiple_choice',
      prompt: 'A democratic system is distinguished by:',
      options: [
        'Rule by a single unelected authority',
        'Citizen participation and accountability of leaders',
        'No laws or institutions',
        'Decisions made only by chance',
      ],
      correct_answer: 1,
      explanation: 'Democracy involves participation and accountability.',
    },
  ];
  return general.map((q, i) => ({ ...q, id: `welcome-fallback-gen-${i}-${Date.now()}` }));
}

async function resolveApiKey(): Promise<string> {
  // P1-03: single source of truth — see src/lib/ai/resolve-key.ts
  return resolveAiKey();
}

export async function POST(req: NextRequest) {
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const getUserResult = await supabase.auth.getUser();
    const gErr: any = (getUserResult as any).error;
    if (gErr && gErr.name === 'AuthRetryableFetchError' && gErr.status === 0) {
      console.warn('[welcome/generate] Supabase Auth endpoint temporarily unreachable — returning 503');
      return NextResponse.json({ error: 'Service temporarily unavailable — please retry' }, { status: 503 });
    }
    const user = getUserResult.data.user;
    if (!user) return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });

    const limited = await rateLimit({
      request: req,
      namespace: 'welcome-generate',
      limit: 8,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json().catch(() => ({}));
    const parsed = RequestSchema.safeParse(body);
    if (!parsed.success) {
      return NextResponse.json({ error: 'Invalid request', details: parsed.error.flatten() }, { status: 400 });
    }
    const ctx = parsed.data;

    // Validate specialization/year when required
    if ((ctx.educationLevel === 'university' || ctx.educationLevel === 'other') && ctx.specialization) {
      const valid = SPECIALIZATIONS.some((s) => s.slug === ctx.specialization);
      if (!valid) return NextResponse.json({ error: 'Invalid specialization' }, { status: 400 });
    }
    if (ctx.academicYear) {
      const valid = UNIVERSITY_YEARS.some((y) => y.id === ctx.academicYear);
      if (!valid) return NextResponse.json({ error: 'Invalid academic year' }, { status: 400 });
    }

    const levelInfo = EDUCATION_LEVELS.find((l) => l.id === ctx.educationLevel)!;
    const specInfo = ctx.specialization ? SPECIALIZATIONS.find((s) => s.slug === ctx.specialization) : null;
    const yearInfo = ctx.academicYear ? UNIVERSITY_YEARS.find((y) => y.id === ctx.academicYear) : null;

    // Model selection: raw body.model (RequestSchema strips unknown keys).
    // Explicit invalid → 400; otherwise feature preference → global default.
    const selection = await resolveRequestModel({ feature: 'welcome', requested: body.model });
    if (selection.error) {
      return NextResponse.json({ error: selection.error.message, code: selection.error.code }, { status: selection.error.status });
    }

    // Build structured Gemini prompt
    const isUni = ctx.educationLevel === 'university' || ctx.educationLevel === 'other';
    const systemPrompt = `You are the assessment designer for R1 University, a premium educational platform.
You generate a SHORT personalized diagnostic assessment as STRICT JSON — no markdown, no prose, no fences.

You must output a single JSON object:
{
  "questions": [
    {
      "subject": "string — academic subject, e.g. Mathematics, Physics, History, Biology, Chemistry, Geography, Languages, etc. For university specialized assessments use the specialization as primary subject but include 1-2 foundational subjects if useful.",
      "topic": "string — short topic label",
      "difficulty": 1 | 2 | 3 | 4 | 5,
      "question_type": "multiple_choice" | "passage" | "ordering" | "matching",
      "prompt": "string — the question stem. For passage type, this is the QUESTION about the passage (not the passage itself).",
      "passage": "string — ONLY for passage type: a 70-110 word passage to read. Omit otherwise.",
      "options": ["A","B","C","D"] — ONLY for multiple_choice/passage: exactly 4 plausible options, first-letter capitalized, concise, mutually exclusive,
      "correct_answer": 0 | 1 | 2 | 3 — ONLY for multiple_choice/passage: index of correct option,
      "items": [{"id":"1","text":"..."}] — ONLY for ordering: 3-6 items in SHUFFLED order (student sees this order), ids "1".."n",
      "correct_order": ["3","1","2",...] — ONLY for ordering: permutation of ids in CORRECT sequence (same length as items),
      "left_items": [{"id":"l1","text":"..."}] — ONLY for matching (2-5),
      "right_items": [{"id":"r1","text":"..."}] — ONLY for matching (same length, shuffled),
      "correct_pairs": [{"leftId":"l1","rightId":"r2"}] — ONLY for matching: one per left item, bijective,
      "explanation": "string — one-sentence explanation shown after submission (never before)"
    }
  ]
}

Rules:
- Generate EXACTLY 10 questions in ONE batch (not one-by-one).
- For PRIMARY/MIDDLE/SECONDARY/BACCALAUREATE: cover MULTIPLE subjects broadly — Mathematics, Physics, Science, History, Geography, Languages, Chemistry. Do NOT make all 10 about one subject. The goal is a broad academic snapshot.
- For UNIVERSITY / SPECIALIZED: primarily reflect the student's specialization and year, with 1-2 foundational cross-subject items where appropriate. Adapt difficulty to year: year 1 = difficulty 2-3, year 3-4 = 3-4, master/phd = 3-5.
- Include EXACTLY 2 passage-type questions (reading comprehension / text interpretation) among the 10.
- Prefer a natural mix: ~6-7 multiple_choice/passage, ~1-2 ordering (ideal for chronological events, scientific procedures, mathematical steps), ~1-2 matching (ideal for term→definition, person→achievement, formula→meaning, cause→effect, vocabulary→translation). Select type by educational appropriateness — do NOT randomly replace MCQs and do NOT make all ordering/matching.
- Ordering: prompt = instruction like "Arrange in correct order"; items = shuffled; correct_order = ids in correct order. Example steps for solving $x^2+3x+2=0$.
- Matching: prompt = instruction like "Match each term to its definition"; pairs are leftId→rightId; use concise left/right texts.
- Mathematics: always use LaTeX delimiters $inline$ and $$block$$ for fractions, exponents $x^2$, roots $\\sqrt{x+1}$, integrals $\\int_0^1 x^2 dx$, etc. Arabic + math: example "حل المعادلة: $x^2+3x+2=0$" — math stays LTR isolated via $...$.
- Arabic: when the learner's context suggests Arabic, write prompt/items naturally in Arabic (RTL) but keep math/code/URLs in $...$ / \`...\` LTR isolated.
- Every question must have: prompt, explanation, subject, difficulty, question_type PLUS its type-specific fields (options/correct_answer for MC; items/correct_order for ordering; left/right/correct_pairs for matching).
- Make options/pairs plausible and unambiguous; exactly one correct mapping/order.
- Do NOT fabricate user data. Base difficulty and subjects ONLY on the provided context.
- Respond ONLY with the JSON object. No markdown fences, no commentary.`;

    const userPrompt = `Learner context (use to tailor subjects and difficulty):
- First name: ${ctx.firstName}
- Last name: ${ctx.lastName}
- Education level: ${levelInfo.label} (${levelInfo.id}) — ${levelInfo.description}
- Specialization: ${specInfo ? `${specInfo.name} (${specInfo.slug}) — ${specInfo.description}` : 'none (general assessment)'}
- Academic year: ${yearInfo ? `${yearInfo.label} (${yearInfo.id})` : 'not applicable'}

Generate the 10-question assessment as strict JSON now.`;

    let rawText = '';
    try {
      // Provider layer first: honors the account's combo / default / saved
      // models and this feature's selection. Null → nothing configured yet.
      const outcome = await runCompletion({
        systemInstruction: systemPrompt,
        messages: [{ role: 'user', content: userPrompt }],
        model: selection.model,
        temperature: 0.6,
        maxTokens: 4000,
        timeoutMs: 30000,
      });
      if (outcome?.text?.trim()) {
        rawText = outcome.text;
      } else if (outcome) {
        throw new Error('AI returned an empty completion.');
      } else {
        // Unconfigured — the legacy Gemini path runs unchanged, including the
        // no-key offline fallback marked insufficient_evidence (P1-04).
        const apiKey = await resolveApiKey();
        if (!apiKey) {
          const fallback = fallbackQuestions(ctx);
          return NextResponse.json({
            questions: fallback,
            source: 'fallback',
            reason: 'no_api_key',
            insufficient_evidence: true,
            warning:
              'AI assessment unavailable — this is an offline general placement, not a diagnostic. Connect your AI and retry for an accurate specialized placement. Your result will be saved but not treated as high-confidence domain evidence.',
          });
        }
        const result = await callGemini({
          apiKey,
          systemInstruction: systemPrompt,
          messages: [{ role: 'user', content: userPrompt }],
          temperature: 0.6,
          max_tokens: 4000,
          timeoutMs: 30000,
        });
        rawText = result.text;
      }
    } catch (err: any) {
      console.error('[welcome/generate] Gemini call failed:', err?.message ?? err);
      const fallback = fallbackQuestions(ctx);
      return NextResponse.json({
        questions: fallback,
        source: 'fallback',
        reason: 'gemini_error',
        insufficient_evidence: true,
        warning:
          'AI assessment temporarily unavailable — offline general placement shown. Retry for an accurate diagnostic. Your result will be saved but not treated as high-confidence domain evidence.',
        error: err?.message?.slice(0, 200),
      });
    }

    // Extract JSON (Gemini may wrap in fences)
    let parsedJson: unknown;
    try {
      const fenced = rawText.match(/```(?:json)?\s*([\s\S]*?)```/i);
      const candidate = fenced ? fenced[1] : rawText;
      const start = candidate.search(/\{/);
      if (start === -1) throw new Error('No JSON object found');
      let depth = 0;
      let inString = false;
      let esc = false;
      let end = -1;
      for (let i = start; i < candidate.length; i++) {
        const ch = candidate[i];
        if (inString) {
          if (esc) esc = false;
          else if (ch === '\\') esc = true;
          else if (ch === '"') inString = false;
          continue;
        }
        if (ch === '"') inString = true;
        else if (ch === '{') depth += 1;
        else if (ch === '}') {
          depth -= 1;
          if (depth === 0) { end = i + 1; break; }
        }
      }
      if (end === -1) throw new Error('Unbalanced JSON');
      parsedJson = JSON.parse(candidate.slice(start, end));
    } catch (e: any) {
      console.error('[welcome/generate] JSON parse failed:', e?.message, rawText.slice(0, 500));
      const fallback = fallbackQuestions(ctx);
      return NextResponse.json({
        questions: fallback,
        source: 'fallback',
        reason: 'malformed_json',
        insufficient_evidence: true,
        warning:
          'AI returned malformed output — offline general placement shown. Retry for an accurate diagnostic. Your result will be saved but not treated as high-confidence domain evidence.',
      });
    }

    const validated = GeneratedPayloadSchema.safeParse(parsedJson);
    if (!validated.success) {
      console.error('[welcome/generate] schema validation failed:', validated.error.flatten(), JSON.stringify(parsedJson).slice(0, 1000));
      const fallback = fallbackQuestions(ctx);
      return NextResponse.json({
        questions: fallback,
        source: 'fallback',
        reason: 'schema_invalid',
        insufficient_evidence: true,
        warning:
          'AI output failed validation — offline general placement shown. Retry for an accurate diagnostic. Your result will be saved but not treated as high-confidence domain evidence.',
      });
    }

    // Enforce exactly 2 passage questions: if count is off, adjust fallback
    const passageCount = validated.data.questions.filter((q) => q.question_type === 'passage').length;
    let finalQuestions = validated.data.questions;
    if (passageCount !== 2) {
      // If not exactly 2, coerce: convert extras or add passage to first two non-passage items with generated passages
      // Simpler: return as-is but client supports any count; we just normalize passage presence
      // Ensure passage field exists for passage type
      finalQuestions = finalQuestions.map((q) => {
        if (q.question_type === 'passage' && !q.passage) {
          return { ...q, passage: 'Read the following passage carefully and answer the question based on its content.' };
        }
        return q;
      });
    }

    const withIds: WelcomeQuestion[] = finalQuestions.map((q: any, idx) => ({
      ...q,
      id: `welcome-${Date.now()}-${idx}`,
      topic: q.topic ?? q.subject,
    })) as WelcomeQuestion[];

    return NextResponse.json({ questions: withIds, source: 'gemini', insufficient_evidence: false });
  } catch (err) {
    return apiError(err, 'Failed to generate assessment');
  }
}
