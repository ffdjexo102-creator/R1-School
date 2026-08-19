import { NextRequest, NextResponse } from 'next/server';
import { createServerSupabaseClient } from '@/lib/supabase/server';
import { originGuard } from '@/lib/auth/origin';
import { resolveWelcomeCompleted, WELCOME_REQUIRED_MESSAGE } from '@/lib/r1/guard';
import { canAccessBeta } from '@/lib/beta/beta-access';
import { rateLimit } from '@/lib/rate-limit';
import { generateJson, resolveApiKey } from '@/lib/lessons/llm';
import { getMyAiKey } from '@/lib/ai/key-store';
import { buildTowerExercisePrompt } from '@/lib/tower/prompts';
import { isTowerExerciseShape } from '@/lib/tower/grading';
import { builtinStarterExercise } from '@/lib/tower/fallback';

export const runtime = 'nodejs';

interface TowerExerciseView {
  id: string;
  floor: number;
  difficulty: string;
  title: string | null;
  question: string;
  options: string[] | null;
  hints: string[];
  source: 'ai' | 'builtin';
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

/** POST /api/tower/exercise — generate + persist a floor exercise.
 *  The client only requests an action ("generate my next exercise for this
 *  tower"); the server determines floor, difficulty, exercise index and the
 *  curriculum node from authoritative state. `body.floor` / `body.difficulty`
 *  are deliberately ignored (Parts F/I/N). */
export async function POST(req: NextRequest) {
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
    const welcome = await resolveWelcomeCompleted(user.id, supabase);
    if (welcome === false) {
      return NextResponse.json({ error: WELCOME_REQUIRED_MESSAGE }, { status: 403 });
    }

    const { data: roleRows } = await supabase.rpc('get_my_roles');
    const roles = Array.isArray(roleRows) ? roleRows.map(String) : [];
    if (!canAccessBeta(roles)) {
      return NextResponse.json(
        { error: 'The Infinite Tower is in beta — available to teachers and admins only.' },
        { status: 403 },
      );
    }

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
    // NOTE: client-supplied floor/difficulty are intentionally NOT read.
    if (!towerId) {
      return NextResponse.json({ error: 'Missing tower id.' }, { status: 400 });
    }

    // Authoritative plan: server-derived floor, difficulty, and per-floor
    // progress. Reads tower metadata server-side (fixes the previous 500 that
    // queried the `towers` base table as `authenticated` → 42501).
    const { data: plan, error: planErr } = await supabase.rpc('tower_next_exercise', {
      p_tower_id: towerId,
    });
    if (planErr) throw planErr;
    const p = Array.isArray(plan) ? plan[0] : plan;

    const towerMeta = {
      id: p.tower_id,
      slug: p.tower_slug,
      name: p.tower_name,
      description: p.tower_description,
    };

    const apiKey = (process.env.OPENROUTER_API_KEY as string | undefined) || (await getMyAiKey()) || (body.apiKey as string | undefined);

    let content: TowerExerciseView;
    if (apiKey && apiKey.startsWith('sk-or-v1-')) {
      content = await generateAiExercise(apiKey, towerMeta, p.floor, p.difficulty);
    } else {
      content = await builtinExercise(p.tower_id, p.floor, p.difficulty, p.tower_slug, p.exercise_index);
    }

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
): Promise<TowerExerciseView> {
  const { systemPrompt, userPrompt } = buildTowerExercisePrompt({
    facultyName: tower.name,
    facultyDescription: tower.description,
    floor,
    difficulty,
    difficultyLabel: difficulty,
  });
  const raw = await generateJson<unknown>({
    systemPrompt,
    userPrompt,
    apiKey,
    temperature: 0.4,
    maxTokens: 1200,
  });
  if (!isTowerExerciseShape(raw)) {
    throw new Error('AI returned an invalid exercise shape');
  }

  const { prompt, answer_key, hints } = raw;
  const exerciseId = await persistExercise({
    towerId: tower.id,
    floor,
    difficulty,
    prompt,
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
    hints: hints ?? [],
    source: 'ai',
  };
}

async function persistExercise(input: {
  towerId: string;
  floor: number;
  difficulty: string;
  prompt: { title?: string; question: string; options?: string[] };
  answerKey: { type: 'choice' | 'numeric' | 'text'; value: string };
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
    throw new Error('No AI key available — connect your OpenRouter key to climb past floor 4.');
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
    hints: builtin.hints,
    source: 'builtin',
  };
}
