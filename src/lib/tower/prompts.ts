// ─── Infinite Tower — AI exercise generation prompts ────────────────────────
// Strict JSON contract shaped to isTowerExerciseShape in grading.ts.
//
// Compactness budget (perf contract): the base prompt stays under ~2.5k
// characters; the intelligence blocks (topic, anti-repetition, misses,
// distractor rules) add only what materially improves correctness and
// variety. No verbose explanations are requested from the model.

export interface RecentQuestionRef {
  q: string;
  t?: string;
  k?: string;
}

export interface TowerExercisePromptContext {
  facultyName: string;
  facultyDescription: string;
  floor: number;
  difficulty: string;
  difficultyLabel: string;
  /** Deterministic floor identity from the R1 syllabus (null → free choice). */
  floorPlan: {
    topic: string;
    learningObjective: string;
    questionType: string;
    synthesis: boolean;
    escalation: string;
  } | null;
  /** The student's recent papers on this tower — avoid near-duplicates. */
  recentQuestions?: RecentQuestionRef[];
  /** Recently-missed questions — reinforce the SAME objective, NEW paper. */
  recentMisses?: RecentQuestionRef[];
}

const DIFFICULTY_GUIDE: Record<string, string> = {
  GUIDED: 'step-by-step entry level, single clear concept, trivially solveable',
  EASY: 'simple and short, one clear concept, single-step',
  MEDIUM: 'multi-step: requires applying two ideas or carrying a calculation through several stages',
  HARD: 'expert: combine multiple concepts, careful multi-stage reasoning, abstraction',
  IMPOSSIBLE: 'synthesis-level: weave SEVERAL syllabus areas into one unfamiliar, extended problem — demanding but strictly well-posed with exactly one defensible answer',
};

function truncate(s: string, n: number): string {
  return s.length > n ? `${s.slice(0, n - 1)}…` : s;
}

/** Compact anti-repetition block — recent papers to steer away from. */
function antiRepetitionBlock(recent?: RecentQuestionRef[]): string {
  if (!recent || recent.length === 0) return '';
  const lines = recent
    .slice(0, 6)
    .map((r) => `- ${truncate(r.q || r.t || '', 90)}`)
    .join('\n');
  return `\nALREADY ASKED recently (produce something genuinely different in wording, numbers and framing — same skill is fine, a near-copy is not):\n${lines}`;
}

/** Weak-area block — reinforce a missed objective with a NEW paper. */
function weakAreaBlock(misses?: RecentQuestionRef[]): string {
  if (!misses || misses.length === 0) return '';
  const lines = misses
    .slice(0, 3)
    .map((r) => `- ${truncate(r.q || r.t || '', 90)}`)
    .join('\n');
  return `\nWEAK AREA: the student recently answered these incorrectly. Your exercise should re-teach the SAME underlying idea through a clearly DIFFERENT question (new context/numbers/framing).\n${lines}`;
}

/** Distractor quality rules for choice questions. */
const DISTRACTOR_RULES = `Distractors (choice): each must be a plausible result of a real common mistake (sign error, off-by-one step, wrong operation, misread unit) — same format and units as the correct option; NO duplicate or equivalent options; no absurd values.`;

export function buildTowerExercisePrompt(
  ctx: TowerExercisePromptContext,
): { systemPrompt: string; userPrompt: string } {
  const difficultyGuide = DIFFICULTY_GUIDE[ctx.difficulty] ?? 'standard difficulty';

  // Floor identity + escalation (only when the faculty has a seeded ladder).
  const planBlock = ctx.floorPlan
    ? `\nTOPIC (mandatory): ${ctx.floorPlan.topic}
LEARNING OBJECTIVE: ${ctx.floorPlan.learningObjective}
QUESTION TYPE (mandatory): ${ctx.floorPlan.questionType}${ctx.floorPlan.escalation ? `\nESCALATION:${ctx.floorPlan.escalation}` : ''}`
    : '';

  const systemPrompt = `You are the examination generator for ${ctx.facultyName}, one of the seven Faculty Towers of R1 University.
Generate ONE original exercise for floor ${ctx.floor} at difficulty ${ctx.difficulty} (${difficultyGuide}).
The question must be ${ctx.difficulty === 'GUIDED' ? 'extremely gentle — a student who just arrived can solve it in seconds' : 'solvable by a focused student in 3–6 minutes'}.
It must be precise — exactly one defensible correct answer, no ambiguity, no trick wording.${planBlock}
Context for the tower: ${truncate(ctx.facultyDescription, 160)}
Respond with ONLY a JSON object, no prose, no code fences:
{
  "prompt": {"title":"...","question":"... ($inline$ / $$block$$ for math)","options":[...] // choice: 4
  ,"ordering_items":[{"id":"1","text":"..."}] // ordering: 3-6 shuffled
  ,"left_items":[...],"right_items":[...] // matching: 2-5 shuffled
  },
  "answer_key": {"type":"choice"|"numeric"|"text"|"ordering"|"matching","value":"option_2|numeric|text|JSON ids array|JSON pairs array"},
  "hints": ["${ctx.difficulty === 'GUIDED' ? 'leave empty' : ctx.difficulty === 'IMPOSSIBLE' ? '2' : '1'} hint(s), progressive, never revealing the answer"]
}
Rules:
- Choice: 4 options; value "option_i".
- Numeric: plain number.
- Ordering: shuffled steps; value = JSON correct order ids.
- Matching: shuffled left/right; value = JSON pairs sorted by leftId.
- Choose type by fit: ordering for sequences/procedures, matching for term→definition/formula→meaning; default choice.
- Math: $inline$ / $$block$$ for $x^2$ $\\sqrt{x+1}$ etc.; Arabic math: "حل: $x^2+3x+2=0$" keep $...$ LTR.
- ${DISTRACTOR_RULES}`;

  const userPrompt = `Floor ${ctx.floor} · difficulty ${ctx.difficulty} · tower: ${ctx.facultyName}.
Generate the exercise now. JSON only.${antiRepetitionBlock(ctx.recentQuestions)}${weakAreaBlock(ctx.recentMisses)}`;

  return { systemPrompt, userPrompt };
}
