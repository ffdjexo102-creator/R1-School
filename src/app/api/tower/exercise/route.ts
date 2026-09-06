import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { rateLimit } from '@/lib/rate-limit';
import { generateJson } from '@/lib/lessons/llm';
import { resolveAiKey } from '@/lib/ai/resolve-key';
import { buildTowerExercisePrompt, type RecentQuestionRef } from '@/lib/tower/prompts';
import { isTowerExerciseShape, type GeneratedTowerExercise } from '@/lib/tower/grading';
import { builtinStarterExercise } from '@/lib/tower/fallback';
import { escalationFor, getFloorPlan, questionFingerprint } from '@/lib/tower/curriculum';

export const runtime = 'nodejs';

interface TowerExerciseView {
  id: string;
  floor: number;
  difficulty: string;
  title: string | null;
  question: string;
  options: string[] | null;
  ordering_items?: { id: string; text: string }[] | null;
  left_items?: { id: string; text: string }[] | null;
  right_items?: { id: string; text: string }[] | null;
  hints: string[];
  source: 'ai' | 'builtin';
  topic?: string | null;
  learningObjective?: string | null;
  questionType?: string | null;
  answer_type?: string | null;
}

interface TowerProgressSnapshot {
  current_floor: number;
  highest_floor: number;
  solved_on_floor: number;
  exercises_per_floor: number;
  floor_difficulty: string;
  tower_xp: number;
  stage: number | null;
  level: number | null;
}

const REACH_ERRORS: Array<[RegExp, number, string]> = [
  [/Unknown tower/i, 400, 'Unknown tower.'],
  [/Invalid floor/i, 400, 'Invalid floor.'],
  [/Invalid difficulty/i, 400, 'Invalid difficulty.'],
  [/START floors/i, 400, 'Starting floors (1-4) are GUIDED only.'],
  [/Floors 1000/i, 400, 'Floors 1000+ are IMPOSSIBLE only.'],
  [/Floor out of reach/i, 400, 'This floor is out of reach — climb in order first.'],
  [/Not authenticated/i, 401, 'Unauthorized.'],
];

/** POST /api/tower/exercise — generate + persist a floor exercise. */
export async function POST(req: NextRequest) {
  const t0 = Date.now();
  try {
    const csrf = originGuard(req);
    if (csrf) return csrf;

    const supabase = createServerSupabaseClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (!user) {
      return NextResponse.json({ error: 'Unauthorized' }, { status: 401 });
    }
    const tAuth = Date.now() - t0;

    const limited = await rateLimit({
      request: req,
      namespace: 'tower-generate',
      limit: 6,
      windowMs: 60_000,
      userId: user.id,
    });
    if (limited.response) return limited.response;

    const body = await req.json();
    const towerId = String(body.towerId || '').trim();
    if (!towerId) {
      return NextResponse.json({ error: 'Missing tower id.' }, { status: 400 });
    }

    const tWave0 = Date.now();
    const [welcome, planResult] = await Promise.all([
      resolveWelcomeCompleted(user.id, supabase),
      supabase.rpc('tower_next_exercise', { p_tower_id: towerId }),
    ]);
    const tWave = Date.now() - tWave0;

    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    // Curriculum — Admin-only Beta (under development)
    {
      const { data: rolesData } = await supabase.rpc('get_my_roles');
      const roles: string[] = Array.isArray(rolesData) ? rolesData.map(String) : [];
      const isAdmin = roles.includes('admin') || roles.includes('super_admin');
      if (!isAdmin) {
        return NextResponse.json({ error: 'Curriculum is currently in beta — admin access only.' }, { status: 403 });
      }
    }

    const { data: plan, error: planErr } = planResult;
    if (planErr) throw planErr;
    const p = Array.isArray(plan) ? plan[0] : plan;

    const towerMeta = {
      id: p.tower_id,
      slug: p.tower_slug,
      name: p.tower_name,
      description: p.tower_description,
    };

    const apiKey = await resolveAiKey({ clientKey: body.apiKey as string | undefined });

    // Generic length check — no Gemini prefix enforcement
    const hasValidKey = typeof apiKey === 'string' && apiKey.trim().length >= 15 && apiKey.trim().length <= 200;

    let content: TowerExerciseView;
    const tLlm0 = Date.now();
    if (hasValidKey) {
      content = await generateAiExercise(apiKey.trim(), towerMeta, p.floor, p.difficulty, {
        exerciseIndex: Number(p.exercise_index ?? 0),
        recentQuestions: Array.isArray(p.recent_questions)
          ? (p.recent_questions as RecentQuestionRef[])
          : undefined,
        recentMisses: Array.isArray(p.recent_misses)
          ? (p.recent_misses as RecentQuestionRef[])
          : undefined,
      });
    } else {
      content = await builtinExercise(p.tower_id, p.floor, p.difficulty, p.tower_slug, p.exercise_index);
    }
    const tGenerate = Date.now() - tLlm0;

    const progress: TowerProgressSnapshot = {
      current_floor: p.current_floor,
      highest_floor: p.highest_floor,
      solved_on_floor: p.solved_on_floor,
      exercises_per_floor: p.exercises_per_floor,
      floor_difficulty: p.difficulty,
      tower_xp: Number(p.tower_xp ?? 0),
      stage: p.stage,
      level: p.level,
    };

    console.info(
      `[tower:exercise] ${Math.round(Date.now() - t0)}ms total · auth ${tAuth}ms · wave(plan∥gate∥key) ${tWave}ms · generate+persist ${tGenerate}ms · source=${content.source}`,
    );

    return NextResponse.json({ exercise: content, progress });
  } catch (err: any) {
    for (const [re, status, message] of REACH_ERRORS) {
      if (re.test(String(err?.message ?? ''))) {
        return NextResponse.json({ error: message }, { status });
      }
    }
    console.error('[tower:exercise]', err);
    return NextResponse.json(
      { error: 'Failed to generate the exercise. Please try again.' },
      { status: 500 },
    );
  }
}

async function generateAiExercise(
  apiKey: string,
  tower: { id: string; slug: string; name: string; description: string },
  floor: number,
  difficulty: string,
  planContext?: {
    recentQuestions?: RecentQuestionRef[];
    recentMisses?: RecentQuestionRef[];
    exerciseIndex?: number;
  },
): Promise<TowerExerciseView> {
  const floorPlan = getFloorPlan(tower.slug, floor, planContext?.exerciseIndex ?? 0);

  const buildPrompt = () =>
    buildTowerExercisePrompt({
      facultyName: tower.name,
      facultyDescription: tower.description,
      floor,
      difficulty,
      difficultyLabel: difficulty,
      floorPlan: floorPlan
        ? {
            topic: floorPlan.topic,
            learningObjective: floorPlan.learningObjective,
            questionType: floorPlan.questionType,
            synthesis: floorPlan.synthesis,
            escalation: escalationFor(floorPlan),
          }
        : null,
      recentQuestions: planContext?.recentQuestions,
      recentMisses: planContext?.recentMisses,
    });

  const first = buildPrompt();
  let lastRaw = await generateJson<unknown>({
    systemPrompt: first.systemPrompt,
    userPrompt: first.userPrompt,
    apiKey,
    temperature: 0.4,
    maxTokens: 1200,
  });
  let valid = isTowerExerciseShape(lastRaw);
  let duplicate = false;
  if (valid) {
    const fp = questionFingerprint(
      String((lastRaw as { prompt?: { question?: string } })?.prompt?.question ?? ''),
    );
    duplicate = (planContext?.recentQuestions ?? []).some(
      (r) => questionFingerprint(r.q) === fp,
    );
    if (duplicate) valid = false;
  }

  if (!valid) {
    const reason = duplicate
      ? 'Your previous attempt repeated one of the already-asked questions.'
      : 'Your previous attempt violated the format or distractor-quality rules.';
    const corrective = buildPrompt();
    lastRaw = await generateJson<unknown>({
      systemPrompt: corrective.systemPrompt,
      userPrompt: `${corrective.userPrompt}\nCORRECTION REQUIRED — ${reason} Regenerate a completely different exercise.`,
      apiKey,
      temperature: 0.55,
      maxTokens: 1200,
    });
    if (!isTowerExerciseShape(lastRaw)) {
      throw new Error('AI returned an invalid exercise shape');
    }
  }

  const raw = lastRaw as GeneratedTowerExercise;
  const { prompt, answer_key, hints } = raw;
  const exerciseId = await persistExercise({
    towerId: tower.id,
    floor,
    difficulty,
    prompt: enrichPrompt(prompt, floorPlan),
    answerKey: answer_key,
    hints: hints ?? [],
  });

  return {
    id: exerciseId,
    floor,
    difficulty,
    title: prompt.title ?? null,
    question: prompt.question,
    options: prompt.options ?? null,
    ordering_items: (prompt as any).ordering_items ?? null,
    left_items: (prompt as any).left_items ?? null,
    right_items: (prompt as any).right_items ?? null,
    hints: hints ?? [],
    source: 'ai',
    topic: floorPlan?.topic ?? null,
    learningObjective: floorPlan?.learningObjective ?? null,
    questionType: floorPlan?.questionType ?? null,
    answer_type: answer_key.type ?? null,
  };
}

function enrichPrompt(
  prompt: { title?: string; question: string; options?: string[]; ordering_items?: { id: string; text: string }[]; left_items?: { id: string; text: string }[]; right_items?: { id: string; text: string }[] },
  plan: ReturnType<typeof getFloorPlan>,
): { title?: string; question: string; options?: string[]; ordering_items?: { id: string; text: string }[]; left_items?: { id: string; text: string }[]; right_items?: { id: string; text: string }[] } & Record<string, unknown> {
  if (!plan) return prompt;
  return {
    ...prompt,
    topic: plan.topic,
    learning_objective: plan.learningObjective,
    question_type: plan.questionType,
    skill_code: plan.skillCode,
  };
}

async function persistExercise(input: {
  towerId: string;
  floor: number;
  difficulty: string;
  prompt: { title?: string; question: string; options?: string[]; ordering_items?: { id: string; text: string }[]; left_items?: { id: string; text: string }[]; right_items?: { id: string; text: string }[] };
  answerKey: { type: 'choice' | 'numeric' | 'text' | 'ordering' | 'matching'; value: string };
  hints: string[];
}): Promise<string> {
  const supabase = createServerSupabaseClient();
  const { data, error } = await supabase.rpc('tower_generated_exercise', {
    p_tower_id: input.towerId,
    p_floor: input.floor,
    p_difficulty: input.difficulty,
    p_prompt: input.prompt,
    p_answer_key: input.answerKey,
    p_hints: input.hints,
  });
  if (error) throw error;
  const row = Array.isArray(data) ? data[0] : data;
  return String(row?.exercise_id ?? '');
}

async function builtinExercise(
  towerId: string,
  floor: number,
  difficulty: string,
  towerSlug: string,
  exerciseIndex: number,
): Promise<TowerExerciseView> {
  if (floor > 4) {
    throw new Error('No AI key available — connect your Gemini key to climb past floor 4.');
  }

  const builtin = builtinStarterExercise(towerSlug, floor, exerciseIndex);
  if (!builtin) {
    throw new Error('No exercise available.');
  }

  const exerciseId = await persistExercise({
    towerId,
    floor,
    difficulty,
    prompt: builtin.prompt,
    answerKey: builtin.answer_key,
    hints: builtin.hints,
  });

  return {
    id: exerciseId,
    floor,
    difficulty,
    title: builtin.prompt.title ?? null,
    question: builtin.prompt.question,
    options: builtin.prompt.options ?? null,
    ordering_items: null,
    left_items: null,
    right_items: null,
    hints: builtin.hints,
    source: 'builtin',
    answer_type: builtin.answer_key.type ?? null,
  };
}
