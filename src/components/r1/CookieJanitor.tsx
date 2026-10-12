'use client';

import { useEffect } from 'react';

/**
 * Stale Supabase-cookie janitor (runtime HTTP health, not auth logic).
 *
 * Background: `localhost` cookies are shared across ALL local ports and every
 * Supabase project ever used on this machine. Each abandoned
 * `sb-<old-ref>-auth-token*` cookie (~2–4 KB) is sent on EVERY request —
 * including each `/_next/static/*` asset — so a page load fires a burst of
 * requests whose Cookie line exceeds Node's 16 KB header limit. The custom
 * server then logs `clientError Parse Error: Header overflow` before Next.js
 * (or any cookie-clearing server code) can run.
 *
 * This component runs once on boot and ONLY when the total Cookie header is
 * dangerously large (> 8 KB). It expires cookies that clearly belong to a
 * DIFFERENT Supabase project (`sb-<ref>-auth-token*` where `<ref>` does not
 * match the current NEXT_PUBLIC_SUPABASE_URL). The current session is never
 * touched, and when the project ref cannot be determined it does nothing
 * (fail closed). Only cookie NAMES and sizes are logged — never values.
 */
function currentProjectRef(): string | null {
  try {
    const url = process.env.NEXT_PUBLIC_SUPABASE_URL || '';
    const host = new URL(url).hostname; // e.g. "<ref>.supabase.co"
    const ref = host.split('.')[0] || '';
    return /^[a-z0-9]{10,}$/i.test(ref) ? ref : null;
  } catch {
    return null;
  }
}

function expireCookie(name: string) {
  // App cookies are written with Path=/ on the current host (localhost gets no
  // Domain attribute), so expiring with Path=/ removes them.
  document.cookie = `${name}=; Max-Age=0; Path=/; SameSite=Lax`;
}

export function CookieJanitor() {
  useEffect(() => {
    try {
      if (typeof document === 'undefined') return;
      const jar = document.cookie;
      if (jar.length <= 8 * 1024) return; // healthy — zero impact path
      const ref = currentProjectRef();
      if (!ref) return; // fail closed: never delete when unsure
      const names = jar.split(';').map((p) => p.split('=')[0]?.trim() || '');
      const stale = names.filter(
        (n) => /^sb-.+-auth-token(\.\d+)?$/.test(n) && !n.startsWith(`sb-${ref}-auth-token`),
      );
      const unique = [...new Set(stale)];
      unique.forEach(expireCookie);
      // Names + counts only — never cookie values.
      // eslint-disable-next-line no-console
      console.warn(
        `[r1-cookie-janitor] oversized cookie jar (${jar.length} chars); expired ${unique.length} stale session cookie(s): ${unique.slice(0, 10).join(', ') || 'none'}`,
      );
    } catch {
      /* janitor must never break boot */
    }
  }, []);
  return null;
}
