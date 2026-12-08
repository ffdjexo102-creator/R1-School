'use strict';

/**
 * R1 University Desktop — native OAuth / session bootstrap (main process).
 *
 * Desktop apps authenticate like native apps: the system browser runs the
 * Google consent screen (never an Electron window), and control returns to
 * the app through its registered protocol handler (`r1://auth/callback`).
 *
 * Flow (Google):
 *   1. `beginGoogleSignIn()` mints a PKCE pair + one-shot state and returns
 *      the Supabase `/authorize` URL. Main opens it in the system browser.
 *      The state is embedded in the redirect URL itself
 *      (`r1://auth/callback?state=…`) so the callback can be bound to this
 *      flow — Supabase appends `code` (and echoes the query) on return.
 *   2. The OS routes `r1://auth/callback?state=…&code=…` into the app
 *      (single-instance lock; cold start or second-instance).
 *   3. `handleOAuthCallback()` validates state (timing-safe, one-shot,
 *      TTL'd), exchanges the code at Supabase's token endpoint using the
 *      verifier that never left this process, and writes the resulting
 *      session into the app view's cookie jar **through `@supabase/ssr`'s
 *      own serializer** — the exact format the web app's server and client
 *      already read. No token ever crosses an IPC boundary into a renderer.
 *   4. The app view then loads the workspace; the site's own middleware and
 *      client hydrate the session from those cookies, unchanged.
 *
 * Email/password and phone OTP reuse the same session bootstrap through
 * Supabase's public REST endpoints (publishable key only — the same key the
 * web bundle already ships).
 *
 * Supabase requires `r1://auth/callback` in Auth → URL Configuration →
 * Redirect URLs (one production allowlist entry, owner-approved).
 */

const crypto = require('node:crypto');
const path = require('node:path');
const { Module } = require('node:module');

// ── Identity (same values the web bundle ships as fallbacks) ────────────────
const SUPABASE_FALLBACK_HOST = 'pdioqpxvgiotuhkvbchj.supabase.co';
const SUPABASE_FALLBACK_KEY = 'sb_publishable_Hx0b5j1N-F00qM9LdiLmIA_jWnSXuhj';

/** The primary redirect URL allowlisted in Supabase Auth -> URL Configuration. */
const OAUTH_REDIRECT_URI = 'r1university://auth-callback';
/** Pending flow lifetime: covers slow consent screens, not abandoned tabs. */
const PENDING_TTL_MS = 10 * 60 * 1000;

/** Pending OAuth flow — exactly one at a time. */
let pending = null;

function b64url(buf) {
  return buf.toString('base64url');
}

function timingSafeEq(a, b) {
  const ab = Buffer.from(a);
  const bb = Buffer.from(b);
  return ab.length === bb.length && crypto.timingSafeEqual(ab, bb);
}

/** Resolve `@supabase/ssr` from the SERVER runtime (dev: repo; prod: resources). */
function loadSsr(serverRoot) {
  const req = Module.createRequire(path.join(serverRoot, 'package.json'));
  return req('@supabase/ssr');
}

/** Supabase project config (public values only). */
function supabaseConfig() {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL || `https://${SUPABASE_FALLBACK_HOST}`;
  const key = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY || SUPABASE_FALLBACK_KEY;
  return { url, key, host: new URL(url).host };
}

/** Normalize any Supabase error payload into a human line. */
function authErrorText(status, body) {
  let msg = '';
  try {
    const j = JSON.parse(body);
    msg = j.msg || j.error_description || j.error || j.message || j.code || '';
  } catch {
    msg = String(body || '').slice(0, 200);
  }
  if (!msg) msg = `authentication request failed (${status})`;
  return msg;
}

function sanitizeNextPath(nextPath) {
  if (typeof nextPath !== 'string') return '/community';
  if (!nextPath.startsWith('/') || nextPath.startsWith('//') || nextPath.includes('\\') || nextPath.length > 200) {
    return '/community';
  }
  return nextPath;
}

/**
 * A `DesktopAuth` binds one Electron session (cookie jar) to one server
 * runtime (where `@supabase/ssr` lives). Construct after the host reports
 * ready; methods are safe to call before that only as documented.
 */
class DesktopAuth {
  /**
   * @param {{
   *   electronSession: Electron.Session,
   *   appOrigin: string,          // http://localhost:<port>
   *   serverRoot: string,         // dir containing the runtime package.json
   *   log?: (line: string) => void,
   * }} opts
   */
  constructor(opts) {
    this.ses = opts.electronSession;
    this.appOrigin = opts.appOrigin;
    this.serverRoot = opts.serverRoot;
    this.log = opts.log || (() => {});
  }

  // ── Cookie jar bridge (Electron session ⇄ @supabase/ssr) ────────────────
  /** Cookies visible to the app origin, in ssr's getAll shape. */
  async #jarGetAll() {
    const list = await this.ses.cookies.get({ url: this.appOrigin });
    return list.map((c) => ({ name: c.name, value: c.value }));
  }

  /** Persist cookies exactly as @supabase/ssr computed them. */
  async #jarSetAll(cookiesToSet) {
    const isHttps = this.appOrigin.startsWith('https:');
    for (const { name, value, options } of cookiesToSet) {
      if (!name || typeof value !== 'string') continue;
      const opt = options || {};
      // ssr signals cookie REMOVAL with an empty value or a non-positive
      // maxAge — remove explicitly instead of relying on expiry edge cases.
      const isRemoval = value === ''
        || (typeof opt.maxAge === 'number' && opt.maxAge <= 0)
        || (opt.expires instanceof Date && opt.expires.getTime() <= Date.now());
      if (isRemoval) {
        await this.ses.cookies.remove(this.appOrigin, name).catch(() => {});
        continue;
      }
      const set = {
        url: this.appOrigin,
        name,
        value,
        path: typeof opt.path === 'string' ? opt.path : '/',
        secure: isHttps ? !!opt.secure : false,
        httpOnly: !!opt.httpOnly,
      };
      if (typeof opt.domain === 'string' && opt.domain) set.domain = opt.domain;
      if (opt.sameSite === 'none') set.sameSite = 'no_restriction';
      else if (opt.sameSite === 'strict') set.sameSite = 'strict';
      else set.sameSite = 'lax';
      // expires: ssr passes a maxAge (seconds) or an absolute Date/seconds.
      let expSec = null;
      if (typeof opt.maxAge === 'number') expSec = Math.floor(Date.now() / 1000) + opt.maxAge;
      else if (opt.expires instanceof Date) expSec = Math.floor(opt.expires.getTime() / 1000);
      else if (typeof opt.expires === 'number') expSec = Math.floor(opt.expires);
      if (Number.isFinite(expSec) && expSec > 0) set.expirationDate = expSec;
      try {
        await this.ses.cookies.set(set);
      } catch (err) {
        // http://localhost is a secure context, but if a Secure attribute ever
        // reaches us on plain http, retry without it rather than lose the session.
        if (set.secure) {
          set.secure = false;
          await this.ses.cookies.set(set).catch(() => {});
        } else {
          this.log(`[r1-auth] cookie set failed for ${name}: ${err?.message || err}`);
        }
      }
    }
  }

  /** ssr server client bound to the Electron cookie jar (bootstrap only). */
  #client() {
    const { url, key } = supabaseConfig();
    const ssr = loadSsr(this.serverRoot);
    return ssr.createServerClient(url, key, {
      cookies: {
        getAll: () => this.#jarGetAll(),
        setAll: (c) => this.#jarSetAll(c),
      },
      auth: {
        autoRefreshToken: false, // the app view's own client owns refreshing
        detectSessionInUrl: false,
        persistSession: true,
      },
    });
  }

  // ── Google (system browser + r1university://auth-callback) ────────────────
  /**
   * Mint a new pending Google flow. Resolves to the URL to open in the
   * system browser. Replaces any prior pending flow (state is one-shot).
   * @param {string} [nextPath='/community']
   */
  async beginGoogleSignIn(nextPath = '/community') {
    const { url: base, host } = supabaseConfig();
    const state = b64url(crypto.randomBytes(24));
    const verifier = b64url(crypto.randomBytes(48));
    const challenge = b64url(crypto.createHash('sha256').update(verifier).digest());
    const safeNext = sanitizeNextPath(nextPath);

    const authorize = new URL(`${base}/auth/v1/authorize`);
    authorize.searchParams.set('provider', 'google');
    // State rides INSIDE the redirect URL: Supabase echoes the query back
    // alongside the appended `code`, binding the callback to this flow.
    authorize.searchParams.set('redirect_to', `${OAUTH_REDIRECT_URI}?state=${encodeURIComponent(state)}`);
    authorize.searchParams.set('code_challenge', challenge);
    authorize.searchParams.set('code_challenge_method', 'S256');
    authorize.searchParams.set('access_type', 'offline');
    authorize.searchParams.set('prompt', 'consent');

    pending = { kind: 'google', state, verifier, host, nextPath: safeNext, expiresAt: Date.now() + PENDING_TTL_MS, timer: null };
    this.log(`[r1-auth] google flow started (state=${state.slice(0, 6)}…, redirect=${OAUTH_REDIRECT_URI})`);
    return authorize.href;
  }

  /** True while a Google flow is awaiting the browser round trip. */
  isGooglePending() {
    return !!pending && pending.kind === 'google' && Date.now() < pending.expiresAt;
  }

  /** True when a Google flow exists but has blown its TTL (UI watchdog). */
  isGoogleFlowExpired() {
    return !!pending && pending.kind === 'google' && Date.now() >= pending.expiresAt;
  }

  /**
   * True when the cookie jar holds a Supabase session (valid or expired).
   * Used to distinguish "stale callback for a signed-in user" (ignore) from
   * "callback with nowhere to go" (surface the auth screen).
   */
  async hasSessionCookie() {
    try {
      const all = await this.ses.cookies.get({ url: this.appOrigin });
      return all.some((c) => /^sb-.*auth-token/.test(c.name));
    } catch {
      return false;
    }
  }

  /** Cancel/clear the pending flow (user cancel, timeout, sign-out). */
  cancelPending(reason = 'cancelled') {
    if (pending?.timer) clearTimeout(pending.timer);
    if (pending) this.log(`[r1-auth] pending flow ${reason}`);
    pending = null;
  }

  /**
   * Consume an `r1://auth/callback?...` deep link. Only a pending, unexpired
   * flow with a timing-safe state match proceeds; the code is single-use at
   * Supabase, so replays fail the exchange and land in the error state.
   *
   * @param {URLSearchParams} query parsed from the deep link
   * @returns {Promise<{ok: true, email: string|null}|{ok: false, reason: string, message: string}>}
   */
  async handleOAuthCallback(query) {
    const err = query.get('error');
    const errDesc = query.get('error_description') || '';
    if (err) {
      this.cancelPending('error-redirect');
      return { ok: false, reason: 'provider-error', message: errDesc || err };
    }
    const code = query.get('code');
    const state = query.get('state');
    if (!code || !state) {
      return { ok: false, reason: 'missing-params', message: 'The authentication response was incomplete.' };
    }
    if (!pending || pending.kind !== 'google') {
      return { ok: false, reason: 'no-pending-flow', message: 'No sign-in is in progress. Please try again.' };
    }
    if (Date.now() >= pending.expiresAt) {
      this.cancelPending('expired');
      return { ok: false, reason: 'expired', message: 'This sign-in attempt expired. Please try again.' };
    }
    if (!timingSafeEq(state, pending.state)) {
      return { ok: false, reason: 'state-mismatch', message: 'The sign-in response did not match this app. Please try again.' };
    }
    const flow = pending;
    this.cancelPending('consumed'); // one-shot: a second delivery cannot replay

    try {
      const { url: base, key } = supabaseConfig();
      const res = await fetch(`${base}/auth/v1/token?grant_type=pkce`, {
        method: 'POST',
        headers: { 'apikey': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ auth_code: code, code_verifier: flow.verifier }),
      });
      const body = await res.text();
      if (!res.ok) {
        const message = authErrorText(res.status, body);
        this.log(`[r1-auth] pkce exchange failed: ${res.status} ${message}`);
        return { ok: false, reason: 'exchange-failed', message };
      }
      const session = JSON.parse(body);
      if (!session || !session.access_token || !session.refresh_token) {
        return { ok: false, reason: 'bad-session', message: 'The sign-in response was invalid. Please try again.' };
      }
      const email = await this.#persistSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      return { ok: true, email, nextPath: flow.nextPath || '/community' };
    } catch (err2) {
      this.log(`[r1-auth] pkce exchange threw: ${err2?.message || err2}`);
      return { ok: false, reason: 'network', message: 'Could not reach the authentication service. Check your connection and try again.' };
    }
  }

  // ── Session persistence (shared by every method) ─────────────────────────
  /**
   * Write a session into the app view's cookie jar through @supabase/ssr's
   * serializer, so the web app's middleware + client see it unchanged.
   * Returns the signed-in email (or null when the API withholds it).
   */
  async #persistSession({ access_token, refresh_token }) {
    const client = this.#client();
    const { data, error } = await client.auth.setSession({ access_token, refresh_token });
    if (error) throw new Error(error.message);
    return data?.user?.email || null;
  }

  // ── Email + password (REST; publishable key only) ────────────────────────
  /** @returns {Promise<{ok: true, email: string|null, needsConfirm?: boolean}|{ok: false, message: string}>} */
  async signInWithPassword(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string') {
      return { ok: false, message: 'Enter your email and password.' };
    }
    const { url: base, key } = supabaseConfig();
    try {
      const res = await fetch(`${base}/auth/v1/token?grant_type=password`, {
        method: 'POST',
        headers: { 'apikey': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = await res.text();
      if (!res.ok) {
        const msg = authErrorText(res.status, body);
        return { ok: false, message: /invalid login/i.test(msg) ? 'Incorrect email or password.' : msg };
      }
      const session = JSON.parse(body);
      if (!session.access_token || !session.refresh_token) {
        return { ok: false, message: 'The sign-in response was invalid. Please try again.' };
      }
      const email2 = await this.#persistSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      return { ok: true, email: email2 };
    } catch (err) {
      this.log(`[r1-auth] password grant threw: ${err?.message || err}`);
      return { ok: false, message: 'Could not reach the authentication service. Check your connection and try again.' };
    }
  }

  // ── Phone OTP ─────────────────────────────────────────────────────────────
  /** @returns {Promise<{ok: true}|{ok: false, message: string}>} */
  async sendOtp(phone) {
    if (typeof phone !== 'string' || !/^\+?[0-9][0-9\s-]{5,20}$/.test(phone.trim())) {
      return { ok: false, message: 'Enter a valid phone number including the country code.' };
    }
    const { url: base, key } = supabaseConfig();
    try {
      const res = await fetch(`${base}/auth/v1/otp`, {
        method: 'POST',
        headers: { 'apikey': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ phone: phone.trim() }),
      });
      const body = await res.text();
      if (!res.ok) return { ok: false, message: authErrorText(res.status, body) };
      return { ok: true };
    } catch (err) {
      this.log(`[r1-auth] otp send threw: ${err?.message || err}`);
      return { ok: false, message: 'Could not send the code. Check your connection and try again.' };
    }
  }

  /** @returns {Promise<{ok: true, email: string|null}|{ok: false, message: string}>} */
  async verifyOtp(phone, token) {
    if (typeof phone !== 'string' || typeof token !== 'string' || !/^[0-9]{4,10}$/.test(token.trim())) {
      return { ok: false, message: 'Enter the code from the SMS message.' };
    }
    const { url: base, key } = supabaseConfig();
    try {
      const res = await fetch(`${base}/auth/v1/verify`, {
        method: 'POST',
        headers: { 'apikey': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ type: 'sms', phone: phone.trim(), token: token.trim() }),
      });
      const body = await res.text();
      if (!res.ok) return { ok: false, message: authErrorText(res.status, body) };
      const session = JSON.parse(body);
      if (!session.access_token || !session.refresh_token) {
        return { ok: false, message: 'The verification response was invalid. Please try again.' };
      }
      const email = await this.#persistSession({ access_token: session.access_token, refresh_token: session.refresh_token });
      return { ok: true, email, nextPath: flow.nextPath || '/community' };
    } catch (err) {
      this.log(`[r1-auth] otp verify threw: ${err?.message || err}`);
      return { ok: false, message: 'Could not verify the code. Check your connection and try again.' };
    }
  }

  // ── Email signup (REST; publishable key only) ────────────────────────────
  /**
   * Create an account. With email auto-confirm on, a session comes back and
   * the user signs straight in; otherwise they confirm via the emailed link
   * (which lands on the deployed web app, by design) and then sign in.
   * @returns {Promise<{ok: true, email: string|null, needsConfirm?: boolean}|{ok: false, message: string}>}
   */
  async signUp(email, password) {
    if (typeof email !== 'string' || typeof password !== 'string') {
      return { ok: false, message: 'Enter your email and a password.' };
    }
    const { url: base, key } = supabaseConfig();
    try {
      const res = await fetch(`${base}/auth/v1/signup`, {
        method: 'POST',
        headers: { 'apikey': key, 'Content-Type': 'application/json' },
        body: JSON.stringify({ email: email.trim(), password }),
      });
      const body = await res.text();
      if (!res.ok) return { ok: false, message: authErrorText(res.status, body) };
      const data = JSON.parse(body);
      if (data?.access_token && data?.refresh_token) {
        const email2 = await this.#persistSession({ access_token: data.access_token, refresh_token: data.refresh_token });
        return { ok: true, email: email2 };
      }
      return { ok: true, needsConfirm: true, email: null };
    } catch (err) {
      this.log(`[r1-auth] signup threw: ${err?.message || err}`);
      return { ok: false, message: 'Could not reach the authentication service. Check your connection and try again.' };
    }
  }

  // ── Sign out (menu action) ────────────────────────────────────────────────
  /**
   * Revoke the session server-side and clear the app-origin cookies through
   * the same ssr serializer. Safe to call when signed out (no-op).
   */
  async signOut() {
    try {
      const client = this.#client();
      await client.auth.signOut();
      this.log('[r1-auth] signed out (server revoke + cookies cleared)');
    } catch (err) {
      // Even a failed revoke must not strand cookies in the shell.
      const all = await this.ses.cookies.get({ url: this.appOrigin });
      for (const c of all) {
        if (c.name.startsWith('sb-')) await this.ses.cookies.remove(this.appOrigin, c.name).catch(() => {});
      }
      this.log(`[r1-auth] signOut fallback cookie clear (${err?.message || err})`);
    }
  }
}

module.exports = {
  DesktopAuth,
  OAUTH_REDIRECT_URI,
  PENDING_TTL_MS,
  supabaseConfig,
};
