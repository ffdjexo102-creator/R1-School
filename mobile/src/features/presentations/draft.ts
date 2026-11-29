/**
 * Editor-session logic — the parts of the slide editor that must not live in a
 * component, because they are the parts whose mistakes lose work.
 *
 * Two jobs, both pure and total:
 *
 *  1. **Dirty tracking.** The editor keeps an unsaved draft beside the last
 *     server copy. `isDocumentDirty` is the single answer to "is there
 *     something to lose?", which drives the Save button, the "unsaved changes"
 *     affordance and the leave-guard message. It is structural, so renaming a
 *     slide back to its original name correctly reports "clean".
 *  2. **Interpreting an agent turn.** The server answers one of four shapes;
 *     the screen must never guess which one it got, and must never apply
 *     operations the model did not propose.
 */

import type { AgentResult, DeckDocument } from './deck-api';
import { slidesOf } from './deck';

// ─── Dirty tracking ───────────────────────────────────────────────────────────

/**
 * Structural equality over the whole document.
 *
 * Both sides come from the same serialisation path (the server's document, or
 * mutations that spread it), so key order is stable and a plain JSON compare is
 * exact rather than approximate. This is deliberately not a deep field walk:
 * the document is a few KB, and a hand-rolled comparator that misses one field
 * is exactly how "unsaved" silently becomes "saved".
 */
export function safeStringifyDocument(doc: DeckDocument | null | undefined): string | null {
  if (!doc) return null;
  try {
    return JSON.stringify(doc);
  } catch {
    return null;
  }
}

export function isDocumentDirty(
  original: DeckDocument | null | undefined,
  draft: DeckDocument | null | undefined,
  precomputedOriginalJson?: string | null,
): boolean {
  if (!original || !draft) return false;
  if (original === draft) return false;
  const origJson = precomputedOriginalJson ?? safeStringifyDocument(original);
  const draftJson = safeStringifyDocument(draft);
  if (origJson === null || draftJson === null) return false;
  return origJson !== draftJson;
}

// ─── Agent turn interpretation ────────────────────────────────────────────────

/** The operations a `design` preview proposed, ready to be echoed to `apply`. */
export function operationsOf(result: AgentResult): unknown[] {
  if (result.status === 'preview' && Array.isArray(result.operations)) {
    return result.operations;
  }
  return [];
}

export function hasOperationsToApply(result: AgentResult | null): boolean {
  return operationsOf(result ?? { status: 'error' }).length > 0;
}

/**
 * What the editor offers after a turn:
 *
 * - `answered` — `discuss` produced a reply; there is nothing to apply.
 * - `preview`  — `design` produced operations that need an explicit Apply.
 * - `applied`  — the server already changed the deck.
 * - `error`    — the server refused, or reported per-operation failures.
 */
export function nextAgentStep(result: AgentResult): 'answered' | 'preview' | 'applied' | 'error' {
  switch (result.status) {
    case 'applied':
      return 'applied';
    case 'error':
      return 'error';
    case 'preview':
      return hasOperationsToApply(result) ? 'preview' : 'answered';
    case 'discuss':
      return 'answered';
  }
}

/** The document the server committed, when a turn applied changes. */
export function appliedDocumentOf(result: AgentResult): DeckDocument | null {
  return result.status === 'applied' && result.document ? result.document : null;
}

/** The monotonic deck version returned when a turn applied changes. */
export function appliedVersionOf(result: AgentResult): number | undefined {
  return result.status === 'applied' && typeof result.version === 'number'
    ? result.version
    : undefined;
}

export interface NormalizedAgentProposal {
  title: string;
  summary: string;
  intent: string;
  slideCount?: number;
}

/** Normalize a `discuss` proposal whether the server sends a string or structured object. */
export function proposalOf(result: AgentResult): NormalizedAgentProposal | null {
  if (result.status !== 'discuss' || !result.proposal) return null;
  if (typeof result.proposal === 'string') {
    const trimmed = result.proposal.trim();
    if (!trimmed) return null;
    return { title: '', summary: trimmed, intent: trimmed };
  }
  if (typeof result.proposal === 'object') {
    const title = typeof result.proposal.title === 'string' ? result.proposal.title.trim() : '';
    const summary = typeof result.proposal.summary === 'string' ? result.proposal.summary.trim() : '';
    const intent =
      typeof result.proposal.intent === 'string' && result.proposal.intent.trim()
        ? result.proposal.intent.trim()
        : summary || title;
    if (!intent) return null;
    return {
      title,
      summary: summary || intent,
      intent,
      slideCount: typeof result.proposal.slideCount === 'number' ? result.proposal.slideCount : undefined,
    };
  }
  return null;
}

/** Human-readable failures from a `{status:'error'}` response, in server order. */
export function operationFailureMessages(result: AgentResult): string[] {
  if (result.status !== 'error' || !Array.isArray(result.errors)) return [];
  return result.errors.map((error) => error.message).filter(Boolean);
}

// ─── Duplication ──────────────────────────────────────────────────────────────

/**
 * Copy a deck's content onto a freshly created, empty deck.
 *
 * The server mints a new deck (and its own empty document, with its own
 * `document.id` and `ownerId`) on `POST /api/presentations`. Pasting the source
 * document wholesale would carry the old `document.id`/`ownerId` into the new
 * row, so those two identity fields are re-pointed at the new deck first; every
 * other field — slides, theme, metadata — is copied verbatim.
 */
export function documentForDuplicate(
  source: DeckDocument,
  target: { id: string; ownerId: string },
): DeckDocument {
  return {
    ...source,
    id: target.id,
    ownerId: target.ownerId,
    slides: slidesOf(source).map((slide) => ({
      ...slide,
      source: slide.source ? { ...slide.source } : undefined,
    })),
  };
}
