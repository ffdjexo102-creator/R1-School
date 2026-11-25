/**
 * Supabase SSR session-cookie bridge (isolated Agent 2 adapter).
 *
 * WHY THIS EXISTS
 * `src/lib/api/client.ts` (Agent 1) authenticates with `Authorization: Bearer`
 * and therefore refuses every `/api/*` route except the two that implement a
 * bearer fallback — the rest of the web API reads the session *cookie* via
 * `createServerSupabaseClient()` and would 401 a native client.
 *
 * Rather than edit Agent 1's client or the server, this adapter reconstructs
 * the exact cookie the Next.js route handler already reads. That makes every
 * existing route (presentations, courses, ai/chat, r1tube, ...) reachable from
 * the phone with **zero server-side changes**, while the server keeps its
 * cookie-origin security model.
 *
 * Fidelity notes — verified against both `@supabase/ssr@0.1.0` and the
 * installed `@supabase/ssr@0.12.7` (`node_modules/@supabase/ssr/dist/module/cookies.js`):
 *  - key: `sb-<project-ref>-auth-token` (supabase-js default, since the server
 *    passes no `cookieOptions.name`);
 *  - value: raw `JSON.stringify(session)` string (`decodeChunkedCookieValue()`
 *    accepts raw JSON payloads directly without requiring a `base64-` prefix);
 *    `encodeURIComponent(chunk).length <= MAX_CHUNK_SIZE` (3180);
 *  - chunk names: `<key>.0`, `<key>.1`, ... (unsuffixed when it fits);
 *  - value encoding: the `cookie` package's `encode()`.
 *
 * VERSION SENSITIVITY: a bump of `@supabase/ssr` to >= 0.2 may change the value
 * format. `session-cookie.test.ts` pins the current behaviour so a dependency
 * bump fails loudly rather than silently 401ing the whole app.
 */

/** `@supabase/ssr@0.1.x` chunk budget (dist/index.mjs: MAX_CHUNK_SIZE). */
export const SSR_MAX_CHUNK_SIZE = 3180;

export interface CookiePair {
  name: string;
  value: string;
}

/** `https://abcdefgh.supabase.co` → `abcdefgh`. */
export function projectRefFromUrl(supabaseUrl: string): string {
  try {
    return new URL(supabaseUrl).hostname.split('.')[0] ?? '';
  } catch {
    return '';
  }
}

export function sessionStorageKey(supabaseUrl: string): string {
  const ref = projectRefFromUrl(supabaseUrl);
  return ref ? `sb-${ref}-auth-token` : 'sb-auth-token';
}

/** Mirror of the `cookie` package's `encode()` used by `serialize()`. */
export function encodeCookieValue(value: string): string {
  return encodeURIComponent(value)
    .replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent)
    .replace(/[()]/g, (char) => (char === '(' ? '%28' : '%29'));
}

/**
 * Mirror of `@supabase/ssr` `createChunks`: the budget is measured over the
 * URI-encoded value and slices land on escape-sequence boundaries so every
 * chunk is independently decodable.
 */
export function createChunks(
  key: string,
  value: string,
  chunkSize: number = SSR_MAX_CHUNK_SIZE,
): CookiePair[] {
  let encodedValue = encodeURIComponent(value);
  if (encodedValue.length <= chunkSize) {
    return [{ name: key, value }];
  }

  const chunks: string[] = [];
  while (encodedValue.length > 0) {
    let encodedChunkHead = encodedValue.slice(0, chunkSize);
    const lastEscapePos = encodedChunkHead.lastIndexOf('%');
    if (lastEscapePos > chunkSize - 3) {
      encodedChunkHead = encodedChunkHead.slice(0, lastEscapePos);
    }

    let valueHead = '';
    while (encodedChunkHead.length > 0) {
      try {
        valueHead = decodeURIComponent(encodedChunkHead);
        break;
      } catch (error) {
        if (
          error instanceof URIError &&
          encodedChunkHead.at(-3) === '%' &&
          encodedChunkHead.length > 3
        ) {
          encodedChunkHead = encodedChunkHead.slice(0, encodedChunkHead.length - 3);
        } else {
          throw error;
        }
      }
    }

    chunks.push(valueHead);
    encodedValue = encodedValue.slice(encodedChunkHead.length);
  }

  return chunks.map((chunk, index) => ({ name: `${key}.${index}`, value: chunk }));
}

export interface BridgeableSession {
  access_token?: string;
  refresh_token?: string;
  token_type?: string;
  expires_in?: number;
  expires_at?: number;
  user?: unknown;
}

/** Build the `Cookie` header the Next.js server reads; null when signed out. */
export function buildSessionCookieHeader(
  session: BridgeableSession | null | undefined,
  supabaseUrl: string,
): string | null {
  if (!session?.access_token) return null;
  const key = sessionStorageKey(supabaseUrl);
  return createChunks(key, JSON.stringify(session))
    .map((pair) => `${pair.name}=${encodeCookieValue(pair.value)}`)
    .join('; ');
}

/** Cookie header that clears every chunk of the session (sign-out). */
export function clearSessionCookieHeader(supabaseUrl: string, maxChunks = 8): string {
  const key = sessionStorageKey(supabaseUrl);
  const names = [key, ...Array.from({ length: maxChunks }, (_, i) => `${key}.${i}`)];
  return names.map((name) => `${name}=`).join('; ');
}