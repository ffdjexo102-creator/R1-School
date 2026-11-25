/**
 * Shared contract for the playback surface.
 *
 * The screen resolves playback through `/api/r1tube/videos/[id]/playback` and
 * hands the result here. This component never fetches, never decides access,
 * and never builds a media URL: it renders what the server returned.
 */

import type { PlaybackInfo } from '../types';

export interface VideoSurfaceProps {
  /** Null while the playback request is in flight or after it failed. */
  playback: PlaybackInfo | null;
  /** Poster shown before the first frame / while loading. */
  posterUrl?: string | null;
  /** Title announced to assistive technology. */
  title: string;
  /**
   * Seconds actually watched, reported by a real player clock (hosted) or by
   * the provider's own player API (external). Never inferred from wall time.
   */
  onProgress?: (watchedSeconds: number) => void;
  /** Rendered instead of the player when true (locked / unavailable). */
  blocked?: boolean;
}
