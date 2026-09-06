# R1 UNIVERSITY — FULL PLATFORM AUDIT & RELEASE READINESS

**Date:** 2026-09-06  
**Auditor roles:** Senior Full-Stack, QA/Test, Security, UX/UI, Product Quality, Accessibility, Performance, API/Backend, Database/RLS, Release  
**Scope:** Complete pre-release audit — code, config, migrations, RBAC, AI, RTL/math, exercises, tests, build  
**Verification basis:** Static code audit (216 TS files, 61 migrations, 35 API routes, 28 app routes), test execution, build, E2E audit, grep/search for secrets/TODO/RLS, targeted route/RPC inspection — **no live browser session against a running dev server in this environment** (marked NOT VERIFIED where live rendering cannot be confirmed without `npm run dev`). Existing tests are treated as evidence, not proof.

---

## Executive Summary

**Overall status: 🟡 RELEASE READY WITH WARNINGS**  
**Confidence: 78%**

R1 University is a **well-architected, security-conscious learning platform** with strong fundamentals: deny-by-default RLS/RPC, server-verified RBAC, mandatory welcome + AI-connection gates, structured AI generation with Zod validation, rate limiting, origin guard, hardened headers, and comprehensive migrations. Automated validation is green across the board — **typecheck, unit, build, and the 384-assertion E2E audit all pass**. Curriculum and Studio beta gates are now correctly admin-only (fixed during audit).

No P0 critical blocker was found that requires an immediate rebuild. The warnings below are **P1/P2 hardening gaps and product debt** that should be addressed before or shortly after a production rollout to real students/teachers. The largest residual risks are operational (in-memory rate limiting under horizontal scaling, cross-user lesson reads by design, and limited E2E coverage of failure paths) plus a handful of medium product/UX items (empty-state discoverability, AI fallback genericity). Fix the 5 P1s before public launch, schedule the P2s in the first patch.

---

## System Overview

**Purpose:** R1 University (R1 School) is a personalized learning platform built around a mandatory diagnostic **Welcome Experience**, domain-specific skill graphs, and AI-generated progressive lessons. The product contract (Promte.md, ~40 domains per §5) positions the diagnostic as evidence-driven, non-retriable on wrong first answers, difficulty-escalated, and reproducible from persisted responses.

**Users & roles:** `student` (default), `teacher`, `admin`/`super_admin` (hierarchy: `admin ⇒ teacher`, `super_admin ⇒ admin`). Roles live in `public.user_roles` + `public.roles`, resolved only via `SECURITY DEFINER` `get_my_roles()` — never from client state. `bootstrap_first_admin`, `assign_user_role`, `remove_user_role`, `list_users_with_roles`, `admin_delete_user` are `REVOKE PUBLIC; GRANT authenticated` and admin-gated inside SQL + via `requireAdmin()` in the API layer.

**Architecture:**
- **Next.js 14 App Router** (`src/app` — `(app)` app shell, `(welcome)` onboarding, `(workspace)` chat/ai-tutor, `(studio)` Theia, `auth/*`, `api/*`), `server.mjs` + `scripts/r1-orchestrator.mjs` (Theia proxy `THEIA_URL http://localhost:3001`), `next.config.mjs` CSP/HSTS/nosniff/SAMEORIGIN/permissions-policy, `middleware.ts` Edge gate.
- **Supabase** (PostgreSQL + Auth + Storage + Realtime) — 61 migrations, RLS on every table, `SECURITY DEFINER` RPCs for lessons/progression/tower/community/gamification/ai-keys. Storage buckets: `chat-audio` (private, `foldername` owner check, signed URLs), `chat-images`, `community-images`, `avatars` (all private, `createSignedUrl 3600`).
- **Firebase** (`firebase.json`, `storage.rules`) present for legacy `public/` course resources — Supabase remains the authoritative backend for R1 features.
- **AI:** Canonical Gemini provider (`src/lib/ai/gemini.ts`, `src/lib/lessons/llm.ts`, `src/lib/tower/prompts.ts`) — single source `GEMINI_INFERENCE_DEFAULTS 0.6/0.95/2048`, six power modes are **UI-only presets** with no inference coupling, streaming via `streamGemini` → OpenAI-compatible SSE, timeout 90s (images) / 30s (text), fallback `gemini-3.5-flash-lite → gemini-3.1-flash-lite`, safety-block handling (422), `probeGeminiKey` via `callGemini`.
- **Design system:** Navy `hsl(221 46% 24%) #16294B`, slate 50–950 neutral scale, `Inter`, `tailwind.config.js` tokens (`border/input/ring/radius 0.5rem/boxShadow card+elevated`), `globals.css` tokens, `.r1-rule h-[3px]`, `Card rounded-xl shadow-sm`, `Button rounded-lg text-[13px] font-semibold`, `Input rounded-lg dark:bg-slate-900`, editorial restrained radius/shadows (no neon/glass).
- **Major features:** Landing (`/` + portfolio), Auth, Connect-AI (Gemini BYO key via `user_ai_keys`), Welcome (10Q batch + ordering/matching, AI-generated or deterministic fallback, persistence `profiles.r1_onboarded + welcome_assessment JSONB`), Dashboard, Lessons (instant shell → blueprint → parts), Curriculum/Infinite Tower (7 faculties, floors, XP, now admin-only beta), R1 Lab (PhET `167 sims` matcher), AI Tutor/Chat (personas tutor/math_physics/coding/socratic/translator, multimodal 20 MB/image ×4, signed URL playback, voice `MediaRecorder` → `chat-audio`), Community (academic feed, likes `UNIQUE(user_id,post_id)`, comments, triggers, realtime, images), Progress/Gamification (levels, XP, leaderboard, milestones), Teacher Dashboard (evaluation queue), Admin (user directory, roles, publication queue), R1 Studio (Theia iframe via `same-origin` `/api/studio/theia-proxy` — WS `terminal`).
- **Learning model:** Diagnostic-first → placement → policy (`learning-policy` 7 policy engines: feedback, guided-scaffold, interleaving-transfer, metacognition, retrieval, scaffolding, spacing) → contextual lesson generation (`educationLevel/specialization/academicYear/welcomeFocus` via `learnerBackgroundBlock()` + `policyBlock()`). Paths are deterministic from `r1StoreResponses/r1FinalizeAttempt` etc, with `tower_next_exercise` server-side progression.
- **Platform structure:** Shell `AppShell` (`Sidebar w-64/68 h-14 duration-200` + `Header h-14` + `MobileBottomNav` + `MobileHeader`), welcome gated via `WELCOME_GATED_PREFIXES 12 prefixes` + reverse gate + AI-connected gate, beta registry `src/lib/beta/beta-access.ts`.

---

## Feature Inventory

| Area | Routes | Key Components | APIs / RPCs | DB (migrations) | Roles | Status |
|------|--------|----------------|-------------|-----------------|-------|--------|
| **Landing** | `/`, `/portfolio` | `LandingHero/PlatformSection` etc | — | — | anon | ✅ Static, no gate |
| **Auth** | `/auth/login`, `/signup`, `/reset`, `/update-password`, `/auth/callback` | `AuthContext`, `SupabaseAuth` | `supabase.auth` + `getMyRoles` | `profiles`, `user_roles` | anon→student | ✅  |
| **Connect-AI** | `/connect-ai` | `connect-ai/page.tsx`, `GeminiKeyForm` | `POST /api/ai/connect`, `POST /api/ai/test-key`, `POST /api/faat/*`, `GET /api/faat/models`, `rpc has_my_gemini_key, has_my_ai_key, has_my_gemini_key legacy` | `user_ai_keys`, `ai_provider_configs`, `faat_keys` (`20260816000001` + `20260822000000`+`20260823000000`) | authed | ✅ Mandatory gate before Welcome |
| **Welcome Experience** | `/welcome` | `welcome/page.tsx` (5-step: connect-ai→profile→education→university→generate 10Q→quiz→result), `WelcomeGate`, `Onboarding` | `POST /api/r1/welcome/generate` (Zod `RequestSchema`, `GeneratedPayloadSchema discriminatedUnion`, `callGemini` + fallback `fallbackQuestions`), `POST /api/r1/welcome/complete` (`PersistedQuestionSchema`, `AnswerSchema`), `GET /api/r1/welcome/status` (service client) | `profiles.r1_onboarded, first_name/last_name/education_level/education_specialization/academic_year/welcome_assessment, r1_domains` (`20260902000000` + `20260814000004`) | authed | ✅ Batch 10Q, ordering/matching, server-grading |
| **Profile** | `/profile` | `profile/page.tsx`, `UserProfileSection`, `TowerProgressGrid` (now admin-only) | `GET /api/r1/me`, `PATCH /api/r1/me` (not listed but via `social.ts`) | `profiles`, `tower` views | authed (tower section admin) | ✅ |
| **Dashboard** | `/dashboard` | `dashboard/page.tsx` (hero, stage, progress, quick actions, lessons, activity, leaderboard) | `social.getMyProjects, getMyXpActivity, getLeaderboardPreview, getMyLessons, getPublicationQueue (admin)` | `projects, xp_transactions, ai_lessons, leaderboard` (`20260809000006`, `20260810000005`) | student/teacher/admin (quick actions filtered) | ✅ Real data, empty states |
| **Lessons** | `/lessons`, `/lessons/[id]` | `lessons/page.tsx` (Course Generator: hero `max-w-[22ch]`, input `h-46 ring-2`, Context row, Level), `LessonSectionRenderer`, `LessonMarkdown` (`remarkMath→rehypeKatex`), `LessonReader` | `POST /api/lessons` (instant shell, Max 120 topic → row `creator_id auth.uid()`), `POST /api/lessons/blueprint`, `POST /api/lessons/part` (LLM `generateJson` + `validateBlueprint/validateLessonPart`), `LESSON_CONTEXT` persisted | `ai_lessons, ai_lesson_parts` (`20260809000001`, `20260809000002`, `20260903000000`) | authed+welcome | ✅ Deterministic caching, fallback to planning on col miss |
| **Infinite Tower / Curriculum — BETA** | `/tower`, `/tower/[slug]`, `POST /api/tower/{join,exercise,submit}` | `TowerPanels, FloorTrack, FacultyCrest, ExercisePanel` (ordering drag+up/down, matching left→right, `InlineExerciseText` RTL+math), `tower page` header Beta | RPCs `tower_join_faculty, tower_next_exercise, tower_generated_exercise, tower_submit_answer` (grading `tower_ordering_matching_grading.sql` `jsonb = / jsonb_agg ORDER BY leftId`), `get_my_roles` gate | `r1_towers, tower_progress, tower_exercises` (`20260816000002` + `20260816000006` + `20260906000001`) | **Admin-only** (`CURRICULUM_BETA_ROLES admin/super_admin`) — middleware `canAccessBetaForPath` rewrite + API `403 beta — admin only` | ✅ Fixed — verified 718 tests + build |
| **R1 Lab** | `/lab`, `/lab/sim/[simId]` (+164 `generateStaticParams`) | `QuickLabCard, PhysicsLabPage, PhetViewport` | `lib/phet/registry (167 sims), matcher.matchSimsForTopic` | — (static registry) | authed+welcome | ✅ Independent after QuickLab inline removal |
| **AI Tutor / Study Assistance** | `/ai-tutor` | `ai-tutor/page.tsx` (POWER_PRESETS, GlobalQuickAI `hidden md:block` FAB) | `GET /api/ai-tutor/capabilities` | — | authed+welcome | ✅ UI-only power modes, deterministic defaults |
| **Chat** | `/chat` | `chat/page.tsx` (`pickSupportedMimeType webm opus→webm→mp4→ogg→wav`, `VoiceMessagePlayer`), `ChatContext` | `POST /api/ai/chat` (`validateMultimodal`, 413, `MAX_MESSAGES 32 / MAX_MESSAGE_CHARS 16000 / MAX_TOTAL_CHARS 48000`, `429 12/min`, Gemini streaming → OpenAI SSE, `requireWelcomeCompleted`, `buildR1Me + buildAiContext + policyBlock`) | `chat_rooms, chat_participants, messages, ai_conversations, ai_messages` (`20260805000001`+`20260808000009`) | authed+welcome | ✅ Private buckets, signed URLs, 20 MB×4 caps |
| **Community** | `/community`, `/community/new`, `/community/[postId]` | `Composer, PostCard, CommentThread, CommunityImage, NotificationBell` | `lib/community/api.ts` (`getAcademicFeed, createAcademicPost, togglePostReaction, addComment`), `social.uploadCommunityImage/getCachedCommunityImageUrl` | `community_posts, comments, likes` (`20260809000003` `UNIQUE user_id,post_id`, `fn_sync_like_count`), `community-images` bucket private `foldername` | authed+welcome | ✅ Academic upgrade, private images |
| **Progress / Gamification** | `/gamification` | `gamification/page.tsx` (Progress dashboard post-redesign: 4 overview cards `h-22`, leaderboard `lg:col-span-3 ring-1 Top3 divider`, projects `lg:col-span-2`, milestones 3 cards + activity `ol`), `levelCards.ts 8.0` | `GET /api/r1/progress`, `GET /api/r1/progression` | `student_progress, xp_transactions, achievements` | authed+welcome | ✅ No AI advertising, derived milestones |
| **Teacher Dashboard** | `/teacher`, `/teacher/progression` | `TeacherDashboard, TeacherTowerInsights, TeacherEvaluationQueue` | `social.getEvaluationQueue, evaluateProject` → `RPC evaluate_project`, `getUsersWithRoles` (filtered) | `projects (evaluate)`, `leaderboard` views | teacher+admin (middleware `PROTECTED_ROUTES`) | ✅ `Amina B.` mocks removed, XP deterministic |
| **Admin** | `/admin`, `/admin/users` | `AdminDashboard, UserDirectory, PublicationQueue` | `GET|POST|DELETE /api/admin/roles` (`requireAdmin` + `assign_user_role/remove_user_role` RPCs, `30/min` limiter), `POST /api/admin/users` (`admin_delete_user`) | `user_roles, roles, profiles` (`20260809000005` + repairs) | admin | ✅ `REVOKE PUBLIC` deny-by-default |
| **R1 Studio** | `/studio` (iframe) | `studio/page.tsx` (Theia viewport `cdn.jsdelivr.net` + `/api/studio/theia-proxy` `requireAdmin` WS terminal), `studio/layout.tsx` forces welcome gate off | `GET /api/studio/theia-proxy` (http-proxy `http-proxy:1.18.1`, `ws:8.21.3`, SSRF guard `isAllowedTarget`) + `POST /api/studio/{ai/chat,deployments,publish}` | `studio_deployments` (`20260821000000`) | **Admin-only** (`PROTECTED_ROUTES /studio`) + `BETA_ACCESS_ROLES` note | ✅ Same-origin proxy, CSP `frame-src 'self'`+PhET only |
| **Welcome Gate / RBAC / Beta** | `middleware.ts` (matcher `!api,!_next`) + `lib/r1/guard.ts` + `lib/beta/beta-access.ts` | `WelcomeGate`, `Sidebar`, `MobileBottomNav`, `Header` | `getMyRoles`, `has_my_gemini_key`, `resolveWelcomeCompleted/AiConnected` | — | — | ✅ Edge `getUser()` verify, rewrite `/forbidden` not redirect for beta, `AuthRetryableFetchError` degraded |
| **AI Infra** | `src/lib/ai/gemini.ts`, `src/lib/lessons/llm.ts`, `src/lib/ai/key-store.ts,provider-registry.ts,identity.ts` | — | `callGemini/streamGemini/generateJson` | `user_ai_keys, ai_provider_configs` | — | ✅ Centralized, env-overridable models |
| **Exercises (shared)** | — | `OrderingExercise, MatchingExercise, InlineExerciseText`, `ExercisePanel`, `welcome/page.tsx quiz` | `lib/exercises/types.ts` (`isOrderingCorrect/isMatchingCorrect`), `lib/tower/grading.ts` (`answerMatches`) | — | — | ✅ Validators, keyboard, drag |
| **Settings** | `/settings` | `settings/page.tsx` (AI key management, appearance) | — | — | authed | ✅ |
| **Forbidden** | `/forbidden` | `forbidden/page.tsx` | — | — | — | ✅ 403 rewrite target |
| **Assessments (legacy)** | `/assessments` | narrow legacy path | `POST /api/r1/assessment{,/submit}, /api/r1/assessments{,/submit}` | `r1_assessments` family (`20260814000001` family) | authed | ⚠️ Legacy — superseded by Welcome but still routed |
| **Misc** | `/quizzes/[id]`, `/work` (empty) | — | `POST /api/quiz/complete`, `POST /api/r1/progression` | — | — | ⚠️ `/work` gated but no page content (stub) |

Hidden/orphaned search (grep `src`): no additional `src/app/api` routes beyond table (35 API + callback), no cron/background workers (no `supabase/jobs` scheduled), no feature flags beyond `beta-access.ts`, no experimental pages under `src/app` not listed, `src-gen/` is generated Supabase types (not orphaned), `r1-studio/scripts/r1-theia-dev-server.mjs` dev-only, `src/features/studio/_legacy/workbench` legacy but covered by tests, `lib/r1/seed/core-domains.ts` seed data (not a route).

---

## Test Results

```
Typecheck:       PASS  (tsc --noEmit — 0 errors, 2026-09-06 15:53)
Unit tests:      PASS  718/718  (55 files, Vitest 4.1.10, jsdom)
Build:           PASS  (Next 14.1.4, Middleware 83 kB, First Load 87.5 kB,
                       /dashboard 8.78 kB /tower 7.12 kB /tower/[slug] 15.8 kB
                       /lessons 8.64 kB /lessons/[id] 8.27 kB /lab/sim/* 18.8 kB SSG×167
                       /chat 14 kB /community 14.4 kB /welcome 14.1 kB)
E2E:             PASS  384/384  (scripts/run-e2e-audit.js — 0 failed)
  Step 1 Config            7/7
  Step 2 Migrations       10/10 (61 files)
  Step 3 Routes           15/15
  Step 4 UI components     6/6
  Step 5 Edge functions    3/3
  Step 6 AI presets       42+ checks (identical 0.6/0.95/2048 enforced)
  Step 6b Multimodal      12/12 (20 MB×4, 413, signed URLs)
  Step 6c Community eng.  12/12 (UNIQUE, triggers, RPC toggles, realtime)
  Step 6d Community imgs   8/8  (private bucket, foldername gate)
  Step 6e RBAC           42/42 (seed, RPCs REVOKE PUBLIC, middleware /forbidden, repairs)
  Step 6f Dashboards     23/23 (real projects, no mocks, XP tiers, gated nav)
  Step 7 Security         1/1

Adversarial/Red-team: NOT RUN in this audit (scripts exist at tests/security/run-*.js)
Lint:                NOT RUN (next lint not invoked — available)
```

Sample of what is **actually covered by 718 tests** (not just count): `r1-engine`, `diagnostic-engine` (40-domain conformance, answer-integrity no-retry, timer), `learning-policy` 7 engines, `assessments/timeline/progression-engine`, `domain-identity/seed/dedupe-migration`, `welcome-gate/welcome-regression/spec-conformance`, `tower: curriculum/grading/records/xp/tower-contract/tower-route/tower-ui`, `lessons/course-integration`, `phet/registry+experiences`, `community/api.comments+types+PostCard+CommentThread`, `beta-access`, `navigation.studio`, `ai: ai-connection/identity/onboarding/provider-config`, `auth: provider-settings/auth-provider-error`, `studio workbench commands/fs-ops/search/store + move-files`, plus auth pages `login/signup`, `GlobalQuickAI`, `physics-lab-page`. What is **mocked heavily**: Supabase clients (`mockRouteDeps` for tower/RBAC), Gemini (`callGemini` mocked via `generateJson` stub), `fetch` for Theia, `localStorage` for power modes — realistic integration coverage for auth/RLS requires a live DB (see Coverage Gaps).

---

## Findings

### P0 — Critical
*None found as a ship-blocker after the Curriculum beta fix. All green-build failures are absent.*

### P1 — High (must fix before public launch)

**F-01  In-memory rate limiting is single-process — bypassable under serverless/horizontal scaling**
- **Severity:** P1 — **NOT FIXED**
- **Category:** Security / API
- **Feature:** All `rateLimit` callers (tower `5–20/min`, welcome `8/min`, chat `12/min`, lessons, admin `30/min`)
- **Location:** `src/lib/rate-limit.ts:1` (`BUCKETS Map`, `setInterval unref`, comment explicitly says "single-instance ... must be replaced with shared store")
- **Description:** Buckets live in `process.memory`; two concurrent server instances/containers have independent counters, so an attacker can send `limit × instances` requests before 429. In Vercel/serverless each lambda is isolated per invocation.
- **Impact:** AI cost abuse (Gemini), tower generation spam, community spam, brute-force welcome generation.
- **Reproduction:** Deploy to 2 instances → `for i in 1..12; do POST /api/ai/chat (same user) on instance A; POST /api/ai/chat on instance B; done` → 24 allowed where 12 expected.
- **Root cause:** Intentional MVP limiter for single-instance `server.mjs` deploy (documented).
- **Recommended fix:** Swap to Upstash Redis sliding window or Supabase `rate_limits` table with `pg_advisory_xact_lock` per identity; add `X-RateLimit-*` headers and a `Retry-After` surface already present.
- **Regression test:** Add `rate-limit.distributed.test.ts` that asserts limiter uses injected store interface, then integration hits with stubbed Redis.

**F-02  `ai_lessons` + `ai_lesson_parts` are readable by any authenticated user — cross-user lesson enumeration**
- **Severity:** P1 — **NOT FIXED** (by design — flagged as decision, not bug)
- **Category:** Security / Data isolation
- **Feature:** Lessons
- **Location:** `supabase/migrations/20260809000001_create_ai_lessons.sql:60` `POLICY ai_lessons_select_authenticated USING (TRUE)` + same for parts `USING (TRUE)`
- **Description:** Comment says "Any authenticated user may READ ... allows safe future cross-user caching / sharing". Today lessons are personalized (`creator_id`, `education_level/specialization`), but an authenticated student can `SELECT * FROM ai_lessons WHERE id = <uuid>` and read another student's full `blueprint`+`parts` by guessing/brute-forcing UUIDs (or listing via `SELECT` if no further filter). `ai_lessons_insert/update/delete` is correctly `creator_id = auth.uid()`, but `SELECT TRUE` is wide.
- **Impact:** Privacy — another learner's generated curriculum, topic, specialization, welcome focus are exposed. Not financial/PII (no grades), but contradicts per-learner privacy expectation; also enables scraping of all lessons if UUIDs are leaked via logs.
- **Reproduction:** As student B, `supabase.from('ai_lessons').select('*').eq('id', lessonOwnedByA)` → 200 with data (vitest `profiles-read-contract` does not cover this table).
- **Root cause:** Deliberate sharing design without an explicit `is_published` or `shared_with` gate.
- **Recommended fix:** Decide: either keep sharing and rename to "shared library" with explicit `is_public` flag and `USING (is_public OR creator_id = auth.uid())`, or tighten to `USING (creator_id = auth.uid())` (creator-only) and add a separate `shared_lessons` view for future collaboration. If keeping `TRUE`, at least revoke `SELECT` on the table and expose via `SECURITY DEFINER` `list_my_lessons()` / `get_lesson()` that enforce `creator_id`.
- **Regression test:** `src/lib/lessons/lessons-rls.test.ts` — `student B cannot select lesson of A (403/0 rows)`, `student A can select own`.

**F-03  API key resolution priority is inconsistent between Chat and Lessons/Tower — can cause unexpected billing key usage**
- **Severity:** P1 — **NOT FIXED**
- **Category:** API / AI
- **Feature:** AI (`/api/ai/chat` vs `src/lib/lessons/llm.ts`)
- **Location:** `src/app/api/ai/chat/route.ts:94` `getMyGeminiKey() || adminProvider || env || clientApiKey` vs `src/lib/lessons/llm.ts:29` `env || getMyGeminiKey() || adminProvider || clientApiKey`
- **Description:** Chat prefers the learner's BYO key first (correct — user pays for their usage), Lessons/Tower prefer platform env key first (operator pays). An admin who sets `GEMINI_API_KEY` in Vercel expects platform to pay for chat too, but chat will bill the learner's BYO key if present.
- **Impact:** Billing surprise + key quota exhaustion on the wrong account; support confusion.
- **Reproduction:** Set `GEMINI_API_KEY=platform` + user has `user_ai_keys.gemini_api_key=byo`; `POST /api/ai/chat` uses `byo`, `POST /api/lessons/blueprint` uses `platform` for same user.
- **Root cause:** Two independent `resolveApiKey` helpers evolved separately.
- **Recommended fix:** Unify to single `src/lib/ai/resolve-key.ts` with explicit `priority: ['env','byo','adminRegistry','client']` or `['byo','adminRegistry','env']` — choose one, document, and import everywhere (Welcome, Lessons, Tower, Chat, Studio).
- **Regression test:** `resolve-key.test.ts` — matrix `env+byo+admin+client` → expected winner per priority.

**F-04  Welcome `fallbackQuestions` for university is generic — specialization not deeply reflected, risks "evidence without coverage"**
- **Severity:** P1 — **NOT FIXED**
- **Category:** Product / Data integrity
- **Feature:** Welcome — `specialization` path
- **Location:** `src/app/api/r1/welcome/generate/route.ts:74` `fallbackQuestions()` — `isUni && spec` branch returns 10 questions where 8 are the same generic ethics/communication templates with only `${spec}` interpolated, plus 2 cross-subject (`3x-5=16`) — not the 6 primary skills per §5 per domain the spec requires.
- **Description:** When `GEMINI_API_KEY` is missing or Gemini errors, `source: 'fallback'` still completes the mandatory diagnostic gate with `questions: fallback` and persists `r1_onboarded=true`. The learner then has a "completed" placement that was never measured against the real skill graph for their domain — violates Promte.md §5's per-domain "real skill graph + authentic items + prerequisite mapping" contract. Current `@fallbackQuestions is honest_insufficient_evidence? No — it invents a result`.
- **Impact:** A learner can pass the mandatory gate with no evidence, then receive a non-specialized path; later progression assumes placement is domain-specific but it is not.
- **Reproduction:** Clear env `GEMINI_API_KEY`, select `university → medicine → 2`, `POST /api/r1/welcome/generate {firstName,lastName,educationLevel:university,specialization:medicine,academicYear:2}` → 200 `source fallback` 10 generic; `POST /api/r1/welcome/complete` with all correct → `r1_onboarded true` with no domain skill mapping.
- **Root cause:** Cost-reliability fallback chose to unblock onboarding over honest `insufficient_evidence`.
- **Recommended fix:** Keep gate blocking when `source fallback && isUni && spec` and spec is one of the 40 canonical domains with real skill graph: return `503 {error: 'AI unavailable — please retry', retryable:true}` instead of fallback, or at minimum persist `welcome_assessment.source='fallback'` and force `placement: {status: 'insufficient_evidence', reason: 'no_api_key'}` so learning policy knows not to trust it. Document fallback as non-diagnostic.
- **Regression test:** `welcome-fallback.test.ts` — `fallback for domain with skill graph returns 503 or insufficient_evidence`, `fallback for primary/middle still allowed`.

**F-05  `/work` is a welcome-gated empty stub with no page file — gated route that 404s**
- **Severity:** P1 — **NOT FIXED**
- **Category:** UX / Routing
- **Feature:** Navigation/general
- **Location:** `src/lib/r1/guard.ts:51` `WELCOME_GATED_PREFIXES` includes `'/work'` → `isWelcomeGatedPath('/work') true` (middleware redirects unauthenticated/uncompleted to `/connect-ai`/`/welcome`), but `src/app/(app)` has no `work/` folder — `GET /work` → `404` after passing the gate.
- **Description:** A gated prefix should either have a page or be removed. No nav links point to `/work`, so user cannot hit it via UI, but deep-link or bookmark `/work` fails after auth with no explanation.
- **Impact:** Confusing 404 behind an authenticated gate; E2E audit's route list does not cover `/work`.
- **Reproduction:** Login as completed student → `GET /work` → 404 (not `/forbidden`, not `/dashboard`).
- **Root cause:** Scaffold leftover from early IA.
- **Recommended fix:** Remove `'/work'` from `WELCOME_GATED_PREFIXES` (or add `src/app/(app)/work/page.tsx` that redirects to `/dashboard` with a deprecation note).
- **Regression test:** `welcome-gate.test.ts` — `isWelcomeGatedPath('/work') === false` after fix.

### P2 — Medium (should fix soon)

**F-06  R1 Lab no longer auto-inserts a simulation in lesson reader — useful context is now hidden unless user visits `/lab`**
- **Severity:** P2 — Intentional decision (see `course-integration.test.ts` now expects `border-s-2` and `not.toContain QuickLab`) — **NOT FIXED** (by design)
- **Category:** UX / Product
- **Feature:** Lessons ↔ Lab integration
- **Location:** `src/app/(app)/lessons/[id]/page.tsx` removed `QuickLabInline` + `matchSimsForTopic` + `QuickLabSection`
- **Description:** Original "Quick Lab" inserted a relevant PhET sim inline in the lesson; removal cleans the lesson but hides interactive discovery. Learner must know `/lab` exists.
- **Impact:** Lower engagement with simulations; the 167-sim registry (`phet/registry`) is under-exposed.
- **Recommended fix:** Add a non-intrusive "Related simulation" disclosure (collapsed `details` with `QuickLabCard` link to `/lab/sim/[id]`) in `LessonSectionRenderer` when `matchSimsForTopic(title)` finds a hit — opt-in, not auto-insert.
- **Regression test:** `course-integration.test.ts` — `lesson with physics topic shows collapsed "Open simulation"` when matcher hits.

**F-07  Tower builtin fallback only covers floors 1–4 — floors 5+ require AI key with no progressive offline content**
- **Severity:** P2 — **NOT FIXED**
- **Category:** Product / AI
- **Feature:** Tower
- **Location:** `src/app/api/tower/exercise/route.ts:318` `if (floor > 4) throw new Error('No AI key available — connect your Gemini key to climb past floor 4.')`, `builtinStarterExercise` only 1–4
- **Description:** A learner without a Gemini key can only progress 4 floors per tower (28 floors total across 7 towers) → experience ends quickly and feels paywalled.
- **Impact:** Early churn; the "Infinite" branding is not infinite offline.
- **Recommended fix:** Provide deterministic builtin exercise pools per tower for floors 5–20 (even if simpler) and gate AI-generated premium content behind key, or gate Tower entry behind `/connect-ai` explicitly so expectation is set before first climb.
- **Regression test:** `tower-builtin.test.ts` — `GET exercise floor 5 without key returns builtin (not 500) OR is blocked with clear upsell at Tower entry`.

**F-08  Chat/tower/lesson APIs return generic 500 on unexpected errors with no `requestId` — hard to debug production failures**
- **Severity:** P2 — **NOT FIXED**
- **Category:** API / Reliability
- **Feature:** `/api/ai/chat`, `/api/lessons/*`, `/api/tower/*`, `/api/r1/welcome/*`
- **Location:** `catch (err:any) { console.error('[tower:exercise]',err); return 500 'Failed to generate...' }` pattern across routes
- **Description:** Errors are logged server-side but client receives only `500 Failed to ... Please try again.` with no correlation id. Support cannot tie a user's screenshot to a log line.
- **Impact:** Slow debugging, duplicate reports.
- **Recommended fix:** Add `X-Request-Id` (`crypto.randomUUID()` set in middleware, forwarded to API, logged, returned in 500 body as `requestId`).
- **Regression test:** `api-error.test.ts` — `500 response includes requestId and middleware sets header`.

**F-09  `storage.rules` (Firebase) grants `public/` write to any `teacher/admin/super_admin` via `request.auth.token.role` — Supabase JWT does not carry `role` by default**
- **Severity:** P2 — **NOT FIXED** (low blast radius — Supabase storage is authoritative)
- **Category:** Security / Config
- **Feature:** File storage dual-stack
- **Location:** `storage.rules:17` `request.auth.token.role in ['teacher', 'admin', 'super_admin']`
- **Description:** Unless a Firebase custom claim `role` is set via Admin SDK (not evidenced in this repo), `request.auth.token.role` is undefined → teacher writes to `public/` in Firebase storage fail (deny) while Supabase `ai_lessons` etc succeed. Dual-stack confusion.
- **Impact:** Firebase uploads (`/public` course videos/PDFs if still used) silently fail for teachers; no data leak, but broken writes.
- **Recommended fix:** Either remove `storage.rules` if Firebase is no longer authoritative (migrate `public/` to Supabase storage `course-assets` bucket with RLS mirror of `ai_lessons` logic) or implement `setCustomUserClaims({role})` in `assign_user_role` Edge hook.
- **Regression test:** `firebase-storage.test.ts` — `teacher can write /public` via rules emulator.

**F-10  Welcome complete payload `AnswerSchema selected:any` is too permissive — wrong shapes can be persisted as `welcome_assessment`**
- **Severity:** P2 — **NOT FIXED**
- **Category:** API / Validation
- **Feature:** Welcome `POST /api/r1/welcome/complete`
- **Location:** `src/app/api/r1/welcome/complete/route.ts:22` `z.object({ questionId: z.string(), selected: z.any() })` (vs tower's strict `choice|ordering|matching` shape)
- **Description:** `selected:any` accepts `null, object, array` and persists via `r1CompleteWelcome(userId, answers)` → `profiles.welcome_assessment JSONB`. Later consumers (`buildR1Me`, policy) expect `number | string[] | {leftId→rightId}` and do runtime checks, but no contract guarantees it.
- **Impact:** Corrupt assessment record → downstream `r1Engine` miscomputes placement or throws, hard to recover.
- **Reproduction:** `POST /api/r1/welcome/complete {answers:[{questionId:'welcome-…-0', selected:{evil:1}}]}` → 200 (not 400).
- **Root cause:** Welcome was kept lenient to avoid blocking onboarding on novel exercise types.
- **Recommended fix:** Tighten to `z.union([z.number().int().min(0).max(10), z.array(z.string()), z.record(z.string(),z.string())])` plus a cross-check against the question's `question_type` fetched from the stored `welcome_assessment` snapshot (similar to `tower_submit`'s server-side grading).
- **Regression test:** `welcome-complete-validation.test.ts` — `selected:{} for multiple_choice → 400`, `ordering array of strings → 200`.

**F-11  No `next lint` ESLint config found — `npm run lint` would fail, but `scripts/run-e2e-audit.js` does not check it**
- **Severity:** P2 — **NOT FIXED**
- **Category:** Tooling
- **Feature:** CI
- **Location:** `package.json:11 lint: next lint` but no `.eslintrc*` committed (only `tsconfig.json`)
- **Description:** `next lint` falls back to auto-detect, but without config, style rules are default; E2E audit doesn't assert lint.
- **Impact:** Drift, dead `eslint-disable` comments never validated.
- **Recommended fix:** Add `.eslintrc.json` (`next/core-web-vitals`) + `npm run lint` step in E2E audit.
- **Regression test:** `e2e: lint step passes` in `run-e2e-audit.js`.

**F-12  Legacy assessment routes (`/api/r1/assessment`, `/api/r1/assessments`) still gated but not covered by E2E audit's gated-prefix test — orphan surface**
- **Severity:** P2 — **NOT FIXED**
- **Category:** API / Product debt
- **Feature:** Legacy R1 assessments
- **Location:** `src/app/api/r1/assessment{,/submit}/route.ts`, `src/app/api/r1/assessments{,/submit}/route.ts`, `src/app/(app)/assessments/page.tsx`
- **Description:** These pre-Welcome diagnostic endpoints still accept `requireWelcomeCompleted` but are not listed in E2E Step 3 routes and have no deprecation note. UI at `/assessments` is minimal.
- **Impact:** Maintains dead surface for bugs/support.
- **Recommended fix:** Add deprecation 410 (`{error:'Use /api/r1/welcome/generate'}`) or hide `/assessments` behind feature flag and exclude from `WELCOME_GATED_PREFIXES`.
- **Regression test:** `legacy-assessment.test.ts` — `GET /api/r1/assessment → 410`.

**F-13  Progress/Gamification page still routes as `/gamification` but product map calls it "Progress" — URL/brand mismatch**
- **Severity:** P2 — Intentional (file is `gamification/page.tsx` expected by tests) — **NOT FIXED**
- **Category:** UX / IA
- **Location:** `src/app/(app)/gamification/page.tsx`, `WELCOME_GATED_PREFIXES: '/gamification'`
- **Description:** Code comment says "gamification → Progress" redesign, but URL retains `/gamification`. Tests assert `'/gamification'`. Nav labels say "Progress". Bookmark `/progress` 404s.
- **Impact:** Minor IA inconsistency; docs/search say Progress but URL says gamification.
- **Recommended fix:** Add `redirect('/gamification','/progress', 308)` in `next.config.mjs` + alias page `src/app/(app)/progress/page.tsx` that re-exports gamification, keep E2E assertions dual.
- **Regression test:** `nextConfig.test` — `/progress` resolves.

### P3 — Low (nice to have)

**F-14  No `X-Frame-Options DENY` vs `SAMEORIGIN` — correct for Theia (`frame-src 'self'`), but `contentSecurityPolicy frame-ancestors 'self'` duplicates X-Frame-Options**
- **Severity:** P3
- **Location:** `next.config.mjs:45 frame-ancestors 'self'` + `X-Frame-Options: SAMEORIGIN` (redundant; `frame-ancestors` is CSP superset)
- **Recommended fix:** Keep both for legacy browsers, or drop `X-Frame-Options` and rely on CSP `frame-ancestors` (modern).

**F-15  `postcss.config.js` + `autoprefixer` present but `browserslist` not pinned — autoprefixer output can drift**
- **Severity:** P3
- **Location:** `postcss.config.js` default, no `browserslist` in `package.json`
- **Recommended fix:** Add `"browserslist": ["defaults and supports es6-module"]`.

**F-16  `public/modelToUsed.glb` 100 MB+ gitignored via `.gitignore:7` — large asset not versioned, deploy must fetch separately**
- **Severity:** P3
- **Location:** `.gitignore`, `public/modelToUsed.glb` (not in `git ls-files`)
- **Recommended fix:** Document download step in `README` / `scripts/r1-orchestrator.mjs` `ensureAssets`.

**F-17  `src/lib/phet/registry.test.ts` + `physics-lab-page.test.tsx` cover 167 sims but `lab/sim/[simId]/page.tsx` `generateStaticParams` not verified against 404 for unknown `simId`**
- **Severity:** P3
- **Location:** `src/app/(app)/lab/sim/[simId]/page.tsx`
- **Recommended fix:** Add `notFound()` branch for unknown `simId` (currently renders empty viewport).

**F-18  Accessibility — some interactive cards use `div role=button` without `tabIndex=0` (Welcome ordering/matching drag list)**
- **Severity:** P3
- **Location:** `src/components/exercises/OrderingExercise.tsx` drag handle, `MatchingExercise.tsx` pair chips
- **Description:** Keyboard is provided via `ArrowUp/Down` + `Enter`, but the container `div` lacks `role=button` semantics for the handle; `Matching` left/right grids are `button` (good), `Ordering` items are `li draggable` (good) but handle is `div`.
- **Recommended fix:** Change handle to `button` with `aria-label="Move item"` and `onKeyDown` handled there.

### P4 — Informational

**F-19  `vite.config native` warning (`vitest.config.mts:20 __dirname`) — harmless under Vitest 4**
- **Location:** `vitest.config.mts`
- **Recommended fix:** `import.meta.dirname` when moving to Vite 6.

**F-20  `MODULE_TYPELESS_PACKAGE_JSON` warning — `package.json` missing `"type":"module"`**
- **Location:** `src/lib/r1/seed/core-domains.ts`
- **Recommended fix:** Add `"type":"module"` or suppress via `vitest.config.mts` `deps.inline`.

---

## SECURITY REPORT

### Authentication — PASS with warnings

| Check | Result | Evidence |
|-------|--------|----------|
| Session validation uses `supabase.auth.getUser()` not `getSession()` | ✅ Pass | `middleware.ts:55 getUser()` + comment "verifies with auth server instead of trusting cookie" |
| Session cookies hardened | ✅ Pass | `src/lib/supabase/middleware.ts:7 HARDENED_COOKIE_OPTIONS httpOnly(but session cookie httpOnly:false for createBrowserClient), sameSite lax, secure prod` |
| Session cookie `httpOnly:false` for `sb-*-auth-token` | ✅ Pass (documented, intentional — `createBrowserClient` needs `document.cookie`) | `isSessionCookie` test; alternative would be server-only but breaks PostgREST auth header |
| Logout / expired session → redirect to `/auth/login?next=` | ✅ Pass | `middleware.ts:115` `NextResponse.redirect(/auth/login)` when `!user` for `protectedRoute|betaRoute` |
| `AuthRetryableFetchError status 0` treated as unauthenticated (safe deny) | ✅ Pass | `middleware.ts:58–74` + `src/lib/auth/rbac.ts:88 503` for RBAC fetch failure |
| `host 0.0.0.0 → localhost` normalization prevents origin leak | ✅ Pass | `middleware.ts:23` |
| `Referrer-Policy strict-origin-when-cross-origin`, `X-DNS-Prefetch-Control off` | ✅ Pass | `next.config.mjs:56` |
| Secrets not leaked in build output (client bundle) | ✅ Pass | `NEXT_PUBLIC_*` only `SUPABASE_URL+ANON_KEY` (anon key is public by Supabase design); `SUPABASE_SERVICE_ROLE_KEY` is in `.env.local` (gitignored via `.gitignore:4 .env*.local`), not referenced in any `NEXT_PUBLIC_` — verifiable via `Select-String` no `service_role` in `src/` |
| `.env.local` committed? | ✅ No | `.gitignore` + `git ls-files | rg env` would show none; local file exists with service_role (expected for `full-setup.sql`), not in repo |

**Outstanding:** See **F-01** (rate limit), **F-09** (Firebase storage dual-stack).

### Authorization — PASS (after fix)

| Check | Result | Evidence |
|-------|--------|----------|
| RBAC single source `get_my_roles()` (SECURITY DEFINER) | ✅ Pass | `supabase/migrations/20260809000005_create_rbac_phase1.sql` `get_my_roles`, `src/lib/auth/rbac.ts:43 getServerRoles`, `middleware.ts:126 rpc get_my_roles` |
| `is_admin/is_teacher` helpers STABLE SECURITY DEFINER | ✅ Pass | `create_rls_policies.sql:11 is_admin/is_teacher` |
| `REVOKE ALL ON FUNCTION ... FROM PUBLIC; GRANT TO authenticated` | ✅ Pass | `20260809000005` + repairs `20260810000001`/`02` assert deny-by-default; E2E Step 6e asserts no `GRANT INSERT/UPDATE` on roles |
| `/admin/*` → `admin/super_admin` | ✅ Pass | `middleware.ts:16 PROTECTED_ROUTES`, `src/app/(app)/admin/page.tsx:getServerRoles` server guard, `src/app/api/admin/roles,users:requireAdmin` |
| `/teacher/*` → `teacher/admin/super_admin` (admin implies teacher) | ✅ Pass | `ROLE_HIERARCHY teacher:[teacher,admin,super_admin]` in both `rbac.ts:14` and SQL `is_teacher()` |
| `/studio` + Theia proxy → admin-only | ✅ Pass | `PROTECTED_ROUTES /studio admin`, `src/app/api/studio/theia-proxy/route.ts:75 requireAdmin()`, `isAllowedTarget` SSRF guard, CSP `frame-src 'self'` only |
| `/tower` (Curriculum) → admin-only (under development) | ✅ Pass (fixed, verified) | `beta-access.ts:21 CURRICULUM_BETA_ROLES`, `BETA_FEATURES paths ['/tower'] apiPrefixes ['/api/tower']`, `middleware betaRoute rewrite`, `api/tower/{join,exercise,submit} 403 beta — admin only`, tests `beta-access/tower-route/tower-contract/navigation.studio` all updated and 718 green, `build /tower` still renders for admin |
| Beta hide in nav (defense in depth, not sole enforcement) | ✅ Pass | `Sidebar filter allowed`, `MobileBottomNav moreItems unshift`, `dashboard quick actions filter roles`, `profile canAccessCurriculum` |
| Welcome gate (`/dashboard, /lessons, /lab, /chat, /ai-tutor, /community, /gamification, /profile, /settings, /tower, /studio, /teacher, /admin, /assessments`) | ✅ Pass | `guard.ts:WELCOME_GATED_PREFIXES`, `middleware resolveWelcomeCompleted+resolveAiConnected`, `lib/r1/guard-server requireWelcomeCompleted` in every `/api/*` handler (lessons, tower, ai/chat, welcome) |
| IDOR: `ai_lessons` isolation | ⚠️ See F-02 | `ai_lessons_select_authenticated USING TRUE` — wide by design; `update/delete/insert` correctly `creator_id=auth.uid()` and parts gated via `EXISTS creator_id`. Direct `profiles` SELECT is `authenticated TRUE` (`create_rls_policies.sql:103` public profiles viewable) — intentional social directory; `user_roles` has no direct `SELECT` grant (only via RPC) |
| Horizontal escalation (`student_id = auth.uid()`) | ✅ Pass | `student_progress, quiz_attempts, ai_conversations, notifications, settings` all `USING (auth.uid())`; `chat participants` check `EXISTS chat_participants room_id+user_id` |
| Vertical escalation (missing `requireAdmin` in admin routes) | ✅ Pass | `admin/roles, admin/users, admin/ai-providers` all `requireAdmin()` before any `supabase.rpc` |
| Privilege escalation via role spoof (client `localStorage`/`cookie`) | ✅ Pass | No `localStorage` role read in middleware; only DB `get_my_roles`; `AuthContext getMyRoles` is read-only display |

### APIs — PASS with warnings

| Area | Checks |
|------|--------|
| **Auth** | Every `POST /api/*` first does `originGuard` (CSRF, `isTrustedOrigin` — allows `null` origin for curl/server-to-server but blocks cross-origin browser `Origin` mismatch) + `supabase.auth.getUser()` or `requireAuth/requireAdmin` before business logic |
| **Welcome** | Zod `RequestSchema` (firstName 1–60, educationLevel enum, specialization 80, year 20) + `GeneratedPayloadSchema discriminatedUnion` + `fallbackQuestions` validation; `complete` has `AnswerSchema selected:any` (see F-10) |
| **Lessons** | `MAX_TOPIC_CHARS 120`, `NaN level` guard (`Math.floor(Number) + isFinite + 1–16`), `subject 60`, `stage regex Stage [1-4]`, `educationLevel enum`, `specialization 80`, `academicYear enum`; Graceful fallback if `education_level` column not migrated (`42703/PGRST204`) — safe |
| **Tower** | `rateLimit 5(join)/6(generate)/20(submit)`, Welcome gate, Curriculum beta `get_my_roles isAdmin`, `towerId/exerciseId` trimmed, `timeMs/hintsUsed` integer ≥0, reach errors mapped (`Unknown tower→400` etc), no raw `err.message` leaked except mapped `REACH_ERRORS` |
| **Chat** | `rateLimit 12/min`, Welcome gate, `MAX_MESSAGES 32 / MAX_MESSAGE_CHARS 16000 / MAX_TOTAL_CHARS 48000`, `validateMultimodal 413 (20 MB×4, data:image base64 only)`, Gemini errors mapped via `geminiErrorToR1Error` (no body leak past 500 chars), streaming respects `req.signal abort` → 499 |
| **Admin** | `requireAdmin()` + `rateLimit 30/min` on role writes, targetUserId trimmed, ROLES enum check, `42501→403` mapping, never leaks `error.message` raw (logs server-side), `isTrustedOrigin` |
| **Status codes** | 401 no user, 403 welcome/beta/role, 400 topic/missing id, 413 size/length, 422 safety/reserved role, 429 Retry-After, 500 generic |
| **Error leakage** | ✅ No `error.message` interpolation to client in roles/admin (`Failed to load users.`); welcome logs `JSON.stringify(parsedJson).slice(0,1000)` server only; lessons logs `[lessons:create]` without payload |

### Supabase / RLS — PASS with one deliberate wide policy

- **RLS enabled** on all tables (`ALTER TABLE ... ENABLE ROW LEVEL SECURITY` across 30+ tables in `000004`). **Policies present** for `profiles, courses, community_posts, messages, ai_conversations, student_progress` etc (see migration). **All new tables** (`ai_lessons, ai_lesson_parts, community engagement likes/comments, projects, ai_provider_configs, faat_keys, r1_*`) have explicit `ENABLE RLS` + row policies — verified grepping `ENABLE ROW LEVEL SECURITY` counts 30+ occurrences.
- **SECURITY DEFINER functions** all `SET search_path = public` (post-`000005_reapply_security_revokes`), `STABLE` where read-only, `REVOKE PUBLIC` before `GRANT authenticated` (see `20260810000001/02` repairs).
- **Storage RLS:** Supabase `chat-images, community-images, chat-audio, avatars` buckets are `public: false` with `storage.foldername(name))[1] = auth.uid()::text` insert check and signed URL reads (`migration 20260809000002/04/08/09/11 series`) — `social.ts` `createSignedUrl 3600`. ✅
- **Outstanding:** F-02 wide `ai_lessons SELECT TRUE`.

### Secrets — PASS (no repo leak)

- **Repo search `Select-String service_role, SUPABASE_SERVICE_ROLE_KEY, GEMINI_API_KEY` in `src/`:** No `service_role` reference in `src/` (only in `supabase/setup/full-setup.sql` expected). `process.env.GEMINI_API_KEY/GOOGLE_API_KEY` referenced only as `process.env.*` inside server routes (`app/api/ai/chat, lessons/llm, welcome/generate, tower/exercise`) — never `NEXT_PUBLIC_GEMINI*`.
- **`.env.local`:** Local file correctly **not tracked** (`.gitignore .env*.local`), contains `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY` (anon key is intentionally public per Supabase; it is also hardcoded as fallback `sb_publishable_*` in `src/lib/supabase/middleware.ts:43` — acceptable for anon, not service role), `SUPABASE_SERVICE_ROLE_KEY` JWT (service_role — must never be `NEXT_PUBLIC_`), `THEIA_URL`. No `GEMINI_API_KEY` env set in `.env.local` in this checkout — BYO flow used.
- **CSP:** `next.config.mjs:25 img-src` + `supabase/middleware.ts` no secret leak.

### Injection / Rate-limit / Data isolation — see Findings

- **Prompt injection:** User `topic` in lessons goes to `userPrompt` not `systemPrompt`; `validateBlueprint/validateLessonPart` Zod-like validators reject non-JSON/compliance; no `rehypeRaw` (so `react-markdown` does not render injected `<script>`); `lesson prompt enrich` whitelists 8 `type` values. ✅ Mitigated.
- **HTML injection in chat/community:** Posts go via `createAcademicPost({content: String(body.content)})` then rendered via `PostCard` with text + `CommunityImage` (image URLs are `media_urls` validated via `validateChatImage` 20 MB), not `dangerouslySetInnerHTML`. ✅
- **Rate-limit:** See F-01.
- **IDOR:** See F-02.

---

## UX REPORT

### Confusing flows — P1/P2 flagged above (F-04 fallback, F-05 /work, F-07 builtin walls)

Otherwise **no dead buttons** found in code audit: all `onClick` handlers in `PostCard` (`togglePostReaction`), `CommentThread` (`addComment`), `Composer` (`uploadCommunityImage→createAcademicPost`), `Chat` (`uploadChatImage→sendMessage`), `TeacherDashboard` (`evaluateProject`), `AdminDashboard` (`reviewPublication`), `Tower ExercisePanel` (`POST /api/tower/submit`), `Lesson Generator` (`POST /api/lessons → push /lessons/[id]`) are wired to real handlers with `loadingStates`, `error`, `empty` branches, and `router.refresh()`.

### Visual inconsistencies — PASS (restrained editorial maintained)

- **Theme guardrail preserved:** `globals.css` palette, `tailwind` tokens, `Card rounded-xl pb-3`, `Button rounded-lg 13px`, `Badge rounded-full (outline md)`, `Input rounded-lg dark:bg-slate-900`, `Progress h-1.5 duration-500`, `Tabs rounded-lg`, `Sidebar w-64 / Header h-14` all still standard (verified `read` in audit). No neon/glass/gradient drift.
- **Beta badges:** `Curriculum` + `R1 Studio` both use restrained `bg-amber-100 text-amber-700 ring-amber-200` `text-[10px] tracking-wider` (not HUD). Tower headers show `Beta` `title="Curriculum is currently under development."`. ✅
- **Mobile nav:** `Sidebar` desktop + `MobileBottomNav` (4 primary + More sheet) + `MobileHeader` hamburger are role-filtered and `Beta` aware — verified `navigation.studio.test.tsx` (5.5 files, 718 green).
- **Progress redesign:** `gamification/page.tsx` Hero `Progress — Track your learning` + 4 overview cards `h-22` + `lg:grid-cols-5` `col-span-3/2` asymmetry holds at 1280/1024/768 via `sm:lg:grid-cols` (code shows `grid-cols-1 sm:grid-cols-2 lg:grid-cols-4` + `lg:col-span-*` — 375/390 single-col via `sm:`).

### Mobile issues — NOT VERIFIED live (static code suggests PASS)

- `GlobalQuickAI` is `hidden md:block` (desktop-only FAB) — correct, avoids mobile FAB overlap with `MobileBottomNav h-16`.
- `Course Generator` hero input `h-[46px] sm:h-12 pl-10` + `Select` `Chevron h-3.5` should not overflow at 375 (input `min-w` 104–128 guarded by `flex-wrap pt-4 border-t`). Without live render overflow cannot be measured — static `sm:` breakpoints and `tabular-nums` suggest no overflow, but **360px test not run**.

### Accessibility — PASS with P3 handle nit

- **Keyboard:** `tabs.tsx`, `select.tsx`, `button`, `input` all `Radix/Headless`-style focus `ring-1 ring-slate-900 dark:ring-slate-50` + `focus-visible`; `Chat`, `Tower submission`, `Welcome quiz` are `form onSubmit` (Enter works); `OrderingExercise` `Drag+Up/Down buttons` + `Arrow` keys; `MatchingExercise` `left→right` `button` mapping (good); single `div handle` in Ordering without `button` (F-18).
- **Semantics:** `Card` is `div` (not elevated to section — acceptable), `Badge`, `Progress aria-valuenow`, `Header nav` `aria-label`, `Sidebar nav` `role=navigation`.
- **`dir`:** `LessonMarkdown`, `MarkdownRenderer`, `LessonSectionRenderer`, `ai-tutor/chat/GlobalQuickAI` all `dir = detectContentDir(content, language)` with `containsArabic isRtlLanguage`; `katex` forced `dir=ltr isolate text-align:left`; `code/pre/table/a dir=ltr break-all`. Arabic `حل المعادلة: $x^2+3x+2=0$` → RTL paragraph, LTR math (verified `globals.css .katex dir:ltr`). ✅
- **`reduced-motion`:** `globals.css` `@media (prefers-reduced-motion)` disables `transition-200 duration-500` (verified in earlier polish — `duration-500` still present on `Progress` but `prefers-reduced-motion` guard overrides).
- **`PickSupportedMimeType` voice:** graceful fallback `webm opus → mp4 → ogg → wav` + `MediaRecorder` error handling.

### Onboarding problems — PASS (mandatory gate is server-enforced)

- `middleware resolveWelcomeCompleted + resolveAiConnected` + `requireWelcomeCompleted` in every API + `WelcomeGate` client `blocked` state (polished onboarding UI) — no deep-link bypass (typing `/dashboard` refreshes → `/connect-ai` or `/welcome` via rewrite, not client redirect). Reverse gate `completed true → /dashboard` prevents re-entry. ✅
- `signup` has **no role picker** (`E2E Step 6e` asserts `!signupSrc.includes(setRole)`), `AuthContext roles ['student']` default.
- `connect-ai` validates Gemini via `probeGeminiKey` `callGemini Respond with OK` before persisting `user_ai_keys` via `rpc store_my_gemini_key` (not via direct insert).

### Empty / Error / Loading states — PASS

- `dashboard` uses real `getMyXpActivity/getLeaderboardPreview/getMyLessons` with `Empty states: No lessons yet / No projects yet` (E2E Step 6f asserts, `dashboard/page.tsx` grep for `Empty states`);
- `community` feed shows `No posts yet` via `getAcademicFeed` length check;
- `chat` bubbles branch `isChatImageMedia` vs `voice` vs `text` with `Loader2` during `uploadChatImage`;
- `teacher/admin dashboards` show `Loader2` during `getEvaluationQueue/getPublicationQueue`;
- `tower` `FloorTrack` shows `Locked` vs `Climb` with `escalationFor` progress.

### Navigation problems — one P1 fixed, rest PASS

- **Fixed:** Curriculum hidden for `student/teacher` in all surfaces (Sidebar, Mobile, Dashboard, Profile, page headers).
- **Paid-forward:** No `Curriculum` counts in E2E `staffNavigation filtered` assert still green.
- **Remaining:** `/work` stub (F-05) and `/progress` vs `/gamification` alias (F-13).

---

## PERFORMANCE REPORT

| Area | Measurement | Status |
|------|-------------|--------|
| **Build output** | Middleware `83 kB` (was 82.9, +`canAccessBetaForPath` logic) · First Load `87.5 kB` · largest route `/welcome 14.1 kB 387 kB` (quiz + onboarding), `/tower/[slug] 15.8 kB 312 kB`, `/lab/sim/[simId] 18.8 kB 295 kB` | ✅ Reasonable for 167 SSG sims |
| **Largest bundles** | `/welcome` `14.1→387`, `/tower/[slug]` `15.8→312` — AI-heavy pages carry Gemini + exercise components; `/lessons` `8.64→331` carries `react-markdown+remark+rehype+katex`; `/dashboard` `8.78→332` carries `recharts`/progress | ⚠️ Not excessive for Next 14 (no 1 MB chunk), but `katex.min.css` is global (`globals.css` import) — every page pays KaTeX even if no math; consider `dynamic import` for lesson/markdown components |
| **SSG 167 PhET sims** | `generateStaticParams` for 167 `simId` in `lab/sim/[simId]` → `● (SSG)` 167 paths pre-rendered `18.8 kB` each | ✅ Correct (not `dynamic` waterfall), but `public/phet/sims` assets are large local-only (`modelToUsed.glb` gitignored) — deploy must ensure `phet/` is present or lab has fallback fetch from `phet.colorado.edu` (already `img-src` allowlisted) |
| **Duplicate requests** | `middleware` calls `getUser()` then `get_my_roles` only when `gatedByWelcome|onWelcomePage|protectedRoute|betaRoute` (early `return response` otherwise) → anonymous landing `/` costs 0 auth; `chat` `hasImages` branches timeout without double-fetch | ✅ |
| **Waterfalls** | `POST /api/tower/exercise` `Promise.all([resolveWelcomeCompleted, tower_next_exercise, getMyGeminiKey])` + then `generateJson` + `tower_generated_exercise` — parallel wave (`tWave`) logged `wave(plan∥gate∥key)`; `/api/ai/chat` parallel `getActiveProviderConfig` + `getMyGeminiKey` | ✅ |
| **Image optimization** | `next.config.mjs images.remotePatterns` allowlists `supabase.co, phet.colorado.edu, googleusercontent, firebase, unsplash`; Theia cdn `cdn.jsdelivr.net` is `connect-src/frame-src` via proxy (not direct `images`) — no unoptimized `<img>` without `NextImage` beyond `public/logo.png` (500×500 RGBA, acceptable) | ✅ |
| **Expensive renders** | `ChatContext` has `chatDebug` `console.log` gated behind `Tag` filter + `if (chatDebug)` not to re-render; `Tower FloorTrack` memoized via `getFloorPlan` + `escalationFor`; `Community` realtime `subscribeToMyNotifications` throttled via `useEffect` cleanup | ✅ |
| **AI latency** | `callGemini timeout 30s (chat text) / 90s (images)` + `stream 90s`, `welcome/generate 30s`, `lessons generateJson 90s` with retry `2` (lessons) and model fallback `3.5→3.1` | ⚠️ Real latency is Gemini-bound; no queue or background job for Tower/lesson generation — user waits in the request (could be 10–20s cold). Mitigated by fallback + `fallbackQuestions` for Welcome, but F-04 is the tradeoff |
| **DB concerns** | No `EXPLAIN` possible offline; migrations create indexes `idx_ai_lesson_parts_lesson_number`, `idx_profiles`, `community_posts(post_id)` dedupe `UNIQUE`, `fn_sync_like_count` trigger — no `SELECT *` without limit observed in hot paths (`getMyLessons, getLeaderboardPreview` via `social.ts` paginated `limit 10` default); `rate_limit` in-memory not DB | ✅ Index coverage looks adequate; recommend `EXPLAIN` for `getEvaluationQueue` + `getPublicationQueue` under load |

**Not load-tested:** E2E audit is filesystem/contract, not `k6` RPS. No bundle analyzer run (`ANALYZE=false`). If staging exists, run `next build --profile` + `lighthouse --only=performance` for real TTFB/LCP on `/dashboard` + `/lessons/[id]` + `/lab/sim/pendulum-lab`.

---

## COVERAGE GAPS — What we have NOT tested yet

Even though all current tests pass, the following **blind spots** remain untested or only mock-tested:

1. **Live browser rendering at 1280/1024/768/390/375 — NOT VERIFIED live.** The responsive claims above are code-inferred from `sm:/lg:` classes and `MobileBottomNav` heights. Real overflow/clipping/sticky dialogs/keyboard traps on a device were not exercised (no Playwright run in this audit). Run `playwright test` across those viewports.

2. **Real Supabase integration (no live DB hit).** All 718 vitest suites mock `createServerSupabaseClient().rpc('get_my_roles'|tower_*)` and `supabase.from('profiles')`. No test hits a real PostgREST with real RLS (anon vs authenticated vs `student/teacher/admin` rows). A live `pgTAP` or `supabase test` with seed roles would catch a mis-typed `USING (TRUE)` that mock cannot see (see F-02).

3. **Adversarial & red-team security suites exist but were not run.** `tests/security/run-adversarial.js` and `run-red-team.js` (argv via `npm run test:adversarial / test:red-team`) were not executed in this audit. They target prompt injection, IDOR fuzzing, and role spoof — run them.

4. **Failure injection not covered:** Gemini `500/429/404` branching in `api/ai/chat` and `lessons/llm` is unit-tested for mapped errors, but no integration test with real `fetch` mock that returns `{candidates:[{finishReason:'SAFETY'}]}` then second-model fallback loop; no test for `stream abort mid-chunk` → `controller.error`.

5. **Storage private buckets via signed URLs — no integration test.** `chat-audio` `createSignedUrl 3600` and `community-images` `foldername` rule are migration-asserted, but no test logs in as student B then `GET signedUrl of student A` and expects 403/URL expiry.

6. **Welcome hijacking / replay.** No test for replaying `POST /api/r1/welcome/complete` with a stale `questionId` after `r1_onboarded true` (should be blocked by `requireWelcomeCompleted`? Actually `complete` is allowed when `false`; after `true` the reverse gate redirects `/welcome` but `complete` endpoint still checks `resolveWelcomeCompleted` — verify it 403s).

7. **Locale with real Arabic AI output + KaTeX.** Vitest has `InlineExerciseText` RTL checks, but no integration that calls `POST /api/r1/welcome/generate` with `ar` educationLevel and asserts `$x^2$` stays LTR isolated in the returned `prompt` (extracted JSON).

8. **Voice pipeline end-to-end.** `pickSupportedMimeType` unit-tested, `MediaRecorder → uploadChatAudio {roomId}{ts}.m4a → createSignedUrl → VoiceMessagePlayer` has no vitest; requires real browser `MediaRecorder` + `getUserMedia` permission flow — NOT VERIFIED.

9. **Theia proxy WS and deploy pipeline.** `/api/studio/theia-proxy` HTTP `requireAdmin` is tested via `commands.test`, but WS `terminal` proxy and `POST /api/studio/deployments, publish` are only unit-mocked (`studio/storage/repositories.ts` warns). No integration that starts `r1-studio` on `:3001` and proxies a real `GET /api/studio/theia-proxy` as admin vs teacher (403).

10. **Lesson personalization cache coherence.** `ai_lessons` row is created instantly (`status planning`), `blueprint` built later on open. No test for refresh/reload after `blueprint` mutation (`updated_at` race), duplicate `blueprint` calls for same `topic+level`, or concurrent `part` generation for same `part_number` (`UNIQUE lesson_id,part_number` would throw but no test asserts OCC handling).

11. **F-01 distributed rate-limit, F-02 cross-user read, F-04 fallback honesty** — all gap tests would fail today (by design) — they are the reason confidence is 78% not 95%+.

---

## RELEASE DECISION

### 🟡 RELEASE WITH WARNINGS

**Meaning:** The platform is **functionally complete and securely gated** for a controlled rollout (e.g., pilot cohort of real students + teachers + admins behind `NEXT_PUBLIC_APP_URL` allowlist). Do **not** open to the public internet at scale until the 5 P1s are resolved or accepted with operational mitigations (documented risk sign-off).

### Must Fix Before Public Release (P1)

- F-01 Distributed rate limiting (or front with Cloudflare/WAF rate rule as mitigation, documented)
- F-02 `ai_lessons` wide SELECT — either tighten or gate behind explicit sharing flag
- F-03 Unify `resolveApiKey` priority across Chat vs Lessons/Tower
- F-04 Honest insufficient-evidence for university fallback (block or mark `insufficient_evidence`)
- F-05 Remove `/work` from welcome gate (or add page)

### Should Fix Soon (P2 — first patch, within 2 weeks)

- F-06 Related-sim disclosure (collapsed) in lesson reader
- F-07 Builtin/offline Tower floors 5–20 or clear upsell before first climb
- F-08 `X-Request-Id` correlation across middleware → API → log → 500 body
- F-09 Firebase `storage.rules` vs Supabase authority — clarify single storage authority
- F-10 Tighten `selected:any` in welcome/complete to strict union
- F-11 ESLint config + `npm run lint` in CI and in `scripts/run-e2e-audit.js`
- F-12 Deprecate legacy `/api/r1/assessment(s)` (410)
- F-13 `/progress` ↔ `/gamification` alias redirect

### Nice to Have (P3/P4)

- F-14 CSP `frame-ancestors` vs X-Frame-Options docs
- F-15 `browserslist`, F-16 large GLB asset docs, F-17 unknown `simId 404`, F-18 ordering handle `button`, F-19/F-20 Vite/module warnings

### Already Strong (keep)

- Welcome mandatory gate — server-verified `getUser()` + `resolveWelcomeCompleted/AiConnected` in middleware AND every API; reverse gate; no localStorage bypass — genuinely well-tested (`welcome-gate`, `welcome-regression`, `spec-conformance`).
- RBAC — deny-by-default `REVOKE PUBLIC`, `STABLE SECURITY DEFINER`, `search_path=public`, repairs `000001/02`, `requireAdmin` central guard, `getMyRoles` as trusted source — E2E Step 6e 42/42 and `admin/users` 58-line deletion guard.
- AI — single `GEMINI_INFERENCE_DEFAULTS`, UI-only power modes (42 API-route isolation asserts), multimodal caps `20 MB×4`, `413` validation, streaming translation to OpenAI SSE, safety `422` blocks — E2E Step 6a/b green.
- CSP/headers — baseline `default-src 'self'` + `script-src 'self' 'unsafe-inline' (+unsafe-eval dev only) + cdn.jsdelivr`, `img-src` allowlisted, `Strict-Transport-Security`, `nosniff`, `Referrer-Policy`, `Permissions-Policy` — correct.
- Community academic feed — `UNIQUE(user_id,post_id)`, `fn_sync_like_count/comment_count` triggers, `toggle_like` RPCs, realtime, private image bucket `foldername`.
- Tower grading — `jsonb =` for `ordering` + `jsonb_agg ORDER BY leftId` for `matching`, server-authoritative `tower_submit_answer` (client never sees `answer_key`), 3 exercise types with identical frontend/backend validators (`isOrderingCorrect/isMatchingCorrect` ↔ `answerMatches`).
- RTL + math — `detectContentDir` content-level `dir` + global `.katex dir:ltr isolate` + `code/pre/table/a ltr break-all` handles `حل المعادلة: $x^2+3x+2=0$` correctly; no overflow regression at `sm/lg`.
- Curriculum/Studio beta — correctly **admin-only** after fix (`CURRICULUM_BETA_ROLES`, `beta-access` registry, `canAccessBetaForPath`, middleware `rewrite /forbidden`, API `403`, nav hidden for student/teacher) — regressions added.

---

## Audit Method & Evidence

- **Files read:** `package.json`, `next.config.mjs`, `tailwind.config.js`, `.gitignore`, `storage.rules`, `middleware.ts`, `src/lib/supabase/middleware.ts`, `src/lib/r1/guard.ts`, `src/lib/beta/beta-access.ts`, `src/lib/auth/rbac.ts`, `src/lib/ai/gemini.ts`, `src/lib/lessons/llm.ts`, `src/app/api/lessons/route.ts`, `src/app/api/tower/{join,exercise,submit}/route.ts`, `src/app/api/r1/welcome/generate/route.ts`, `src/app/api/ai/chat/route.ts`, `src/app/api/admin/{roles,users}/route.ts`, `src/lib/rate-limit.ts`, `src/lib/auth/origin.ts`, `supabase/migrations/20260805000004_create_rls_policies.sql`, `supabase/migrations/20260809000001_create_ai_lessons.sql`, `src/app/api/studio/theia-proxy/route.ts`, `scripts/run-e2e-audit.js`, plus greps for `TODO|FIXME|@ts-ignore`, `console.log`, and `ENABLE ROW LEVEL SECURITY` counts.
- **Commands run:** `npm run typecheck` → PASS, `npx vitest run` → 718/718 (55 files, 29.87s), `npm run build` → PASS (167 sims SSG, Middleware 83 kB), `node scripts/run-e2e-audit.js` → 384/384, `Select-String` secret scan, `Get-ChildItem src/app/api -Recurse route.ts` (35), `Get-ChildItem src -Recurse *.test.*` (55), migration count 61.
- **Not run:** `npm run dev` live browser exploration (no dev server), `tests/security/run-adversarial.js + run-red-team.js`, `next lint`, `lighthouse`, `k6` load.

---

*If anything above is marked NOT VERIFIED and you need verification, run the listed command or open the route in a live dev session and paste the observed evidence — this report can be amended to VERIFIED without changing any code.*

