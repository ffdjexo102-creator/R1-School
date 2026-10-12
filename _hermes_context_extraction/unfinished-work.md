# Unfinished Work (consolidated, resume in this order)

## P0 — active today (09-15)
1. 3-lab QA plan (`f64e6e23`→`f5ad5a07`): Phase 2 in_progress (CAD+Destruction variations), then tests→browser QA→regression→revert QA bypass→final verify+report. Includes: circuit dark-mode white-box regression STILL unfixed after 2 attempts (user visually verified).
2. CAD viewport fix (`f5ae6c4f`): layout fix in_progress; validate pan/zoom/fit/resize + CAD regression tests.
3. Prod serving 404 (`f64467c1`): root-cause fix in_progress; full build+server+HTTP+browser verify.

## P1 — open, ownership unclear
4. Community 2.0 Agent-4 (9 todos), Teacher review queue (14 todos), AI-429 plan (15 todos, likely superseded by Gemini BYOK — confirm before work).
5. Studio blank-screen final report (`fca32f55`, 1 todo) — historical.
6. Admin-only beta verify todo (`f9dfd6d2`) — check current middleware instead.
7. Unanswered: Gemini model-catalog update (`fb5abfcc` "new") — check current `/api/ai` config; may already be handled.
8. Uncommitted working tree (Work routes, Sidebar, WelcomeGate, orchestrator, server.mjs, package.json) — review + verify + commit or revert; do NOT build on top blindly.

## P2 — watch items
- Expo "main not registered" (R1 Browser/mobile, different product) — not R1 University scope.
- `ripgrep JSON record exceeded 65536 bytes` breaks agent grep repo-wide → prefer scoped search tools.
- `agent-browser`/chrome-devtools profile contention → isolated contexts only.
