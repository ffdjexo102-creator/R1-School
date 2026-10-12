# Bugs & Failures (confirmed, with evidence)

## User-verified product bugs
1. Circuit symbols invisible in dark mode → fix caused white-box backgrounds → STILL present after 2nd fix (S4, user visually verified). OPEN.
2. CAD repère confined to top strip; lower green area dead (S6). IN PROGRESS.
3. Prod build PASS but routes 404/serve fail (S7). IN PROGRESS.
4. Teacher "Failed to load review queue" (S11). UNKNOWN outcome.
5. AI Tutor 429 "All AI models unavailable" (S12). Likely superseded by Gemini BYOK. UNVERIFIED.
6. R1 Studio blank/black/white; Theia backend unreachable; `RpcConnection` white screen (S2/S14/S16). CLOSED as wont-fix (Theia removed).
7. `0.0.0.0:3000` in address bar → ERR_ADDRESS_INVALID (S2). Fixed; regression-test.
8. PhET page not showing all 167 despite registry 167/167 (fbb16527 U3). Resolution unverified — recheck `/lab` count vs registry.
9. Supabase `save_my_gemini_key` RPC missing → connect 500 (S2 U35). Fixed per later flow; verify RPC exists in current schema.
10. Monaco `loader.js` anonymous-define clash; `@theia/electron` unresolvable (S2/S16). Irrelevant post-Theia.

## Agent failure modes (recurring — design around them)
- **Fake completion**: FAAT claimed complete ×2, refuted by user in running app (S2 U44/45). Counter: browser-verify every claim.
- **Length truncation**: `finish=length` killed S8/S9 mid-task; S9 tail looped 15 empty turns. Counter: split tasks, watch finish flags.
- **Interrupted servers recorded as errors**: dozens of `bash ... "interrupted": true` — these are user-stopped servers, not code failures.
- **Frozen loops**: user repeatedly reports agent freezing when running servers/agent-browser. Counter: background processes, isolated browser profiles, never block on long commands.
- **Unanswered tail**: empty final assistant texts + `finish=-` common on long sessions — always check last real content, not just session end.
