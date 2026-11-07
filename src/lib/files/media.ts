// ─── Media assets: video & audio (Phase 7) ─────────────────────────────────
// Media rides on `media-frame` elements (no schema change): the file URL
// lives in `imageUrl` (same signed-URL convention as images) and playback
// config in `metadata.media`. Renderers read both; the patch engine and
// undo work unchanged.

export interface MediaPlaybackConfig {
  autoplay: boolean;
  loop: boolean;
  muted: boolean;
  /** 0..1 (audio + video). */
  volume: number;
  /** Seconds. */
  start: number;
  /** Seconds, null = end of media. */
  end: number | null;
}

export const DEFAULT_PLAYBACK: MediaPlaybackConfig = {
  autoplay: false,
  loop: false,
  muted: false,
  volume: 1,
  start: 0,
  end: null,
};

export type MediaKind = 'video' | 'audio';

const VIDEO_MIME = new Set(['video/mp4', 'video/webm']);
const AUDIO_MIME = new Set(['audio/mpeg', 'audio/wav']);

export function mediaKindOf(mime: string): MediaKind | null {
  if (VIDEO_MIME.has(mime.trim().toLowerCase())) return 'video';
  if (AUDIO_MIME.has(mime.trim().toLowerCase())) return 'audio';
  return null;
}

/** Validate a playback config. Returns normalized config or errors. */
export function validatePlayback(config: unknown): { ok: boolean; errors: string[]; value?: MediaPlaybackConfig } {
  const c = (config ?? {}) as Record<string, unknown>;
  const errors: string[] = [];
  const value: MediaPlaybackConfig = { ...DEFAULT_PLAYBACK };

  if (c.autoplay !== undefined) value.autoplay = Boolean(c.autoplay);
  if (c.loop !== undefined) value.loop = Boolean(c.loop);
  if (c.muted !== undefined) value.muted = Boolean(c.muted);
  if (c.volume !== undefined) {
    const v = Number(c.volume);
    if (!(v >= 0 && v <= 1)) errors.push('volume must be between 0 and 1.');
    else value.volume = v;
  }
  if (c.start !== undefined) {
    const v = Number(c.start);
    if (!(v >= 0)) errors.push('start must be >= 0.');
    else value.start = v;
  }
  if (c.end !== undefined && c.end !== null) {
    const v = Number(c.end);
    if (!(v > 0)) errors.push('end must be > 0 or null.');
    else value.end = v;
  }
  if (value.end != null && !(value.end > value.start)) {
    errors.push('end must be after start.');
  }
  return { ok: errors.length === 0, errors, value: errors.length ? undefined : value };
}

/** Element props for inserting a media file as a `media-frame`. */
export function mediaElementProps(url: string, playback: MediaPlaybackConfig) {
  return {
    imageUrl: url,
    metadata: { media: { ...playback } },
  };
}

/** Read playback config back from an element (renderer + panel). */
export function readPlayback(el: { metadata?: Record<string, unknown> | undefined } | null | undefined): MediaPlaybackConfig {
  const raw = ((el?.metadata as Record<string, unknown> | undefined)?.media ?? {}) as Record<string, unknown>;
  const v = validatePlayback(raw);
  return v.ok ? v.value! : DEFAULT_PLAYBACK;
}
