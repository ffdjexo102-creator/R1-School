import { describe, expect, it } from 'vitest';
import { NextRequest, NextResponse } from 'next/server';
import {
  recoverInvalidAuthSession,
  clearSupabaseAuthCookiesOnResponse,
} from '@/lib/supabase/middleware';

/**
 * Unit contracts for the session-recovery helpers (real implementations, no
 * mocks): the stale-cookie sweep runs on real NextRequest/NextResponse
 * objects so header semantics (Max-Age=0 deletions, request Cookie-header
 * mutation) are verified against actual Next runtime behaviour.
 */

const REF = 'sb-testref-auth-token';

function requestWithCookies(entries: string[]): NextRequest {
  return new NextRequest('http://localhost:3000/community', {
    headers: { cookie: entries.join('; ') },
  });
}

type CookieLike = { name: string; maxAge?: number; expires?: Date | string };

function deletions(response: NextResponse): CookieLike[] {
  return (response.cookies.getAll() as CookieLike[]).filter(
    (c) => c.maxAge === 0 || (c.expires instanceof Date && c.expires.getTime() <= 0)
  );
}

describe('recoverInvalidAuthSession', () => {
  it('sweeps every chunk/verifier cookie on the request AND the response', () => {
    const request = requestWithCookies([
      `${REF}=eyJhbGciOiJIUzI1NiJ9.stale.sig`,
      `${REF}.0=part0ofStaleSession`,
      `${REF}.1=part1ofStaleSession`,
      `${REF}-code-verifier=pkceLeftoverVerifier`,
      'theme=dark',
    ]);
    const original = NextResponse.next();

    const { response, clearedCookieNames } = recoverInvalidAuthSession(request, original);

    // Response: one Max-Age=0 deletion per auth cookie, and nothing else.
    const deletedNames = deletions(response).map((c) => c.name).sort();
    const expected = [REF, `${REF}.0`, `${REF}.1`, `${REF}-code-verifier`].sort();
    expect(deletedNames).toEqual(expected);
    expect(deletedNames).not.toContain('theme');
    expect([...clearedCookieNames].sort()).toEqual(expected);

    // Request: the Cookie header no longer advertises the stale session, so
    // the downstream handler resolves the caller as truly anonymous.
    const remaining = request.cookies.getAll().map((c) => c.name);
    expect(remaining).toContain('theme');
    for (const name of deletedNames) {
      expect(remaining).not.toContain(name);
    }

    // The individually-swept cookies never receive a new value.
    const valueEntries = (response.cookies.getAll() as CookieLike[]).filter((c) =>
      deletedNames.includes(c.name)
    );
    for (const entry of valueEntries) {
      expect(entry.maxAge).toBe(0);
    }
    expect(response.status).toBe(200);
  });

  it('leaves everything untouched when no auth cookies are present', () => {
    const request = requestWithCookies(['theme=dark', 'consent=1']);
    const original = NextResponse.next();
    const { response, clearedCookieNames } = recoverInvalidAuthSession(request, original);
    expect(clearedCookieNames).toEqual([]);
    expect(deletions(response)).toHaveLength(0);
    expect(request.cookies.getAll().map((c) => c.name)).toEqual(['theme', 'consent']);
  });
});

describe('clearSupabaseAuthCookiesOnResponse (redirect use case)', () => {
  it('deletes auth cookies on a redirect response, never unrelated ones', () => {
    const redirect = NextResponse.redirect(
      new URL('http://localhost:3000/auth/login?next=/community')
    );
    clearSupabaseAuthCookiesOnResponse(redirect, [
      REF,
      `${REF}.0`,
      `${REF}.1`,
      `${REF}-code-verifier`,
      'theme',
    ]);
    const deletedNames = deletions(redirect).map((c) => c.name).sort();
    expect(deletedNames).toEqual(
      [REF, `${REF}.0`, `${REF}.1`, `${REF}-code-verifier`].sort()
    );
    expect(deletedNames).not.toContain('theme');
  });

  it('does nothing on an empty name list', () => {
    const redirect = NextResponse.redirect(
      new URL('http://localhost:3000/auth/login?next=/community')
    );
    clearSupabaseAuthCookiesOnResponse(redirect, []);
    expect(deletions(redirect)).toHaveLength(0);
  });
});
