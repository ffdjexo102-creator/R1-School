// ─── Canonical version registry (browser side) ──────────────────────────────
// The editor's merge base. For each presentation this holds the last server
// state the client reconciled with: the row version it saw AND the exact
// document the server held at that version. Every autosave carries the version
// (compare-and-swap), and when the server refuses one (409) the merge needs a
// true common ancestor to tell "what changed locally" from "what changed
// remotely" — that ancestor is `base`.
//
// Invariant maintained by the adoption points (initial load, AI commit,
// repair commit, autosave success, version restore):
//
//     base === the document stored at `version`
//     and the local store document descends from `base`
//
// Reads that merely peek at the server (loadPresentationRemote inside the
// repair loop) must NOT adopt: the local store may hold unsaved edits that do
// not descend from what was read, and adopting would corrupt the merge base.

import type { Presentation } from './schema';

export interface CanonicalState {
  /** Row version the server reported for `base`. */
  version: number;
  /** The document the server held at `version`. */
  base: Presentation;
}

const byId = new Map<string, CanonicalState>();

/**
 * Adopt the canonical server state for a presentation.
 *
 * Call ONLY when the local store document is derived from `doc` (it was
 * loaded from it, committed from it, or merged with it) — otherwise the
 * three-way merge would misattribute changes.
 */
export function adoptCanonicalVersion(id: string, version: number, doc: Presentation): void {
  if (!id || !Number.isInteger(version) || version < 1 || !doc) return;
  byId.set(id, { version, base: doc });
}

/** The current canonical state, or null when this client has never adopted. */
export function getCanonicalVersion(id: string): CanonicalState | null {
  return byId.get(id) ?? null;
}

/** Forget a presentation's canonical state (identity change / teardown). */
export function clearCanonicalVersion(id: string): void {
  byId.delete(id);
}
