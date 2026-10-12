// ─── Playback qualification rule ───────────────────────────────────────────
// A client-submitted watch duration is NEVER trusted on its own: the server
// derives the threshold below and requires the reported seconds to clear it.
//
// The rule (also documented in the migration that records events):
//   threshold = LEAST( GREATEST(10s, 25% of duration), duration )
//
// Why these bounds:
//   * 10s floor  — a lying client cannot lower the bar by claiming a 1s clip.
//   * 25% share  — a refresh that only reaches the pre-roll does not qualify.
//   * 60s cap    — a 3-hour lecture must not require 45 minutes of watching.
//
// KNOWN LIMITATIONS (documented honestly, not solvable without a media
// pipeline): the duration itself is teacher-supplied, since the server has no
// transcoding stage that could read the real container duration. The 10s
// floor keeps that ungameable for short clips, and qualified views are also
// deduplicated per viewer per day.

import {
  MAX_QUALIFYING_SECONDS,
  MIN_QUALIFYING_SECONDS,
  QUALIFYING_FRACTION,
} from './constants';

/**
 * Seconds of playback a viewer must reach before this video's view qualifies.
 * `durationSeconds` is the (teacher-supplied) duration, or null when unknown.
 */
export function resolveViewThreshold(durationSeconds: number | null | undefined): number {
  if (!durationSeconds || durationSeconds <= 0) return MIN_QUALIFYING_SECONDS;
  const share = Math.ceil(durationSeconds * QUALIFYING_FRACTION);
  // floor at 10s, cap the share at 60s, then never exceed the duration itself
  return Math.min(Math.max(MIN_QUALIFYING_SECONDS, share), MAX_QUALIFYING_SECONDS, durationSeconds);
}

/** Whether a reported watch duration qualifies for this video. */
export function qualifiesView(
  watchSeconds: number,
  durationSeconds: number | null | undefined
): boolean {
  if (!Number.isFinite(watchSeconds) || watchSeconds < 0) return false;
  return watchSeconds >= resolveViewThreshold(durationSeconds);
}
