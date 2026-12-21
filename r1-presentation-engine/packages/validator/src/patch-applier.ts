import {
  DeckDocumentSchema,
  SchemaValidationError,
  VisualCriticPatchSchema,
  type DeckDocument,
  type VisualCriticPatch,
} from '@r1/contracts';
import { MAX_FLAGGED_SLIDES } from './types';

const ALLOWED_SLIDE_PATH_RE = /^\/slides\/\d+\/(?:dir|background|speakerNotes)$/;
const ALLOWED_ELEMENT_PATH_RE =
  /^\/slides\/\d+\/elements\/\d+\/(?:gridArea|props|morphId)(?:\/[a-zA-Z0-9_]+)*$/;
const FORBIDDEN_SEGMENTS = new Set(['__proto__', 'constructor', 'prototype']);

function containsForbiddenUrlOrScript(value: unknown): boolean {
  if (typeof value === 'string') {
    return /(?:<script|<foreignObject|javascript:|https?:\/\/|file:\/\/|[a-zA-Z]:\\)/i.test(value);
  }
  if (Array.isArray(value)) return value.some(containsForbiddenUrlOrScript);
  if (value && typeof value === 'object') {
    return Object.values(value).some(containsForbiddenUrlOrScript);
  }
  return false;
}

/**
 * Strictly validates and atomically applies a Visual Critic JSON Patch.
 * - Enforces `VisualCriticPatchSchema.strict()` (including `flaggedSlides <= 2`).
 * - Blocks prototype pollution, disallowed paths, unsafe HTML/URL values, and invalid indices.
 * - Validates resulting deck with `DeckDocumentSchema.strict()`.
 */
export function applyVisualCriticPatch(
  deck: DeckDocument,
  rawPatch: unknown,
): { deck: DeckDocument; patch: VisualCriticPatch; appliedOperations: number } {
  const patchParsed = VisualCriticPatchSchema.safeParse(rawPatch);
  if (!patchParsed.success) {
    throw new SchemaValidationError('Visual Critic patch failed strict schema validation', {
      issues: patchParsed.error.issues,
    });
  }
  const patch = patchParsed.data;

  if (patch.flaggedSlides.length > MAX_FLAGGED_SLIDES) {
    throw new SchemaValidationError(
      `Visual Critic flagged ${patch.flaggedSlides.length} slides (Hard Cap is ${MAX_FLAGGED_SLIDES})`,
    );
  }

  const next = structuredClone(deck) as unknown as Record<string, unknown>;
  let appliedOperations = 0;

  for (const op of patch.operations) {
    if (!ALLOWED_SLIDE_PATH_RE.test(op.path) && !ALLOWED_ELEMENT_PATH_RE.test(op.path)) {
      throw new SchemaValidationError(`Disallowed JSON Patch path: ${JSON.stringify(op.path)}`, {
        path: op.path,
      });
    }

    const segments = op.path.slice(1).split('/');
    if (segments.some((seg) => FORBIDDEN_SEGMENTS.has(seg))) {
      throw new SchemaValidationError(`Forbidden prototype segment in patch path: ${op.path}`, {
        path: op.path,
      });
    }

    if (op.op !== 'remove' && containsForbiddenUrlOrScript(op.value)) {
      throw new SchemaValidationError(`Unsafe URL or script content rejected in patch value at ${op.path}`, {
        path: op.path,
      });
    }

    // Traverse parent object strictly
    let cursor: unknown = next;
    for (let i = 0; i < segments.length - 1; i++) {
      const seg = segments[i]!;
      if (Array.isArray(cursor)) {
        const idx = Number(seg);
        if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
          throw new SchemaValidationError(`Patch index out of bounds at "${op.path}"`, { path: op.path });
        }
        cursor = cursor[idx];
      } else if (cursor && typeof cursor === 'object') {
        cursor = (cursor as Record<string, unknown>)[seg];
      } else {
        throw new SchemaValidationError(`Invalid patch traversal at "${op.path}"`, { path: op.path });
      }
      if (cursor === undefined || cursor === null) {
        throw new SchemaValidationError(`Patch target parent missing at "${op.path}"`, { path: op.path });
      }
    }

    const leaf = segments[segments.length - 1]!;
    if (Array.isArray(cursor)) {
      const idx = Number(leaf);
      if (!Number.isInteger(idx) || idx < 0 || idx >= cursor.length) {
        throw new SchemaValidationError(`Patch leaf index out of bounds at "${op.path}"`, { path: op.path });
      }
      if (op.op === 'remove') {
        cursor.splice(idx, 1);
      } else {
        cursor[idx] = op.value;
      }
    } else if (cursor && typeof cursor === 'object') {
      const target = cursor as Record<string, unknown>;
      if (op.op === 'remove') {
        delete target[leaf];
      } else if (op.op === 'replace') {
        if (!(leaf in target)) {
          throw new SchemaValidationError(`Cannot replace missing property "${leaf}" at "${op.path}"`, {
            path: op.path,
          });
        }
        target[leaf] = op.value;
      } else {
        target[leaf] = op.value;
      }
    } else {
      throw new SchemaValidationError(`Patch target is not mutable at "${op.path}"`, { path: op.path });
    }

    appliedOperations += 1;
  }

  const deckParsed = DeckDocumentSchema.safeParse(next);
  if (!deckParsed.success) {
    throw new SchemaValidationError('Deck failed strict schema validation after applying JSON Patch', {
      issues: deckParsed.error.issues,
    });
  }

  return {
    deck: deckParsed.data,
    patch,
    appliedOperations,
  };
}
