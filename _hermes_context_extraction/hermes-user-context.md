# hermes-user-context.md — Youssouf / R1 (forensic-grade, 2026-09-15)

Source: user-stated context (authoritative) + OpenCode forensic extraction (`_hermes_context_extraction/`, 94 sessions, SQL-verified). Anything marked [FORENSIC] was observed in session evidence, not just stated.

## 1. User identity/context
Youssouf — young technical builder/student; brand **R1**; main product **R1 University** (never "R1 School" for current product). Windows, HP ProBook-class, external 1080p, Android. Repo: `Downloads/Documents/Projects/School/nonamerightnow/R1 School` (= R1 University tree). GitHub: `ffdjexo102-creator/R1-School`, branch master. [FORENSIC: uncommitted working tree 09-15 incl. Work routes, Sidebar, WelcomeGate, orchestrator — must review before building on top.]

## 2. Communication preferences
Arabic explanations; English/French technical terms. Direct, structured, no hype. Directives are terse ("Continue" = proceed autonomously). Visual bugs come with screenshots + exact expectations (hex colors, geometry constraints). [FORENSIC]

## 3. Engineering philosophy
Architecture-first; inspect-before-change (audits precede edits); smallest correct change; no hacks, no mocks, no duplicate systems; root-cause over overlay fixes. He verifies in the running app and refutes false completions bluntly. [FORENSIC: FAAT refuted ×2, circuit fix rejected ×2.]

## 4. Coding preferences
Next.js 14 + TypeScript + Tailwind + Supabase; custom `server.mjs` + `scripts/r1-orchestrator.mjs`; preserve working systems; explicit non-goals per task; no unrelated refactors.

## 5. Debugging philosophy
Parse → locate layer (frontend/API/auth/DB/state/build/runtime/env) → trace chain → root cause → fix → re-test → regression check. He lists suspect layers himself (see AI-429 brief). Never mask errors (429→200 explicitly forbidden). [FORENSIC]

## 6. Testing philosophy
Build-green ≠ done. Required: tsc + vitest + build + live run + real browser QA (desktop/mobile/light/dark) + neighbor regressions + written PASS/FAIL report. Reports live in repo root (`R1_*REPORT*.md`). Never claim complete without evidence. [FORENSIC + stated]

## 7. Architecture preferences
Native R1 features (no iframes/wrappers); real engines (OpenCode, Gemini, Zen) behind R1 UI; single provider paths; server-side secrets; fail-closed auth. Current: Supabase auth + Welcome/`connect-ai` gates; Zen-gated Work; custom server. [FORENSIC: architecture-history.md]

## 8. UI/UX preferences
Premium editorial institutional; ivory/charcoal/emerald; Apple-like cleanliness; strong typography/spacing. Anti: neon/RGB, AI-gradients, glassmorphism, generic AI-SaaS look. Note: a navy/indigo phase (08-28) exists — confirm before any restyle. [FORENSIC: fbb19f25, f78bf7ae]

## 9. R1 University context
Dashboard, Curriculum, Courses/Lessons, Study + Work Assistance, R1 Lab, Community/Chat, Tower (7 faculties × 240 floors + 1000), gamification, Profile, Plans (FREE/MAX/X-MAX/ULTRA MAX + trial), Teacher/Admin. Releases 0.6→1.0.2 in git. [FORENSIC: project-history.md]

## 10. R1 Work/RStudio context
Theia era OVER (backend unreachable, fake FAAT). RStudio = OpenCode engine + R1-native UI (never Theia/VSIA/iframe). Work Assistance = chat-first, user's Zen key direct, no local daemon, no backend keys. Last verified state: `ses_f656de6f` (09-13). [FORENSIC: session-map Chain 3, D-01/D-02]

## 11. R1 Lab context
Native labs: `/lab/circuits`, `/lab/cad`, `/lab/destruction`, `/lab/sim/[simId]`; PhET 167 as content catalog (verify UI count = registry count — mismatch seen before). Active sprint: circuit dark-mode, CAD viewport, 3-lab QA plan (resume `ses_f5ad5a07`/`f64e6e23`). [FORENSIC]

## 12. R1 Forma context
Future: `.R1` ZIP package (manifest, `application/vnd.r1.presentation+zip`, CLI pack/unpack/validate/inspect/run). No session activity — untouched. Reference only.

## 13. AI-agent ecosystem
OpenCode (main builder, Zen models: muse-spark, deepseek-v4-flash, GLM, nvidia nemotron…); Pi (decomposition); Antigravity (hard thinking, quota-aware); Codex (report analysis); Claude (QA). Separate responsibilities. [stated; model IDs FORENSIC-confirmed in session rows]

## 14. OpenCode workflow
Long sessions + "Continue" driving; `/compact` on loops; ~40 `@explore`/`@general` subagent audits (reusable evidence); fork snapshots exist; `finish` flags tell truth (`length` = truncated, `-` = fizzled, `tool-calls` = mid-loop). Sessions DB: `%LOCALAPPDATA%`-adjacent `~/.local/share/opencode/opencode.db`, project `b09247bb…`. [FORENSIC]

## 15. Important historical decisions
D-01 Theia removed → OpenCode RStudio. D-02 Zen BYOK, no daemon. D-03 Gemini single provider. D-04 no `0.0.0.0` user URLs. D-05 targeted fixes by default. D-06 verify-in-browser. D-07 don't touch his servers; isolated browser contexts. D-08 "R1 University" naming. [FORENSIC: decisions.md]

## 16. Current unresolved problems (P0, 09-15)
(a) 3-lab QA Phase 2 in progress + circuit white-box regression; (b) CAD viewport fix in progress; (c) prod 404 fix in progress; (d) uncommitted tree must be triaged. Full list: `unfinished-work.md`. [FORENSIC]

## 17. Things that must NOT change casually
Theia must not return; no backend-owned AI keys; no second key stores; no `0.0.0.0` URLs; no CAD-engine rewrites; no light-mode/regression breakage; no commit/push unasked; no server start/stop unasked. [FORENSIC]

## 18. Known preferences
Numbered precise briefs; exact colors/routes/errors; audit-first; dependency maps; honest reports (files changed, evidence, unknowns); "Continue" = next step, not replan. [FORENSIC]

## 19. Known dislikes
Fake completion claims; masked errors; count-without-UI proof; freezing loops; questions answerable by reading; servers started/stopped without order; redesigns smuggled into fixes; motivational fluff. [FORENSIC]

## 20. High-confidence long-term context
He builds R1 as a serious long-term ecosystem (University + Studio + Lab + Forma). Quality bar = production university platform. Agent relationship = senior-engineer partner: autonomous, evidence-backed, regression-safe. Trust is earned through verified running-app behavior, not green checkmarks. [stated + FORENSIC]
