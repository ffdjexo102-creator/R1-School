// ─── External video import (YouTube only, SSRF-safe) ───────────────────────
//
// SECURITY MODEL — the server NEVER fetches a user-supplied URL.
//   1. The URL is parsed against a host allowlist over https only.
//   2. A provider video id is extracted and must match ^[A-Za-z0-9_-]{11}$.
//   3. The embed URL is BUILT from that id with a hardcoded host, so no
//      user-controlled hostname ever reaches the browser or the network.
//   4. Optional availability verification calls a hardcoded oEmbed endpoint
//      (youtube.com) — never the teacher's URL — with a timeout, and re-checks
//      the final response host against the allowlist after redirects.
// This makes SSRF, private-network access and unsafe schemes structurally
// impossible rather than merely filtered.

import { ALLOWED_EXTERNAL_PROVIDERS } from './constants';

export type ExternalProvider = 'youtube';

export interface ParsedExternalVideo {
  provider: ExternalProvider;
  /** The 11-character provider video id. */
  id: string;
}

/** Hostnames that may appear in an imported link. */
const ALLOWED_HOSTS = new Set([
  'youtube.com',
  'www.youtube.com',
  'm.youtube.com',
  'music.youtube.com',
  'youtu.be',
  'youtube-nocookie.com',
  'www.youtube-nocookie.com',
]);

const VIDEO_ID_RE = /^[A-Za-z0-9_-]{11}$/;

export function isAllowedExternalProvider(value: string): value is ExternalProvider {
  return (ALLOWED_EXTERNAL_PROVIDERS as readonly string[]).includes(value);
}

/**
 * Parse and validate an external video URL. Returns null for anything that is
 * not an allowlisted https YouTube link with a well-formed video id.
 */
export function parseExternalVideoUrl(raw: unknown): ParsedExternalVideo | null {
  if (typeof raw !== 'string') return null;
  const trimmed = raw.trim();
  if (!trimmed || trimmed.length > 500) return null;

  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    return null;
  }

  // https only — http, javascript:, data: and every other scheme are refused.
  if (url.protocol !== 'https:') return null;
  if (!ALLOWED_HOSTS.has(url.hostname.toLowerCase())) return null;

  // Credentials in the URL are always a smuggling attempt.
  if (url.username || url.password) return null;

  let id: string | null = null;
  const host = url.hostname.toLowerCase();

  if (host === 'youtu.be') {
    id = url.pathname.split('/')[1] ?? null;
  } else if (url.pathname === '/watch') {
    id = url.searchParams.get('v');
  } else {
    const segments = url.pathname.split('/').filter(Boolean);
    if (
      segments.length >= 2 &&
      ['shorts', 'embed', 'live', 'v'].includes(segments[0].toLowerCase())
    ) {
      id = segments[1];
    }
  }

  if (!id || !VIDEO_ID_RE.test(id)) return null;
  return { provider: 'youtube', id };
}

/**
 * The embed URL players may load. Built from validated parts only — never
 * from the raw user input.
 */
export function buildExternalEmbedUrl(parsed: ParsedExternalVideo): string {
  switch (parsed.provider) {
    case 'youtube':
      return `https://www.youtube-nocookie.com/embed/${parsed.id}`;
    default:
      throw new Error('unsupported_provider');
  }
}

export interface ExternalVideoCheck {
  available: boolean;
  title: string | null;
  thumbnailUrl: string | null;
  /** 'ok' when the provider confirmed, otherwise a reason token. */
  reason: 'ok' | 'unavailable' | 'network_error';
}

/**
 * Best-effort availability check via the provider's oEmbed endpoint.
 * The hostname is hardcoded, so this cannot be steered at an internal host.
 */
export async function checkExternalVideo(
  parsed: ParsedExternalVideo,
  fetchImpl: typeof fetch = fetch
): Promise<ExternalVideoCheck> {
  if (parsed.provider !== 'youtube') {
    return { available: false, title: null, thumbnailUrl: null, reason: 'unavailable' };
  }

  const target = `https://www.youtube.com/watch?v=${parsed.id}`;
  const endpoint = `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(target)}`;

  let res: Response;
  try {
    res = await fetchImpl(endpoint, {
      redirect: 'follow',
      signal: AbortSignal.timeout(5000),
      headers: { accept: 'application/json' },
    });
  } catch {
    return { available: false, title: null, thumbnailUrl: null, reason: 'network_error' };
  }

  // After any redirect, the final host must still be allowlisted.
  try {
    const finalHost = new URL(res.url).hostname.toLowerCase();
    if (!ALLOWED_HOSTS.has(finalHost)) {
      return { available: false, title: null, thumbnailUrl: null, reason: 'unavailable' };
    }
  } catch {
    return { available: false, title: null, thumbnailUrl: null, reason: 'unavailable' };
  }

  if (res.status === 400 || res.status === 404 || res.status === 401 || res.status === 403) {
    // YouTube answers 400/404 for deleted, private or restricted videos.
    return { available: false, title: null, thumbnailUrl: null, reason: 'unavailable' };
  }
  if (!res.ok) {
    return { available: false, title: null, thumbnailUrl: null, reason: 'network_error' };
  }

  try {
    const data = (await res.json()) as { title?: string; thumbnail_url?: string };
    return {
      available: true,
      title: typeof data.title === 'string' ? data.title.slice(0, 200) : null,
      thumbnailUrl:
        typeof data.thumbnail_url === 'string' && data.thumbnail_url.startsWith('https://')
          ? data.thumbnail_url
          : null,
      reason: 'ok',
    };
  } catch {
    return { available: false, title: null, thumbnailUrl: null, reason: 'network_error' };
  }
}
