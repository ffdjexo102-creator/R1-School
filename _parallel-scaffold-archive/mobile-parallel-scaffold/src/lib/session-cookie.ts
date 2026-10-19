/**
 * Supabase SSR session-cookie bridge.
 *
 * WHY THIS EXISTS
 * The R1 School web API authenticates every route from the SSR session cookie
 * (`createServerSupabaseClient()` reads `next/headers` cookies; there is no
 * `Authorization: Bearer` support except on `GET /api/plans/me`). A native app
 * cannot receive `Set-Cookie` from a Next.js route handler, so this module
 * reconstructs the exact cookie the server expects from a Supabase JS session.
 *
 * Faithfulness notes (verified against the installed `@supabase/ssr@0.1.0`,
 * `dist/index.mjs`):
 *  - storage key: `sb-<project-ref>-auth-token` (supabase-js default, because
 *    the server passes no `cookieOptions.name`);
 *  - cookie value: the RAW `JSON.stringify(session)` string — 0.1.x does not
 *    base64-prefix values — split so that
 *    `encodeURIComponent(chunk).length <= 3180` (`MAX_CHUNK_SIZE`);
 *  - chunk names: `<key>.0`, `<key>.1`, … (unsuffixed when it fits in one);
 *  - value encoding: the `cookie` package's `encode()`.
 *
 * VERSION SENSITIVITY: a major/minor bump of `@supabase/ssr` (>=0.2) may change
 * the value format. `mobile/README.md` records the verification steps.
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
    const host = new URL(supabaseUrl).host;
    const ref = host.split('.')[0] ?? '';
    return ref;
  } catch {
    return '';
  }
}

export function sessionStorageKey(supabaseUrl: string): string {
  const ref = projectRefFromUrl(supabaseUrl);
  return ref ? `sb-${ref}-auth-token` : 'sb-auth-token';
}

/**
 * Mirror of the `cookie` package's `encode()` used by `serialize()`.
 * (encodeURIComponent, then un-escape the chars `serialize` leaves literal, and
 * escape the parentheses.)
 */
export function encodeCookieValue(value: string): string {
  return encodeURIComponent(value)
    .replace(/%(2[346B]|5E|60|7C)/g, decodeURIComponent)
    .replace(/[()]/g, (char) => (char === '(' ? '%28' : '%29'));
}

/**
 * Mirror of `@supabase/ssr` `createChunks`: measures the URI-encoded value and
 * slices it at escape-sequence boundaries so every chunk is independently
 * decodable. Returns a single unsuffixed pair when it fits.
 */
export function createChunks(
  key: string,
  value: string,
  chunkSize: number = SSR_MAX_CHUNK_SIZE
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
        if (error instanceof URIError && encodedChunkHead.at(-3) === '%' && encodedChunkHead.length > 3) {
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

/**
 * Build the `Cookie` header the Next.js server reads. Returns null when there
 * is no usable session.
 */
export function buildSessionCookieHeader(
  session: BridgeableSession | null | undefined,
  supabaseUrl: string
): string | null {
  if (!session?.access_token) return null;
  const key = sessionStorageKey(supabaseUrl);
  const pairs = createChunks(key, JSON.stringify(session));
  return pairs.map((pair) => `${pair.name}=${encodeCookieValue(pair.value)}`).join('; ');
}

/**
 * Build a `Cookie` header that clears every chunk of the session, for sign-out.
 * `maxChunks` bounds the sweep so a corrupt cookie can never loop forever.
 */
export function clearSessionCookieHeader(supabaseUrl: string, maxChunks = 8): string {
  const key = sessionStorageKey(supabaseUrl);
  const names = [key, ...Array.from({ length: maxChunks }, (_, i) => `${key}.${i}`)];
  return names.map((name) => `${name}=`).join('; ');
}