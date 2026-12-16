// ─── R1 Presentation Agent: discussion turn ───────────────────────────────────
// A presentation agent has to be able to TALK before it acts: "make this more
// minimal" deserves a proposal, not a mutation. This module is the discussion
// half of the contract — the model may read the live presentation context and
// answer, but it can never mutate anything here. Execution stays in `plan`.
//
// The client uses `proposal.intent` verbatim as the instruction it later sends
// with action:'plan' when the user says "do it", so the agreed task is executed
// through the normal validated pipeline — never through a second code path.

import { z } from 'zod';
import { assertNoDangerousMarkup } from './ops-schema';
import { INTENT_MAX, packIntent } from './intent-spec';

/**
 * Model envelope for a discussion turn.
 *
 * `proposal` present  → the agent has an agreed, self-contained task ready.
 * `needsInput` set    → the agent is blocked on an answer from the user.
 * neither             → the agent answered, questioned, or inspected only.
 */
export const AgentDiscussionSchema = z.object({
  reply: z.string().trim().min(1).max(2000),
  proposal: z
    .object({
      /** Self-contained instruction, executable without the chat history. */
      intent: z.string().trim().min(1).max(INTENT_MAX),
      steps: z.array(z.string().trim().min(1).max(200)).max(12).default([]),
      destructive: z.boolean().default(false),
      scope: z.enum(['single', 'multi', 'deck']).optional(),
    })
    .strict()
    .nullable()
    .default(null),
  /** A question that must be answered before the work can proceed. */
  needsInput: z.string().trim().min(1).max(300).nullable().default(null),
}).strict();

export type AgentDiscussion = z.infer<typeof AgentDiscussionSchema>;

export interface DiscussionResult {
  reply: string;
  proposal: AgentDiscussion['proposal'];
  needsInput: string | null;
}

/** Parse + bound a raw discussion response. Throws with a clear message. */
export function parseAgentDiscussion(raw: unknown): DiscussionResult {
  const parsed = AgentDiscussionSchema.safeParse(raw);
  if (!parsed.success) {
    const first = parsed.error.issues[0];
    throw new Error(
      `Invalid agent discussion${first ? `: ${first.path.join('.')} — ${first.message}` : ''}`,
    );
  }
  // The reply is rendered as plain text by the client; the proposal travels back
  // to the model on the next turn, so both must be free of injected markup.
  assertNoDangerousMarkup(parsed.data.reply, 'reply');
  if (parsed.data.proposal) assertNoDangerousMarkup(parsed.data.proposal, 'proposal');
  return parsed.data;
}

const DISCUSSION_CONTRACT = `You are in DISCUSSION mode. You may read the presentation context and answer, but you MUST NOT emit operations and MUST NOT pretend to have changed anything.

Reply with ONLY this JSON envelope, no prose, no fences:
{"reply":"2-4 sentences of plain text addressed to the user","proposal":null,"needsInput":null}

Or, when the user has agreed on a concrete task and you are ready to execute it:
{"reply":"one short sentence confirming what you will do","proposal":{"intent":"a self-contained instruction naming the exact slides/elements/properties to change, with no reference to this conversation","steps":["short human-readable step","..."],"destructive":false,"scope":"single"},"needsInput":null}
(Set "scope" to "single" for one slide, "multi" for fixing/updating multiple specific slides, or "deck" for creating or overhauling the entire presentation.)

Or, when you genuinely cannot proceed without an answer:
{"reply":"what you need to know","proposal":null,"needsInput":"the single question to ask"}

HARD RULES:
 1. Never emit operations in this mode, and never paste markup, CSS or code into \`reply\` — you are talking, not editing. (Once the user confirms, the execution turn writes the HTML/CSS/JS itself.)
2. \`proposal.intent\` must stand alone: it will be executed later with no chat history.
3. Only set \`destructive\":true\` when the proposal deletes content, changes the theme, or restructures many slides.
4. If the user is still exploring, keep proposal null and answer conversationally.
 5. If the user asks a question about the presentation, answer it from the context.
 6. Never claim a request is impossible or that no tool exists: any visual can be built with authored HTML/CSS/JS, so say how you would achieve it. Set needsInput only when a real decision is genuinely the user's to make.`;

export function buildDiscussionSystemPrompt(baseSystemPrompt: string): string {
  return `${baseSystemPrompt}\n\n${DISCUSSION_CONTRACT}`;
}

export function buildDiscussionUserPrompt(
  intent: string,
  ctx: unknown,
  history: { role: 'user' | 'agent'; text: string }[],
  referenceSection?: string,
): string {
  const transcript = history
    .slice(-8)
    .map((m) => `${m.role === 'user' ? 'USER' : 'AGENT'}: ${m.text.slice(0, 1200)}`)
    .join('\n');
  return `${transcript ? `CONVERSATION SO FAR:\n${transcript}\n\n` : ''}LATEST USER MESSAGE (authoritative — carry every requirement it states):
${packIntent(intent, 8000)}

${referenceSection ? `${referenceSection}\n\n` : ''}PRESENTATION CONTEXT (scoped, authoritative ids):
${JSON.stringify(ctx).slice(0, 12000)}

Return the discussion JSON envelope now.`;
}
