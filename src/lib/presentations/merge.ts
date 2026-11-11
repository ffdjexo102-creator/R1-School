// ─── Three-way document merge for concurrent presentation writes ────────────
// When a compare-and-swap save is refused (409), two revisions of the same
// deck exist: the local document (ours) and the row the server now holds
// (theirs). Both descend from a common ancestor (base — see
// canonical-version.ts). This merge reconciles them so neither side's work is
// dropped:
//
//   • slides merge per id: an unchanged side takes the other side's version,
//     a side that did not change takes the other's, and a slide both sides
//     changed is a CONFLICT — the local version is kept in the output and the
//     conflict is reported so the caller can stop and let the user decide
//     instead of silently overwriting either copy;
//   • other top-level fields (title, theme, story, …) follow the same base
//     diff without a conflict flag: only-one-side-changed wins, both-changed
//     keeps local (the caller still writes it back, so nothing vanishes);
//   • `sharing` always comes from the server — the link secret lives only
//     there and must never be replaced by a client copy.
//
// Pure: inputs are never mutated, so the caller can retry with a fresher
// base without stale aliases.

import type { Presentation, Slide } from './schema';
import { fingerprint } from './fingerprint';

export interface MergeConflict {
  /** The slide both sides changed since the common ancestor. */
  slideId: string;
}

export interface MergeResult {
  /** The reconciled document. Contains every non-conflicting change from both sides. */
  document: Presentation;
  /** Slides both sides changed. Non-empty ⇒ the caller must NOT write blindly. */
  conflicts: MergeConflict[];
  /** True when the merge output differs from `ours` (remote content was folded in). */
  incorporatedRemote: boolean;
}

function same(a: unknown, b: unknown): boolean {
  return fingerprint(a) === fingerprint(b);
}

/**
 * Reconcile `ours` (local) with `theirs` (server) against their common
 * ancestor `base`. Conflicting slides keep the LOCAL copy in the output and
 * are listed in `conflicts` — nothing is overwritten in either direction
 * without the caller explicitly deciding.
 */
export function mergePresentationDocuments(
  base: Presentation,
  ours: Presentation,
  theirs: Presentation,
): MergeResult {
  const conflicts: MergeConflict[] = [];

  // ── slides: per-id three-way merge ────────────────────────────────────────
  const baseById = new Map(base.slides.map((s) => [s.id, s]));
  const oursById = new Map(ours.slides.map((s) => [s.id, s]));
  const theirsById = new Map(theirs.slides.map((s) => [s.id, s]));
  const mergedSlides: Slide[] = [];
  const seen = new Set<string>();

  const push = (slide: Slide) => {
    if (seen.has(slide.id)) return;
    seen.add(slide.id);
    mergedSlides.push(slide);
  };

  // Local order first (what the user is looking at), then remote-only
  // additions in their order — new slides from either side are kept.
  const order = [
    ...ours.slides.map((s) => s.id),
    ...theirs.slides.map((s) => s.id).filter((id) => !oursById.has(id)),
  ];
  for (const id of order) {
    const o = oursById.get(id) ?? null;
    const t = theirsById.get(id) ?? null;
    const b = baseById.get(id) ?? null;

    if (o && t) {
      if (same(o, t)) push(o);
      else if (b && same(o, b)) push(t); // only remote changed
      else if (b && same(t, b)) push(o); // only local changed
      else {
        // Both sides changed this slide (or there is no usable ancestor):
        // keep local, report — the caller decides, neither copy is lost.
        push(o);
        conflicts.push({ slideId: id });
      }
      continue;
    }
    if (o && !t) {
      // Not on the remote side.
      if (!b) push(o); // created locally → keep
      else if (!same(o, b)) {
        // Edited locally, deleted remotely: both changed it → conflict.
        push(o);
        conflicts.push({ slideId: id });
      }
      // unchanged locally + deleted remotely → deletion stands (nothing lost).
      continue;
    }
    if (!o && t) {
      // Not on the local side.
      if (!b) push(t); // created remotely → keep
      else if (!same(t, b)) {
        // Deleted locally, edited remotely → conflict; local deletion stands
        // in the output and is reported.
        conflicts.push({ slideId: id });
      }
      // unchanged remotely + deleted locally → deletion stands.
      continue;
    }
    // In neither → deleted by both. Nothing to merge.
  }

  // ── other top-level fields: base-diff, local wins a both-changed tie ──────
  const merged: Record<string, unknown> = { ...(ours as unknown as Record<string, unknown>) };
  // The per-id slide merge above replaces ours' slide list wholesale — without
  // this, remote-only additions and deletions would be silently dropped.
  merged.slides = mergedSlides;
  const keys = new Set([
    ...Object.keys(base as unknown as Record<string, unknown>),
    ...Object.keys(ours as unknown as Record<string, unknown>),
    ...Object.keys(theirs as unknown as Record<string, unknown>),
  ]);
  for (const key of keys) {
    if (key === 'slides') continue;
    const b = (base as unknown as Record<string, unknown>)[key];
    const o = (ours as unknown as Record<string, unknown>)[key];
    const t = (theirs as unknown as Record<string, unknown>)[key];
    if (key === 'sharing') {
      // The server owns the share secret: never let a client copy replace it.
      if (t !== undefined) merged[key] = t;
      continue;
    }
    if (same(o, t)) continue; // both agree (or both absent) → keep local
    if (same(o, b)) merged[key] = t; // only remote changed → take remote
    // else: only local changed, or both changed → local stays (no flag: a
    // deck-level tie is resolved in favour of what the user is editing, and
    // the write-back keeps the server's copy recoverable from history).
  }

  const document = merged as unknown as Presentation;
  return {
    document,
    conflicts,
    incorporatedRemote: !same(document, ours),
  };
}
