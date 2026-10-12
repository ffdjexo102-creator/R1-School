// ─── R1 Course Generator: mode prompts and validators ─────────────────────────
// One module for the three new generation workflows. Course Mode keeps its
// existing prompt builders in `lib/lessons/llm.ts`, untouched.
//
// Shared contract for every mode:
//   • reply with ONLY a JSON object, no fences, no prose
//   • the payload's `html` is the canonical document body
//   • never emit script, iframe, form controls, or external references
//   • the output is sanitized again on the way in, so a mistake degrades to a
//     dropped tag rather than a broken lesson

import {
  DOCUMENT_LIMITS,
  answerSpace,
  sanitizeDocumentHtml,
  type DialogueParticipant,
  type ExamStructureAnalysis,
} from './document';

const HTML_CONTRACT = `
OUTPUT FORMAT — reply with ONLY a valid JSON object, no markdown fences, no prose.

The "html" field is a complete HTML fragment using ONLY these tags:
p, br, hr, h1-h6, ul, ol, li, dl, dt, dd, strong, em, u, s, sub, sup, small, mark,
blockquote, pre, code, figure, figcaption, table, thead, tbody, tfoot, tr, th, td,
caption, section, article, div, span, abbr, cite, q, time.

NEVER emit: script, style, iframe, object, embed, form, input, button, select,
textarea, link, img, audio, video, or any external URL. Text must be plain and
self-contained. The learner may edit this text directly, so write prose that
reads correctly on its own without the surrounding UI.`.trim();

// ─── Dialogue ───────────────────────────────────────────────────────────────

export interface DialogueRequest {
  topic: string;
  language: string;
  level: string;
  /** What the dialogue is for: teach, assess, revise, introduce, debate… */
  purpose: string;
  participants: DialogueParticipant[];
}

const LANG_NAMES: Record<string, string> = {
  en: 'English', ar: 'Arabic', fr: 'French', es: 'Spanish',
};

export function buildDialoguePrompt(req: DialogueRequest): {
  systemPrompt: string;
  userPrompt: string;
} {
  const names = req.participants.map((p) => `${p.name} (${p.role})`).join(', ');
  const turns = Math.min(28, Math.max(6, req.participants.length * 4));
  const systemPrompt = `You are a master dialogue writer for R1 University. You write COMPLETE educational dialogues: every line of every participant, ready to read aloud as a lesson or a revision exercise.

${HTML_CONTRACT}

JSON shape:
{
  "title": string,
  "participants": [{ "name": string, "role": string }],
  "html": string
}

RULES:
- Name every speaker in bold at the start of their line, e.g. <p><strong>Aisha:</strong> …</p>.
- Keep each turn to one or two sentences so it can be spoken naturally.
- Every participant must speak; nobody is decorative.
- The conversation must teach the topic, not merely mention it.
- End with a short consolidation that names what was learned.`;

  const userPrompt = `Write a complete educational dialogue.

Topic: ${req.topic}
Purpose: ${req.purpose || 'teach'}
Language: ${LANG_NAMES[req.language] ?? req.language}
Learner level: ${req.level}
Participants (${req.participants.length}): ${names}
Length: about ${turns} speaking turns.

Produce the full dialogue now.`;
  return { systemPrompt, userPrompt };
}

export function validateDialogue(raw: unknown): {
  title: string;
  participants: DialogueParticipant[];
  html: string;
  notes: string[];
} {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const participants = Array.isArray(obj.participants)
    ? obj.participants
        .slice(0, DOCUMENT_LIMITS.participants)
        .map((p) => {
          const r = (p ?? {}) as Record<string, unknown>;
          return {
            name: String(r.name ?? '').trim().slice(0, DOCUMENT_LIMITS.participantName),
            role: String(r.role ?? '').trim().slice(0, DOCUMENT_LIMITS.participantRole),
          };
        })
        .filter((p) => p.name.length > 0)
    : [];
  if (participants.length < 2) throw new Error('A dialogue needs at least two named participants.');
  const res = sanitizeDocumentHtml(String(obj.html ?? ''));
  if (!res.html.trim()) throw new Error('The dialogue came back empty.');
  return {
    title: String(obj.title ?? 'Dialogue').trim().slice(0, DOCUMENT_LIMITS.title) || 'Dialogue',
    participants,
    html: res.html,
    notes: res.notes,
  };
}

// ─── Quiz: reference analysis ───────────────────────────────────────────────

export const EXAM_HTML_CONTRACT = `
OUTPUT FORMAT — reply with ONLY a valid JSON object, no markdown fences, no prose.

JSON shape:
{
  "analysis": {
    "title": string,
    "sections": [{ "heading": string, "exerciseType": string, "itemCount": number, "marks": number }],
    "exerciseTypes": string[],
    "topics": string[],
    "progression": string,
    "difficulty": string,
    "wordingPatterns": string[],
    "documentOrganisation": string,
    "totalMarks": number,
    "durationMinutes": number
  },
  "title": string,
  "html": string
}

EXAM DOCUMENT RULES:
- It must read like a real printed exam paper, not a website.
- Answer space MUST be the literal span <span class="r1-answer-space">&#160;</span>.
  Never use <input>, <textarea>, a button, or any other form control.
- Start each new printed page with an element carrying data-r1-page="2", "3", …
  so the reader can navigate pages.
- Use <table> for mark allocations and any ruled answer grid.
- Put instructions in <p> under an <h2> section heading.`.trim();

/** Step 1: read the reference paper for its pedagogy, never for its content. */
export function buildExamAnalysisPrompt(input: {
  hasReference: boolean;
  language: string;
  level: string;
  topic: string;
  extraInstructions?: string;
}): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = `You are an exam analyst for R1 University. When a reference paper is supplied you extract its EDUCATIONAL STRUCTURE — the shape of the assessment — and never its questions. The new paper must be genuinely new content that follows the same pedagogy.

${EXAM_HTML_CONTRACT}

ANALYSIS RULES:
- Describe exercise types, section order, marks weighting, difficulty ramp and
  the phrasing patterns ("State…", "Explain why…", "Calculate…").
- List the topics the paper covers as concepts, never as copied questions.
- Do not reproduce or paraphrase any question from the reference.`;

  const userPrompt = input.hasReference
    ? `Analyse the attached reference exam paper. Report the structure in "analysis", then author a NEW exam in "html" that follows that structure with entirely new questions.
Subject area: ${input.topic || 'as in the reference'}
Learner level: ${input.level}
Language: ${LANG_NAMES[input.language] ?? input.language}${input.extraInstructions ? `\nAdditional instructions: ${input.extraInstructions}` : ''}`
    : `No reference paper. Invent a sensible exam structure for the topic and author the exam in "html".
Topic: ${input.topic}
Learner level: ${input.level}
Language: ${LANG_NAMES[input.language] ?? input.language}${input.extraInstructions ? `\nAdditional instructions: ${input.extraInstructions}` : ''}`;

  return { systemPrompt, userPrompt };
}

function str(v: unknown, max: number): string {
  return String(v ?? '').trim().slice(0, max);
}

export function validateExamAnalysis(raw: unknown): ExamStructureAnalysis {
  const a = (raw ?? {}) as Record<string, unknown>;
  const sections = Array.isArray(a.sections)
    ? a.sections.slice(0, 20).map((s) => {
        const r = (s ?? {}) as Record<string, unknown>;
        return {
          heading: str(r.heading, 160) || 'Section',
          exerciseType: str(r.exerciseType, 120) || 'Mixed',
          itemCount: Math.max(0, Math.min(200, Math.round(Number(r.itemCount) || 0))),
          ...(r.marks !== undefined ? { marks: Math.max(0, Math.min(1000, Math.round(Number(r.marks) || 0))) } : {}),
        };
      })
    : [];
  const list = (v: unknown, cap: number, max: number) =>
    Array.isArray(v)
      ? v.slice(0, cap).map((x) => str(x, max)).filter(Boolean)
      : [];
  return {
    title: str(a.title, 200) || 'Exam',
    sections,
    exerciseTypes: list(a.exerciseTypes, 12, 120),
    topics: list(a.topics, 20, 120),
    progression: str(a.progression, 600),
    difficulty: str(a.difficulty, 200),
    wordingPatterns: list(a.wordingPatterns, 20, 200),
    documentOrganisation: str(a.documentOrganisation, 600),
    ...(a.totalMarks !== undefined ? { totalMarks: Math.max(0, Math.min(10000, Math.round(Number(a.totalMarks) || 0))) } : {}),
    ...(a.durationMinutes !== undefined
      ? { durationMinutes: Math.max(0, Math.min(600, Math.round(Number(a.durationMinutes) || 0))) }
      : {}),
  };
}

export function validateExam(raw: unknown): {
  title: string;
  analysis: ExamStructureAnalysis;
  html: string;
  notes: string[];
} {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const res = sanitizeDocumentHtml(String(obj.html ?? ''));
  if (!res.html.trim()) throw new Error('The exam came back empty.');
  return {
    title: str(obj.title, DOCUMENT_LIMITS.title) || 'Exam',
    analysis: validateExamAnalysis(obj.analysis),
    html: res.html,
    notes: res.notes,
  };
}

// ─── Script: adaptive discovery ─────────────────────────────────────────────

export const DISCOVERY_STEP_COUNT = 5;

/** Number of lettered options offered before the always-present "Other". */
export const DISCOVERY_OPTION_COUNT = 6;

export const OTHER_CHOICE_LABEL = 'Other';

export interface DiscoveryQuestion {
  id: string;
  question: string;
  choices: string[];
}

/**
 * Step N of 5. The question is derived from the topic and every answer given
 * so far, so the sequence genuinely adapts instead of replaying a fixed form.
 * `step` is 1-based and must be 1..5.
 */
export function buildDiscoveryPrompt(input: {
  topic: string;
  step: number;
  answers: { question: string; value: string; usedOther: boolean }[];
  language: string;
  level: string;
}): { systemPrompt: string; userPrompt: string } {
  if (!Number.isInteger(input.step) || input.step < 1 || input.step > DISCOVERY_STEP_COUNT) {
    throw new Error(`Discovery step must be 1..${DISCOVERY_STEP_COUNT}.`);
  }
  const systemPrompt = `You design discovery questions for a script writer. Given the script topic and the answers already given, work out the single most useful thing you still need to know, and ask exactly one multiple-choice question about it.

Reply with ONLY a valid JSON object, no fences, no prose:
{
  "id": string,
  "question": string,
  "choices": string[]
}

RULES:
- Return exactly ${DISCOVERY_OPTION_COUNT} choices. They are specific to this topic and to the earlier answers.
- Choices must be genuinely different from one another, and plausible to someone who knows the subject.
- Do not repeat a question already asked, and do not ask about something already answered.
- The question must change the script that gets written. No filler.
- Write the question and the choices in ${LANG_NAMES[input.language] ?? input.language}.`;

  const prior = input.answers.length
    ? input.answers
        .map((a, i) => `${i + 1}. ${a.question}${a.usedOther ? ' (answered: ' + a.value + ')' : ' → ' + a.value}`)
        .join('\n')
    : '(none yet — this is the first question)';

  const userPrompt = `Script topic: ${input.topic}
Learner level: ${input.level}
Language: ${LANG_NAMES[input.language] ?? input.language}

Answers so far:
${prior}

This is question ${input.step} of ${DISCOVERY_STEP_COUNT}. Ask the most useful next question.`;
  return { systemPrompt, userPrompt };
}

export function validateDiscoveryQuestion(raw: unknown, step: number): DiscoveryQuestion {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const question = str(obj.question, 300);
  if (!question) throw new Error('The discovery question was empty.');
  const choices = Array.isArray(obj.choices)
    ? obj.choices
        .slice(0, DISCOVERY_OPTION_COUNT)
        .map((c) => str(c, 120))
        .filter(Boolean)
    : [];
  if (choices.length < 2) throw new Error('A discovery question needs at least two choices.');
  // "Other" is appended by the UI, so the model must not supply it.
  const filtered = choices.filter((c) => c.toLowerCase() !== OTHER_CHOICE_LABEL.toLowerCase());
  return {
    id: str(obj.id, 60) || `q${step}`,
    question,
    choices: filtered.slice(0, DISCOVERY_OPTION_COUNT),
  };
}

/** Final generation: the topic plus all five answers become the brief. */
export function buildScriptPrompt(input: {
  topic: string;
  answers: { question: string; value: string; usedOther: boolean }[];
  language: string;
  level: string;
}): { systemPrompt: string; userPrompt: string } {
  const systemPrompt = `You are a script writer for R1 University. You write a complete, production-ready script from a topic and a set of discovery answers. The script is a teaching or performance piece, not an outline.

${HTML_CONTRACT}

JSON shape:
{ "title": string, "html": string }

RULES:
- The script must be readable aloud start to finish.
- Follow the structure the answers imply. If a duration was given, respect it.
- Use <h2> for scene or beat headings and <p> for the spoken lines.
- Honour every answer faithfully, including free-text answers.`;

  const brief = input.answers
    .map((a, i) => `${i + 1}. ${a.question}${a.usedOther ? ' (learner specified: ' + a.value + ')' : ' → ' + a.value}`)
    .join('\n');

  const userPrompt = `Write the script.

Topic: ${input.topic}
Learner level: ${input.level}
Language: ${LANG_NAMES[input.language] ?? input.language}

Discovery answers:
${brief || '(none supplied)'}

Produce the finished script now.`;
  return { systemPrompt, userPrompt };
}

export function validateScript(raw: unknown): { title: string; html: string; notes: string[] } {
  const obj = (raw ?? {}) as Record<string, unknown>;
  const res = sanitizeDocumentHtml(String(obj.html ?? ''));
  if (!res.html.trim()) throw new Error('The script came back empty.');
  return {
    title: str(obj.title, DOCUMENT_LIMITS.title) || 'Script',
    html: res.html,
    notes: res.notes,
  };
}

export { answerSpace };