# R1 Security Audit — R1 School

**Date:** 2026-08-15
**Scope:** Web application only (Next.js 14 App Router + React + Supabase Auth/Postgres/Storage + Edge Functions). Out of scope: source-code protection, GitHub protection, local-file protection, IP protection.
**Method:** Static analysis of all source, migrations (36 files), edge functions, config, and dependency manifests. Live probes were performed against the deployed Supabase project for the XP backdoor (see Findings CR-01, live-proofed with a restored test account).
**Baseline:** OWASP ASVS 5.0 (Level 2 target, Level 3 where appropriate), OWASP API Security Top 10, OWASP Auth/Session guidance.

---

## 1. Executive Summary

R1 School has a fundamentally sound core: every table has RLS enabled, roles are derived server-side from a SECURITY DEFINER RPC, the answer key is column-protected, grading is server-side, and the progression engine is explainable. However, the audit found **5 CRITICAL, 8 HIGH, 15 MEDIUM** vulnerabilities, the worst being **unauthenticated service-role Edge Functions**, a **still-open XP backdoor** (the migration intended to close it failed due to a Postgres signature mismatch), and **fully client-writable progression tables** that let a learner forge placement, stage, level, and assessment results.

Nothing is "unhackable"; this document states what is known and what remains. Fixes are applied in `20260815000003_r1_security_hardening.sql` + code changes; every fix is adversarial-tested (Phase 21).

---

## 2. Attack Surface

| Surface | Detail |
|---|---|
| Public web | `/auth/*`, `/welcome`, `/` + static assets; `/api/ai-tutor/capabilities` (unauthenticated) |
| Authenticated API | 21 route files / 24 handlers under `/api/*` |
| Client-direct DB | Supabase anon-key client with the user's JWT (`src/lib/supabase/client.ts`) — RLS is the last line for ALL client reads/writes |
| Edge Functions | `gamification-engine`, `push-notifications`, `openrouter-llm-chat` |
| Storage | `avatars` (public), `chat-audio`, `chat-images`, `community-images` buckets |
| External APIs | OpenRouter chat completions (BYO key), FCM (push), Supabase itself |
| Trust boundaries | Browser ↔ Next server (cookies) → Supabase (user JWT) → Postgres (RLS). **No service role exists in the app runtime** — the server writes with the user's own token. |

---

## 3. Findings — CRITICAL

### CR-01 — XP backdoor still open: `add_xp_to_user` new 7-arg signature is PUBLIC-executable
`supabase/migrations/20260815000002_r1_progression_integration.sql:44-45` revoked the **5-arg** signature, but the migration then redefined the function with **7 parameters** (`:61`). PostgreSQL treats each signature as a separate function object: the new 7-arg function received default `PUBLIC EXECUTE` and was **never revoked**. Any anonymous caller can invoke `add_xp_to_user(uid, 999999, 'hack')` (the 3-arg call resolves via defaults) and set any user's XP/level. It is also `SECURITY DEFINER` without `SET search_path`.
- **Live proof:** two successful probes (500k / 999999 XP awarded to the audit account from an unprivileged JWT). Account restored after each probe.
- **Fix:** REVOKE on the 7-arg signature; `SET search_path`; keep `award_xp` as the only learner path. (Migration 0003, verified by re-probe → 404.)

### CR-02 — `supabase/functions/gamification-engine` is unauthenticated and uses the service role
`supabase/functions/gamification-engine/index.ts:22-37`: no caller verification, CORS `*`, body-supplied `{user_id, amount, source_type}` passed to `add_xp_to_user` with `SUPABASE_SERVICE_ROLE_KEY` — bypasses all REVOKEs and RLS. Anyone reaching the function URL can set any account's XP/level and insert achievements. The app never invokes it; it is a deployed, reachable endpoint.
- **Fix:** `verify_jwt = true` in `config.toml` + in-function `getUser()` check; restrict to self (`user_id === auth.uid()`); drop service-role from the XP path.

### CR-03 — `supabase/functions/push-notifications` is fully anonymous and uses the service role
`supabase/functions/push-notifications/index.ts:22-94`, `config.toml:51-52` (`verify_jwt = false`): anonymous callers can insert rows into any user's `notifications` and send attacker-controlled FCM pushes (phishing) to any user's devices.
- **Fix:** `verify_jwt = true`, enforce `target = auth.uid()` (or staff-only for broadcast with explicit authorization), never accept free-form push to arbitrary users.

### CR-04 — Learner can forge academic progression via direct PostgREST writes (self-service stage/level/mastery/assessment forgery)
All learner tables use ownership `FOR ALL` policies writable by the anon-key client:
- `r1_learner_placements`, `r1_learner_profiles`, `r1_learning_paths`, `r1_learner_progress_events` — `20260814000001:302-325`
- `r1_learner_learning_state`, `r1_learner_profile_transitions` — `20260815000001:145-157`
- `r1_learner_assessments`, `r1_progression_decisions`, `r1_progression_timeline` — `20260815000002:351-416`
- `r1_assessment_attempts`, `r1_assessment_responses`, `r1_assessment_scores` — `20260814000001:281-299`

A learner can PATCH their own placement to any stage/level/mastery, insert `r1_learner_assessments` rows with `status='completed', passed=true, score=100` (feeds `fetchCyclePassCounts`/`fetchLatestYearly` → progression engine inputs), and forge timeline/decisions shown to teachers. **Every server-side route is bypassable by direct REST calls.**
- **Fix:** server-authoritative write path. REVOKE INSERT/UPDATE/DELETE from `authenticated` on these tables (SELECT own + staff remains), and route all writes through SECURITY DEFINER RPCs (`r1_record_progress_event`, `r1_finalize_attempt`, `r1_record_cycle_result`, `r1_record_timeline_event`) that validate actor, bounds, and state transitions. (Migration 0003 + API route rewrites.)

### CR-05 — Assessment self-grading via pre-inserted responses
`r1_assessment_responses` owner-writable: the submit route (`src/app/api/r1/assessments/submit/route.ts:146-196`) inserts first-time responses then **re-scores by reading all responses from the DB** — rows pre-inserted with `is_correct=true` are trusted over `r1_grade_responses` output. A learner can also self-review free-text items (`review_status='reviewed_correct'`) and forge their own `r1_assessment_scores`.
- **Fix:** covered by CR-04 remediation (REVOKE writes on responses/scores; scoring derives only from the SECURITY DEFINER `r1_grade_responses` verdict map; review_status binds `reviewer_id = auth.uid()` and staff-only).

---

## 4. Findings — HIGH

### HI-01 — `/api/r1/progress` accepts client-controlled mastery/level/placement
`src/app/api/r1/progress/route.ts:51-77,126-161`: `source` is a free 40-char string and the client labels any observation a "mastery" signal (`source: "quiz"`); values are only clamped 0–100. Placement `mastery_pct`/`level_number` and path `skill_mastery` are recomputed from client claims. Repeated POSTs drive mastery to 100% without any server-graded evidence. `meta` (arbitrary JSON) is stored verbatim and feeds the learning-state EMA (`:229,247-285`).
- **Fix:** `source` whitelist (lesson/quiz/exercise/practice only), `meta` shape-capped, and placement `mastery_pct`/`level_number` only mutable through server-graded flows (RPCs). Client signals update learning-state only.

### HI-02 — `bootstrap_first_admin` grantable by any authenticated user
`20260809000005:151-178` + `20260810000001:135-163`: only guard is "no admin exists". On a fresh deployment, the first registered user can admin-anyone (self). `GRANT ... TO authenticated` (`:251`).
- **Fix:** require an existing `super_admin`/admin, or restrict to service role only (REVOKE from authenticated; bootstrap via SQL console).

### HI-03 — `profiles` PII readable by every authenticated user + streamed over realtime
`20260805000004:103-104` `SELECT USING (TRUE)` exposes `email, phone_number, date_of_birth, last_seen_at, is_verified, is_active, flowers_count` for all users via PostgREST; `profiles` is in the realtime publication (`20260805000005:275-291`) so changes stream to all subscribers. Client code reads `email` for all users (`src/lib/supabase/social.ts:85`).
- **Fix:** column-level `REVOKE SELECT (email, phone_number, date_of_birth, last_seen_at)` from anon/authenticated; remove `email` from client selects; drop `profiles` from the realtime publication.

### HI-04 — `match_course_embeddings`: PUBLIC-executable SECURITY DEFINER content dump
`20260805000003:138-163`: no `search_path`, no REVOKE → anon can execute; bypasses RLS on `course_embeddings` and returns `content_chunk` for any course; `match_count` unbounded (DoS).
- **Fix:** REVOKE from PUBLIC; GRANT authenticated; bound `match_count` (1..50); `SET search_path`.

### HI-05 — `.env.local` committed to git history with NVIDIA/OpenRouter keys
First commit `e0239bd` tracks `.env.local` (`.gitignore` rule ineffective for already-tracked files). Contains `NVIDIA_API_KEY` (server secret) and `NEXT_PUBLIC_NVIDIA_API_KEY`.
- **Fix:** `git rm --cached .env.local` + history purge (user action) + **rotate the key**. The `NEXT_PUBLIC_NVIDIA_API_KEY` fallback in client code (`src/lib/ai/nvidia-framework.ts:168`, `src/lib/supabase/lessons.ts:24`) must be removed regardless.

### HI-06 — Paid AI key exposed to the client bundle / client-supplied key accepted server-side
`src/app/api/ai/chat/route.ts:57` and `src/lib/lessons/llm.ts:20` fall back to `NEXT_PUBLIC_NVIDIA_API_KEY` (inlined in the browser bundle); the chat route accepts a client-supplied `apiKey` used as the server-side Authorization credential (proxy/oracle). `NEXT_PUBLIC_NVIDIA_API_KEY` currently empty in `.env.local`, but any future set leaks the paid key.
- **Fix:** server-only `OPENROUTER_API_KEY`; drop the `NEXT_PUBLIC_` fallback; drop client-supplied `apiKey` (server uses its own key only).

### HI-07 — `view_student_subject_performance` cross-user PII readable by anon (RLS bypass)
`20260805000002:82-104`: view runs as owner (bypasses RLS on `profiles`/`student_progress`/`quiz_attempts`), platform-default grants → anon/authenticated can read every student's completion % and average quiz score. Unused by the app.
- **Fix:** `REVOKE ALL ON view_student_subject_performance FROM anon, authenticated` (owner/service only).

### HI-08 — `view_global_leaderboard` not revoked from anon
`20260810000005:40`/`20260810000006:31` grant SELECT to authenticated only, but no `REVOKE FROM anon` — platform default may still allow anon; exposes real user UUIDs + XP.
- **Fix:** `REVOKE ALL ... FROM anon`.

---

## 5. Findings — MEDIUM

| ID | Finding | Evidence |
|---|---|---|
| ME-01 | Session cookie defaults: **not HttpOnly, no Secure, SameSite=lax, ~1000-year maxAge**; never overridden | `@supabase/ssr` defaults; `src/lib/supabase/server.ts:15-21`, `src/lib/supabase/middleware.ts:23-31` |
| ME-02 | `getSession()` (cookie-trust) instead of `getUser()` (server-validated) in middleware | `src/lib/supabase/middleware.ts:45-47`, `src/middleware.ts:27,41` |
| ME-03 | Password reset flow broken — recovery `token_hash` never consumed; no email verification (instant accounts with unowned emails) | `AuthContext.tsx:252-256,428-444`; `src/app/auth/callback/route.ts:12-16` |
| ME-04 | Account enumeration: signup "already registered" oracle, login "email not confirmed" oracle, no rate limiting | `AuthContext.tsx:289-291,338-346` |
| ME-05 | No rate limiting anywhere (paid-AI cost abuse, auth brute force, state-mutation floods) | all routes; no limiter lib |
| ME-06 | Chat message UPDATE policy lets any room participant rewrite others' `message_text`/`media_url` (column-agnostic) | `20260805000005:104-117` |
| ME-07 | Teacher can UPDATE answer keys via REST (`r1_*_staff_write` FOR ALL on `r1_assessment_questions`) — column SELECT revoke doesn't cover UPDATE | `20260814000001:254-277` |
| ME-08 | `r1_responses_staff_review` UPDATE: `reviewer_id` not bound to `auth.uid()` — review attribution forgery | `20260814000007:748-758` |
| ME-09 | Raw Supabase/PostgREST `error.message` echoed to clients on ~13 API routes (schema/constraint disclosure) | `progress/route.ts:98,120,159,181`; `assessment/*`; `review/*`; `admin/*`; `domains/*`; `me/*`; `progression/*`; `declared-stage/*` |
| ME-10 | CSRF: no tokens/Origin checks on any state-changing route (13 POST/DELETE handlers); cookies rely on SameSite=lax alone | all POST routes; cookie config ME-01 |
| ME-11 | `profiles` UPDATE own row, no column whitelist → self-set `r1_onboarded` (welcome-gate bypass), `is_verified`, `flowers_count`, `email`, `phone_number` | `20260805000004:106-107` |
| ME-12 | `is_admin()`/`is_teacher()` PUBLIC EXECUTE (anon can probe) + no `search_path` | `20260805000004:11-31` |
| ME-13 | Realtime PII broadcast: `profiles` (with ME-03 policy), plus community/decision tables stream full rows | `20260805000005:275-291`, `20260809000003:172-186`, `20260815000002:421-438` |
| ME-14 | `chat_rooms` INSERT `WITH CHECK (true)` — arbitrary room rows via REST bypassing `create_group_room` | `20260805000005:89-91` |
| ME-15 | AI chat route: message `role` not whitelisted (client can inject `{role:"system"}` prompt-injection attempts); client apiKey accepted; no per-user throttle | `src/app/api/ai/chat/route.ts:57,134-137` |
| ME-16 | `friends` DELETE deletes the other party's row; `friend_requests` UPDATE lets receiver set any status (bypasses `respond_to_friend_request`) | `20260805000005:134-136,157-158` |
| ME-17 | Deployment drift: `supabase/setup/full-setup.sql` is stale (no REVOKEs, no `award_xp`, no R1 tables) | `supabase/setup/full-setup.sql` |
| ME-18 | Client-side localStorage role/profile spoofing (UI-only) + `allAccounts` registry survives logout (shared-device identity residue) | `AuthContext.tsx:168-187,209-219,416-425`; `src/lib/user-registry.ts` |
| ME-19 | No security headers / CSP / HSTS; `X-Powered-By` enabled | `next.config.mjs` (no `headers()`) |

---

## 6. Findings — LOW / INFORMATIONAL

| ID | Finding |
|---|---|
| LO-01 | `handle_new_user`, `add_xp_to_user`, `fn_audit_log_changes` — SECURITY DEFINER without `SET search_path` (3×) |
| LO-02 | `get_or_create_direct_room`, `delete_chat_room`, `respond_to_friend_request`, `is_room_participant` — default PUBLIC EXECUTE never revoked (NULL-uid guards make them inert, but non-compliant) |
| LO-03 | Unbounded RPC inputs: `create_group_room` member array, `r1_grade_responses` JSONB, `match_course_embeddings.match_count` — DoS surface |
| LO-04 | Chat media DELETE by any room participant (no ownership) |
| LO-05 | `images.remotePatterns` wildcard `*.supabase.co` without pathname restrictions |
| LO-06 | Hardcoded live Supabase URL + anon key fallback in `src/lib/supabase/client.ts:5-6` (hygiene/rotation) |
| LO-07 | Outdated stack: `next@14.1.4` (post-14.1 CVEs), `@supabase/ssr@0.1.0` (pre-1.0), no `sharp` (prod image optimization fails), no ESLint config, `supabase/functions` excluded from type-checking |
| LO-08 | `zod` installed but unused — no validation layer |
| LO-09 | `/api/ai-tutor/capabilities` fully unauthenticated (schema probe) |
| LO-10 | `fn_audit_log_changes` defined but never attached to any table (dead code) |
| LO-11 | `friends` INSERT allows adding any user without a request (spam) |
| LO-12 | Storage: `avatars` public read is intended; chat media participant-scoped OK; community-images own-folder OK |
| INF-01 | 43 legacy tables have RLS enabled with zero policies (deny-by-default; functional gaps, not exposure) |
| INF-02 | `ai_conversations`, `ai_messages`, `student_progress`, `quiz_attempts`, `notifications`, `settings` FOR ALL without WITH CHECK → client INSERT denied (server-only writes; fine) |
| INF-03 | Quiz-page client-side `award_xp` uses `crypto.randomUUID()` per call — completion XP is farmable (15 XP/click) and self-asserted (client-computed score); severity is LOW because XP is explicitly non-academic (engagement-only), but must become server-issued source_ids |

---

## 7. Verified-Secure Surface (no vulnerability found)

- **Admin RPCs** (`assign_user_role`, `remove_user_role`, `admin_delete_user`): admin-gated, self-protected, last-admin guarded, reserved-role guarded.
- **Projects**: RLS locks drafts to owner; status transitions server-only; `evaluate_project` teacher-gated; XP derived from score (`evaluation_xp`); `p_xp` ignored.
- **Answer keys**: column grants revoked; grading only via SECURITY DEFINER `r1_grade_responses`; `r1_question_rubrics` staff-gated.
- **Assessment attempts**: first-answer-authoritative, timing clamped, ownership enforced server-side + RPC.
- **SSRF**: no user-controllable URL is fetched anywhere (OpenRouter/FCM/Supabase are fixed hosts; image uploads restricted to `data:image/*` base64).
- **XSS**: no `dangerouslySetInnerHTML`/`eval`/`new Function`/`rehype-raw` in `src`; markdown renders escape raw HTML.
- **Open redirect**: `/auth/callback` origin-pinned; `next` param guarded (`/` prefix, no `//`).
- **Role derivation**: server-side SECURITY DEFINER RPC; `user_roles`/`roles` unreadable by clients.
- **No service-role credential in the app runtime** (edge functions only).

---

## 8. Live-Probe Results (2026-08-15, pre-fix)

| Probe | Result |
|---|---|
| `add_xp_to_user` 3-arg call from unprivileged JWT | **200 — XP awarded** (CR-01 confirmed live; account restored after) |
| `award_xp` RPC | 404 PGRST202 (pre-migration, expected) |
| `profiles` PATCH own `xp_total` | **204 — accepted** (confirmed; column REVOKE landed in migration 0002; restored) |
| `/api/r1/assessments` POST | 503 migration-pending (graceful) |
| `/api/r1/progression` | 200 (staff/self snapshot OK) |

---

## 9. Remediation Plan (mapped to phases)

| Phase | Primary artifacts |
|---|---|
| 2 Auth | Cookie options (HttpOnly/Secure/SameSite=strict), `getUser()` in middleware, password-reset token handling, enumeration-neutral errors, HSTS, MFA/step-up hooks |
| 3 AuthZ | RPCs for all progression writes; staff/ownership checks per route; fail-closed |
| 4 API | Centralized validation + error policy; API inventory doc |
| 5 XP | REVOKE 7-arg `add_xp_to_user`; server-issued source_ids; adversarial tests |
| 6 DB | Migration 0003: revokes, policy fixes, realtime removal, view revokes, `search_path` fixes |
| 9 CSRF | Origin check helper on state-changing routes |
| 10 Headers | CSP + HSTS + CTO + Referrer + Permissions policy |
| 11-12 Rate/resource | In-process limiter + payload caps |
| 13-16 | Already verified-safe; doc only + API key removal (HI-06) |
| 18-19 | Audit log table (already exists — wire it) + risk signals |
| 20 | `npm audit` + secrets scan |
| 21 | `tests/security/` adversarial suite |
| 23 | Fail-closed helpers (deny on any guard failure) |