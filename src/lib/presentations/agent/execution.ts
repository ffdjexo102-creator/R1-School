// ─── R1 Presentation Agent: execution-command detection ──────────────────────
// The single rule that keeps a working agent from talking forever: once the
// conversation has settled on a task, "do it" means DO IT.
//
// Detection is intentionally client-side, deterministic and cheap — it must
// never cost a model round-trip to notice an instruction, and it must not fire
// on a message that is clearly still a question. The server remains
// authoritative: a detected execution command is re-planned through the normal
// validated pipeline exactly like any other request.

const EXECUTION_PATTERNS: RegExp[] = [
  /^\s*(do|go)\s+(it|that|this|them|those|these)\s*[.!]?\s*$/i,
  /^\s*(yes|yep|yeah|yup|sure|ok|okay|alright|right|affirmative|absolutely|exactly|agreed|confirmed)[\s,]*[.!]?\s*(do|go|apply|make|run|build|change|execute|proceed|start|implement|render|edit)?\s*(it|that|this|them|those|these|now)?\s*[.!]?\s*$/i,
  /^\s*(please\s+)?(execute|apply|implement|build|render|commit|proceed|continue)\s+(it|that|this|them|the\s+\w+(\s+\w+){0,3})\s*[.!]?\s*$/i,
  /^\s*(make|change|edit|update|set|add|remove|delete|rebuild|redesign|restyle|apply|rewrite|increase|decrease|swap|replace|tweak)\s+(it|that|this|them|the\s+\w+(\s+\w+){0,3})\s*[.!]?\s*$/i,
  /^\s*(go ahead|do your thing|carry on|carry on then|proceed then|run it|apply it|make it|build it|change it|implement it|execute it|ship it|finalise|finalize|confirm)\b/i,
  /^\s*let'?s\s+(do|make|apply|build|go)\s+(it|that|this)\b/i,
  /^\s*(do|apply|make|execute|run)\s+(the\s+)?(changes?|edits?|plan|proposal|suggestions?|update|revamp|redesign)\b/i,
  // A bare imperative with no object: "execute", "apply", "go ahead", "proceed".
  /^\s*(execute|apply|implement|build|render|commit|proceed|continue|confirm|finalise|finalize|do|go|run|make|change|ship)\s*[.!]?\s*$/i,
];

/** Words that make a message a question, not an instruction to act. */
const QUESTION_RE = /[?]\s*$/;

export interface ExecutionDecision {
  execute: boolean;
  /** Normalised label used in the transcript, e.g. "do it". */
  phrase: string;
}

/**
 * True when `text` is an execution command. `hasProposal` gates the decision:
 * "do it" with nothing agreed on is a no-op, so the caller must fall back to
 * treating it as a fresh request rather than executing nothing.
 */
export function isExecutionCommand(text: string, hasProposal: boolean): ExecutionDecision {
  const trimmed = text.trim();
  if (!hasProposal) return { execute: false, phrase: '' };
  if (!trimmed || trimmed.length > 120) return { execute: false, phrase: '' };
  if (QUESTION_RE.test(trimmed)) return { execute: false, phrase: '' };
  for (const re of EXECUTION_PATTERNS) {
    if (re.test(trimmed)) return { execute: true, phrase: trimmed };
  }
  return { execute: false, phrase: '' };
}
