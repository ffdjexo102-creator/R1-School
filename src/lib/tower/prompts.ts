// ─── Infinite Tower — AI exercise generation prompts ────────────────────────
// Strict JSON contract shaped to isTowerExerciseShape in grading.ts.

export interface TowerExercisePromptContext {
  facultyName: string;
  facultyDescription: string;
  floor: number;
  difficulty: string;
  difficultyLabel: string;
}

const DIFFICULTY_GUIDE: Record<string, string> = {
  GUIDED: 'step-by-step entry level, single clear concept, trivially solveable',
  EASY: 'simple and short, one clear concept',
  MEDIUM: 'standard difficulty, requires applying one or two concepts',
  HARD: 'demanding, requires combining several concepts or careful reasoning',
  IMPOSSIBLE: 'brutally hard: multi-step, adversarial, a real stretch even for experts',
};

export function buildTowerExercisePrompt(
  ctx: TowerExercisePromptContext,
): { systemPrompt: string; userPrompt: string } {
  const difficultyGuide = DIFFICULTY_GUIDE[ctx.difficulty] ?? 'standard difficulty';

  const systemPrompt = `You are the examination generator for ${ctx.facultyName}, one of the seven Faculty Towers of R1 University — the infinite climbing academy.
Generate ONE original exercise for floor ${ctx.floor} at difficulty ${ctx.difficulty} (${difficultyGuide}).
The question must be ${ctx.difficulty === 'GUIDED' ? 'extremely gentle — a student who just arrived can solve it in seconds' : 'solvable by a focused student in 3–6 minutes'}.
It must be ${ctx.difficulty === 'GUIDED' || ctx.difficulty === 'EASY' ? 'unambiguous with a single correct answer' : 'precise — exactly one correct answer, no ambiguity, no trick wording'}.
Context for the tower: ${ctx.facultyDescription}
Respond with ONLY a JSON object, no prose, no code fences:
{
  "prompt": {
    "title": "short display title (optional)",
    "question": "the question text",
    "options": ["only for multiple choice — 4 options; omit otherwise"]
  },
  "answer_key": {
    "type": "choice" | "numeric" | "text",
    "value": "option_INDEX (0-based) for choice, the exact numeric answer as a string for numeric, the exact expected text for text"
  },
  "hints": ["0 to 2 short progressive hints"]
}
Rules:
- For choice questions the correct option MUST be included in options and answer_key.value MUST be its 0-based index.
- For numeric questions give the exact number (e.g. "12.5"); never an expression.
- The answer_key is graded server-side and is NEVER shown to the student — it must be precise.
- Use ${ctx.difficulty === 'GUIDED' ? '0 hints' : '1 hint'} by default.`;

  const userPrompt = `Floor ${ctx.floor} · difficulty ${ctx.difficulty} · tower: ${ctx.facultyName}.
Generate the exercise now. JSON only.`;

  return { systemPrompt, userPrompt };
}