# Architecture History

## A-01 Custom physics engine → PhET → native R1 labs
WAS: custom engine + capability registry + AI World Builder (`/api/lab/generate`). → PhET migration ordered (08-13). NOW: native R1 labs (`src/lib/labs/*`, `/lab/circuits|/cad|/destruction|/sim/[simId]`), PhET as content/library layer (167 catalog). Do NOT reintroduce a custom physics engine; do NOT treat PhET as the app shell. [STRONGLY SUPPORTED]

## A-02 Custom IDE → Theia 1.55 → REMOVED → OpenCode-based RStudio
Homemade IDE → Eclipse Theia (`r1-studio/browser-app`, `C:\r1-studio-real`, orchestrator spawn on :3001) → user-verified broken twice → full removal ordered 09-09 → RStudio on OpenCode engine. Do NOT bring back Theia/VSIA/iframes. [CONFIRMED]

## A-03 OpenRouter → Gemini (user BYOK) + OpenCode Zen (Work)
AI Tutor/Work: OpenRouter removed; Gemini via user's own key (Supabase `save_my_gemini_key`/`read_my_gemini_key` RPCs); Work Assistance uses user's OpenCode Zen key directly, no local daemon, no `@opencode-ai/sdk`, fail-closed verification. Backend-owned keys must NOT reappear. [CONFIRMED]

## A-04 Custom server + orchestrator
`server.mjs` + `scripts/r1-orchestrator.mjs` (dev/prod, Theia spawn legacy, crash honesty). Both currently UNCOMMITTED-modified — re-verify before trusting. [CONFIRMED]

## A-05 Auth/onboarding gates
Supabase auth + Welcome Experience + `connect-ai` Gemini-key onboarding gate `/welcome`+`/connect-ai` before `/dashboard /lab /lessons /tower`. WelcomeGate + welcome-status route currently uncommitted-modified. [STRONGLY SUPPORTED]

## A-06 Plans/entitlements + Tower content
Official Plans FREE/MAX/X-MAX/ULTRA MAX + trial + entitlements (git 1.0.2); Infinite Tower 7 faculties × floors 1–240 + 1000, deterministic seeds, server-side anti-cheat/anti-repetition. [CONFIRMED via session tail + git]
