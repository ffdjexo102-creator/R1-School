# R1 University — Infinite Tower System · Implementation Plan

> Incremental extension of the existing R1 School codebase (now branded **R1 University**).
> No rewrite, no removal of existing functionality, no new app. All progression-critical
> values stay server-derived. Security baseline (adversarial 43/43, red-team 25/25) is preserved.

## 1. Existing architecture facts (inspected)

- **XP ledger**: `public.xp_transactions` (+`actor`, `metadata`). XP awarded ONLY through
  `public.award_xp` (SECURITY DEFINER, `SET search_path`, granted to `authenticated`, per-type
  caps, per-user daily budget 1000, idempotent on `(user_id, source_type, source_id)`) and
  internal `add_xp_to_user` (teacher/project path).
- **Levels**: `profiles.xp_total` / `current_level` via `FLOOR(SQRT(xp/100))+1` (global, unchanged).
- **Leaderboards**: client reads `view_global_leaderboard` (student-only) through `src/lib/supabase/social.ts`.
- **R1 engine**: domains/placements/assessments (12-dimension EMA) — domain-centric; no faculty concept exists.
- **Security conventions**: every write via SECURITY DEFINER RPC keyed to `auth.uid()`,
  `SET search_path = public, pg_temp`, `REVOKE ALL … FROM PUBLIC, anon, authenticated` on tables,
  `GRANT EXECUTE … TO authenticated` + `REVOKE ALL ON FUNCTION … FROM PUBLIC`. Column-level
  SELECT whitelist on `profiles` (migration 0004). Route pattern:
  `originGuard → requireAuth → rateLimit(namespace, limit, window, userId) → RPC → apiError`.
- **Deterministic source id**: SHA-256 pattern in `src/app/api/quiz/complete/route.ts` (INF-03).
- **AI**: OpenRouter provider only; key resolution `env → getMyAiKey() → legacy client key`; existing
  `generateJson`/persona patterns in `src/lib/lessons/llm.ts`; trusted identity block in `src/lib/ai/identity.ts`.
- **Next migration id**: `20260816000002`.

## 2. Design decisions

1. **Faculty == Tower (1:1)** — one `towers` table holds the 7 faculties; `profiles.faculty_id`
   references it. Faculty war = tower vs tower. Avoids a redundant faculty table.
2. **Progression gating (anti-cheat, §24)** — students climb in order. Server rules:
   - `floor == highest_floor + 1` → full XP (`floor_xp(floor)`), advances `current_floor`, record-eligible.
   - `floor <= highest_floor` → review, 25% XP, no advancement, not record-eligible.
   - `highest_floor + 1 < floor <= highest_floor + 10` → preview, **0 XP**, not record-eligible
     (generation window). Floor ≤ `highest_floor + 10` enforced in `tower_generated_exercise`.
   - Floor ≥ 1000 ⇒ difficulty must be `IMPOSSIBLE`; floor ≤ 4 ⇒ `GUIDED` (START). Enforced in RPC.
3. **XP curve (§6)** — one configurable function, server-authoritative:
   `floor_xp(f, difficulty) = GREATEST(1, ROUND(base_factor · floor)) · difficulty_multiplier`
   with `base_factor = 0.8` (floor 1010 ⇒ ≈ 808 ≈ the spec's "≈ 800 XP"; floor 1 ⇒ 1 XP).
   Multipliers: GUIDED 0.5 · EASY 0.75 · MEDIUM 1 · HARD 1.25 · IMPOSSIBLE 2.
   Curve params in `tower_config` (JSONB, editable by owner only).
   - **Tower XP** (`tower_progress.tower_xp`) — the tower currency, uncapped, awarded in `tower_submit_answer`.
   - **Global XP** — transferred via `award_xp` with new source type `tower_floor_completion`
     (cap 500, subject to the existing 1000/day budget + idempotency) so the global
     `view_global_leaderboard` keeps working and the security controls stay intact.
4. **Level/Stage (§7)** — derived from tower XP: 9 levels per stage, level resets to 1 on stage up.
   `tower_stage_level(xp)` SQL function (pure) + TS mirror; configurable via `tower_config`
   (`levels_per_stage`, `per_level_xp_base`). Cumulative stage s total = `4500·s`; closed-form
   stage = `⌊(√(1+8T/4500)+1)/2⌋`, level = `⌊(√(1+8R/(100·s))−1)/2⌋` clamped 1..9.
5. **Records (§11–14)** — `tower_records` keeps ALL versions (history); `is_current` flags the
   active one; `previous_record_id` chains. Record eligibility: `floor == highest+1` AND
   `(floor, score) > current record`. `score = 1000 − hints·100 − time penalty` (server-computed,
   clamped). Cross-faculty takeover (holder's faculty ≠ challenger's faculty) sets a **24 h
   `locked_until`** blocking the DEFENDING faculty (previous holder's faculty) from reclaiming;
   `now() < locked_until` ⇒ challenge rejected with lock payload. Lock does NOT block learning
   (generation/submit of non-record attempts still allowed; only record-beating is gated).
   Same-faculty takeovers and expiry free the tower.
6. **Impossible archive (§4)** — floors ≥ 1000 are archived at generation
   (`impossible_archive` row, `R1 IMPOSSIBLE #N` = bigserial). Only a correct server-graded
   answer marks `solved` + `first_solver_id`. No client can mark solved.
7. **Exercise identity (§5)** — every generated exercise is a DB row (`tower_exercises`,
   `attempt_serial` increments per student/tower/floor/difficulty), never re-issued identically.
   Answer key is stored server-side only; the client receives prompt/options/hints only.
8. **AI** (§26) — generation via the existing OpenRouter provider + trusted identity; answers are
   graded by the DB against the stored key — AI output is never authoritative for XP.
9. **Faculty score (§17)** — `view_faculty_scores` computes (definer rights) weighted sum of
   member tower XP + held records + impossible solves + cross-faculty records; weights in `tower_config`.
10. **Leaderboards (§15–16)** — new SECURITY DEFINER-backed views (client reads, same pattern as
    `view_global_leaderboard`): `view_tower_leaderboard` (per tower, ranked by tower XP), 
    `view_faculty_leaderboard` (within faculty), `view_tower_records` (current + lock state),
    `view_impossible_archive`, `view_towers` (selector catalog). `view_faculty_scores` for Faculty War.
11. **Rate limiting (§25)** — namespaces: `tower-generate` 6/min (AI cost), `tower-submit` 20/min,
    `tower-join` 5/min, `tower-overview` 20/min (all per user).
12. **Branding (§27)** — "R1 School" → "R1 University" in all user-facing copy (metadata, nav,
    footer, auth, welcome, onboarding, AI identity/personas/system prompts, lessons/community/
    settings/portfolio/landing copy). Internal identifiers (package name, DB names, storage keys,
    env vars, migration names, `R1_SCHOOL_IDENTITY` const, website URL) stay unchanged.

## 3. New files

- `supabase/migrations/20260816000002_infinite_tower_system.sql` — everything DB (§4 below).
- `src/lib/tower/xp.ts` — TS mirror of `floor_xp` + `tower_stage_level` + climb rules + record challenge (config-aware, pure).
- `src/lib/tower/grading.ts` — answer normalization contract (used by tests) & score formula.
- `src/lib/tower/prompts.ts` — AI exercise generation prompts (strict JSON contract).
- `src/lib/tower/fallback.ts` — built-in GUIDED starter exercises (floors 1–4, no-key fallback).
- `src/lib/supabase/tower.ts` — client helpers (views + RPC calls).
- `src/app/api/tower/join/route.ts`, `src/app/api/tower/exercise/route.ts`,
  `src/app/api/tower/submit/route.ts`.
- `src/app/(app)/tower/page.tsx` (selector) + `src/app/(app)/tower/[slug]/page.tsx` (tower home).
- `src/components/tower/` — `ExercisePanel.tsx`, `TowerPanels.tsx`
  (Leaderboard / Records / Faculty War / Impossible Archive).
- `src/lib/tower/xp.test.ts`, `src/lib/tower/records.test.ts` (lock/eligibility logic),
  `src/lib/tower/grading.test.ts`, `src/lib/tower/tower-contract.test.ts` (static migration/route security),
  `src/lib/tower/tower-route.test.ts`, `src/components/tower/tower-ui.test.tsx`.
- `docs/R1_UNIVERSITY_TOWER_PLAN.md` (this file).

## 4. Migration outline (`20260816000002`)

1. `towers` (id, slug UNIQUE, name, description, color, icon, position) + seed 7 rows (Mathematics,
   Physics, SVT, ST, Cybersecurity, Coding, Medicine). RLS on, `REVOKE ALL`, read via `view_towers`.
2. `ALTER TABLE profiles ADD COLUMN faculty_id UUID NULL REFERENCES towers(id)` + SELECT grant
   (UPDATE stays revoked; only `tower_join_faculty` may write).
3. `tower_config(key TEXT PK, value JSONB)` + defaults (`base_factor 0.8`, difficulty multipliers,
   `levels_per_stage 9`, `per_level_xp_base 100`, faculty-score weights, lock_hours 24, generation_window 10).
4. `tower_exercises`, `tower_attempts`, `tower_progress`, `tower_records`, `impossible_archive` —
   FKs to towers/profiles, CHECK constraints, indexes (tower/faculty/floor/student/score/lock).
5. Pure functions (granted to authenticated): `floor_xp(int, text)`, `tower_stage_level(bigint)`.
6. SECURITY DEFINER RPCs (`SET search_path`):
   - `tower_join_faculty(p_tower_id)` — sets own `faculty_id` (also self-assigns on first submit).
   - `tower_generated_exercise(p_tower_id, p_floor, p_difficulty, p_prompt, p_answer_key, p_hints)` —
     validates ranges/window, inserts, archives floors ≥ 1000, returns `exercise_id` + serial.
- `tower_submit_answer(p_exercise_id, p_answer, p_time_ms, p_hints_used)` — ownership check,
      DB grading vs stored key, XP + stage/level, progress upsert, `award_xp` (capped) + xp_transactions
      via that path, record challenge + 24 h lock, archive solve. Returns sanitized JSON.
    - No overview RPC: the client composes reads from the views below (single source of truth).
7. Views (GRANT SELECT TO authenticated, REVOKE anon): `view_towers`, `view_tower_leaderboard`,
   `view_faculty_leaderboard`, `view_tower_records`, `view_faculty_scores`, `view_impossible_archive`,
   `view_my_tower_progress` (my 7 towers + faculty + stage/level).
8. `award_xp` extended (CREATE OR REPLACE, same security posture): add `tower_floor_completion`
   (cap 500) to the source-type whitelist + TS mirror `PROGRESSION_CONFIG` stays in sync.
9. `NOTIFY pgrst, 'reload schema'`.

## 5. Implementation phases

1. Brand rename + coupled test updates (identity, onboarding, welcome-gate, connect-ai tests). ✅
2. Migration SQL (above). ✅ (awaiting live application)
3. TS lib + routes. ✅
4. UI + nav + profile section + `/tower` gate. ✅
5. Tests (§32) + full verification (tsc, vitest, build, npm test, adversarial 43/43, red-team 25/25). ✅

Verification results (all green):
- `npx tsc --noEmit` — clean.
- `npx vitest run` — **448/448** (was 382; +66 tower tests: xp curve/stage-level closed forms, climb rules,
  record challenge + 24 h lock logic, grading mirrors, static migration/route security contract,
  route behavior with mocked Supabase, ExercisePanel jsdom interaction tests).
- `npm run build` — clean (new `/tower` static + `/tower/[slug]` dynamic routes included).
- `npm test` — **315/315** (was 297; audit picked up the 3 new tower routes automatically).
- `npm run test:adversarial` — **43/43** (unchanged baseline; `ME-10` static check covers the new routes).
- `npm run test:red-team` — **25/25** (unchanged baseline).

## 6. Anti-cheat summary

Client can never submit: XP, level, stage, floor progression, records, locks, faculty score,
impossible-solved. Client sends only: exercise_id + answer + time + hints + tower/faculty choice.
Everything else is derived inside SECURITY DEFINER RPCs from `auth.uid()` + DB state.

## 7. Open items (user)

- Apply `20260816000002` + `20260816000001` (AI key connection) in the Supabase SQL editor.
- Optional: tune `tower_config` (XP curve, weights, lock hours) post-deploy.
