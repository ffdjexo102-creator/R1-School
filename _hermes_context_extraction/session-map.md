# Session Map — chains, forks, continuations (evidence-based)

## Chain 1 — Physics Lab origin → PhET migration (08-12 → 08-21)
`ses_00984c7d` (Promte.md physics capability-registry; 60 user turns of "Continue", syllabus-readiness integration)
→ `ses_00374f6d` (FULL PhET migration directive; 291 user turns over 8 days; ends `finish=unknown`, last text = Infinite Tower release audit)
→ `ses_fdbda8cb` (Lab expansion to 121+ experiments + R1 Studio Phase 1–3)
→ `ses_fdbccbd69` (Agent-3 Lab expansion)
→ `ses_fbb16527` (PhET 167 library integration, 08-27/28)
Evidence: titles, date overlap, shared files (`registry.ts`, `experiences.ts`, `scripts/build-phet.mjs`), user-msg cross-references.
STATUS: superseded by native-lab architecture (see decisions.md D-01). [STRONGLY SUPPORTED]

## Chain 2 — R1 Studio / Theia saga (08-21 → 09-01)
`ses_fd9eead8` (cloud-IDE mission) + `ses_fd9ee5a9` (Agent-2 overhaul) + `ses_fd6a0df1` (Theia-based rebuild decision)
→ `ses_fbf52916` (Eclipse Theia 1.55.0 rebuild, 6 phases complete per todos)
→ `ses_fbca7d24` (Theia backend unreachable — repair left unfinished, 5 todos open)
→ `ses_fbb20fdb` "Greeting" (full reconstruction after "latest version lost"; 102 user turns; ends with 7 open todos on r1-studio workspace restructure)
→ FORK `ses_fac5f1c72` "Greeting (fork #1)" — snapshot copy (created==updated, 842 msgs, no new activity) [CONFIRMED]
→ `ses_fa20b715` (white-screen `RpcConnection` debug; orchestrator fixes completed per todos)
→ `ses_fa134793` (continuation, 1 prompt, tail fizzled)
STATUS: Theia line ENDED by explicit user decision → replaced by OpenCode-based RStudio (`ses_f787af50`). [CONFIRMED — user directive quoted in excerpt]

## Chain 3 — RStudio / Work Assistance (09-09 → 09-13)
`ses_f787af50` ("COMPLETE LEGACY REMOVAL + OPENCODE-BASED REBUILD"; 23 user turns; ends without close-out)
→ `ses_f656de6f` (Work Assistance Zen rebuild: direct user Zen key, local daemon removed, all 7 todos completed)
STATUS: last verified-good state per `f64fca5a` consistency audit (71-file/848-test Work verification). [STRONGLY SUPPORTED]
Current repo `git status` shows uncommitted Work-architecture changes — treat as UNVERIFIED delta. [CONFIRMED]

## Chain 4 — Labs QA, active (09-13 → today)
`ses_f64ea0e5` (CAD refinement, complete)
→ `ses_f63de33a0` (CAD viewport report, stalled/superseded)
→ `ses_f64e6e23` "YUP IS ME" (circuit dark-mode fix → 3-lab variation+QA plan; Phase 2 in_progress; last activity 09-15 15:01)
→ `ses_f5ad5a07` ("complete what in the last session YES IS ME"; Phase 2 in_progress; last activity 09-15 15:44)
→ `ses_f5ae6c4f` (CAD viewport layout root-cause fix in_progress; last activity 09-15 15:38)
STATUS: ACTIVE — this is where the next agent should resume. [CONFIRMED]

## Side chains
- Community/Teacher/Admin (Agent-4, v0.8.0): `ses_fdae42960` (9 todos open) + `ses_fd69dd37` (teacher review-queue; 14 todos open) + `ses_fd697051` (AI 429; 15 open). No continuation found — work state UNKNOWN after 08-22. [CONFIRMED open / UNKNOWN outcome]
- AI provider: `ses_fbf4fb08` (OpenRouter→Gemini migration, truncated by `length`) → `ses_fd6a0df1` U8–U10 (Gemini key-format + 404 fixes) → `ses_fbb20fdb` U35 (`save_my_gemini_key` RPC missing) → `ses_fb5abfcc` (model-catalog update, user msg unanswered). Current: user-key (BYOK) Gemini + Zen key for Work. [STRONGLY SUPPORTED]
- Welcome: `ses_f9cf40aa` (PROMPT 02 upgrade, 65 user turns) — complete per finish flag; verify against current `/welcome` + `WelcomeGate.tsx` (uncommitted changes exist). [INFERRED — needs verification]
- UI/UX: `ses_fbb19f25` (full reconstruction, navy/indigo) → `ses_f78bf7ae` (anti-"AI look" Dashboard+Curriculum redesign). Current taste = ivory/charcoal/emerald per user context; navy phase appears SUPERSEDED. [INFERRED]
- R1 Browser/mobile (different product): `ses_fc74a412` (Expo "main not registered", ended mid-tools) + 3 `global` sessions. Out of scope, noted only. [CONFIRMED]
- Aborted pings (08-27 model tests, 09-11/12 "R1 TEst", 09-15 empty): 8 sessions, no content value. [CONFIRMED]

## Subagent audit fleet (children of `00374f6d`, `fd69dd37`, `f9cf40aa`, `f787af50`, `fbb20fdb`)
~40 `@explore` + 3 `@general` audits, all clean `finish=stop`. Notable: physics-impl ×2, project-structure, auth-flow, avatar, supabase-schema, R1-arch, XP-system, levels/stages, API-authz, RLS/RPC, auth-cookies, business-flows, config/secrets, AI-settings, data-layer, AI-lessons-UI, branding, Welcome-flow, mobile ×4, tower-backend, DB-RLS/RPC, AI-secrets, API-authz, Course-Generator, Tutor+AppShell, Lab+PhET, design+tests, Studio-routes, Theia-infra, OpenCode-usage, Assistant-UI, Supabase-schema, AI-routes+Studio, admin-auth, Theia-version, Pro-entitlement. These are reusable audit evidence — a future agent can cite them instead of re-auditing. [CONFIRMED]
