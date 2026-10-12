# Recovery Queue — OpenCode → Hermes (created 2026-09-15)

Model required: Muse Spark 1.3 Contributor / Ultra Performance.
Reality: subagent recoveries run under the active chat model (muse-spark-1.3-contributor-free).
"Ultra Performance" is not a setting I can pin — flagged, not silently substituted.

## Triage (from extraction evidence; each recovery re-verifies before modifying)

### P0 — active, STILL UNRESOLVED → recover now
1. `f5ad5a07` (+ parent `f64e6e23` as evidence) — Labs QA / dark-mode regression → PARTIAL (no code changes; tsc clean, 30/30 lab tests pass, circuit dark-mode PASS in isolated browser; remaining: CAD/Destruction variations, QA matrix, regression, Phase 8 bypass-revert + report)
2. `f5ae6c4f` — CAD viewport layout fix → RECOVERY RETRY STARTED (tighter brief, background)
3. `f64467c1` — production 404 → ALREADY RESOLVED (root cause fixed in uncommitted tree; real prod build + HTTP 200s on isolated :3100; zero files changed; commit of pre-existing fixes still needed — user decision)

### P1 — needs resolution-check inside recovery
4. `fdae42960` — Community 2.0, 9 open todos (STILL UNRESOLVED suspected)
5. `fd69dd37` — teacher review queue, 14 open todos (STILL UNRESOLVED suspected)
6. `fd697051` — AI 429 plan, 15 open todos (possibly SUPERSEDED by Gemini BYOK — verify)
7. `f787af50` — RStudio tail (possibly ALREADY RESOLVED via `f656de6f` — verify)
8. `fca32f55` — Studio blank-screen, 1 todo = final report only (trivial recovery)
9. `f9dfd6d2` — admin-only beta verify todo (check current middleware — verify)
10. `fb5abfcc` — Gemini model catalog, user msg unanswered (check current config — verify)
11. `00374f6d` — mega-session tail (continued elsewhere; recover only unique leftovers, if any)
12. `fdbda8cb` — finish=unknown but all todos done (verify-only, likely ALREADY RESOLVED)

### P2 — SUPERSEDED (Theia line — do NOT revive, historical only)
- `fbb20fdb`, `fac5f1c72` (fork-duplicate → ignore as duplicate), `fbf52916`, `fbca7d24`,
  `fa20b715`, `fa134793`, `fbf4fb08` (migration tail; Gemini state decided later)

### Out of scope / ignored
- `fc74a412` — different product (R1 Browser/mobile Expo)
- 8 micro-sessions (`fbf73a2f`, `fbf73195`, `fbf72428`, `fb5ab18f`, `fb5a8f09`, `fb5a7f4a`, `fb5a6e6e`, `fb5a5eca`, `fac279f84`, `f69b31cf`, `f68c7c8e`, `f6f01a84`, `f5ad5c99`) — no engineering content
- `f9cf40aa`, `00984c7d`, `fbb19f25`, `fbb16527`, `f78bf7ae`, `f656de6f`, `f64fca5a`, `f64ea0e5`, `fda36c081`, `fd9eead8`, `fd9ee5a9`, `fd6a0df1`, `fdbccbd69`, `fa134793`, `fb5a4a73` — complete or covered above

## Execution policy
Sequential per work-area (same repo; no parallel edits on overlapping files).
Each recovery: inspect → classify (RESOLVED/PARTIAL/OPEN/SUPERSEDED) → continue or report → verify → record.
