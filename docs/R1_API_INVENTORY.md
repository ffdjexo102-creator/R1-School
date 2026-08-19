# R1 School — API Inventory & Rate-Limiting Map

Companion to `R1_SECURITY_AUDIT.md` (finding ME-05 / ME-15). Documents every
Next.js API route, its authorization model, and its rate-limit posture.
**Authorization note:** each route is independently guarded server-side
(`requireAuth` / `requireAdmin` / `requireAnyRole` / inline `getUser()`) —
the middleware matcher deliberately excludes `/api` so no route inherits a
silent default.

## Inventory

| Route | Method | Auth | Data source | Rate limited |
|---|---|---|---|---|
| `/api/ai/chat` | POST | `requireAuth` + welcome gate | OpenRouter (BYO-key proxy) | ✅ `ai-chat` 12/min |
| `/api/ai/test-key` | POST | `requireAdmin` | OpenRouter key check | — |
| `/api/ai-tutor/capabilities` | GET | **none** (public schema probe) | static | — |
| `/api/quiz/complete` | POST | `getUser()` | `award_xp` RPC | ✅ `quiz-complete` 20/min |
| `/api/lessons` | POST | `getUser()` | lessons | — |
| `/api/lessons/part` | POST | `getUser()` | lessons | — |
| `/api/lessons/blueprint` | POST | `getUser()` | lessons | — |
| `/api/admin/users` | POST | `requireAdmin` | RPC | — |
| `/api/admin/roles` | GET/POST/DELETE | `requireAdmin` | RPC | ✅ `admin-roles-write` 30/min |
| `/api/r1/assessment` | POST | `getUser()` | R1 engine | — |
| `/api/r1/assessment/submit` | POST | `getUser()` | grading + placement | ✅ `assessment-submit` 15/min |
| `/api/r1/assessments` | GET/POST | `getUser()` | R1 engine | — |
| `/api/r1/assessments/submit` | POST | `getUser()` | R1 engine | — |
| `/api/r1/progress` | POST | `getUser()` | progression | — |
| `/api/r1/progression` | GET | `getUser()` | progression | — |
| `/api/r1/me` | GET | `getUser()` | profile | — |
| `/api/r1/domains` | GET | `getUser()` | domains | — |
| `/api/r1/domains/[slug]` | GET | `getUser()` | domain | — |
| `/api/r1/declared-stage` | POST | `getUser()` | stage | — |
| `/api/r1/review` | GET/POST | `requireAnyRole` staff | review queue | — |

## Limiter design

`src/lib/rate-limit.ts` — in-process sliding window keyed by
`namespace:userId` (falls back to remote IP when unauthenticated). Buckets
auto-expire after 10 min idle. 429 responses carry `Retry-After`.

**Limits applied (per user per window):**
- `ai-chat`: 12 / 60s — paid OpenRouter inference must be bounded (ME-15 quota abuse)
- `quiz-complete`: 20 / 60s — XP endpoint defense-in-depth (idempotency is the primary control)
- `assessment-submit`: 15 / 60s — grading/placement pipeline flood protection
- `admin-roles-write`: 30 / 60s — privilege-mutation brute-force bound

**Scalability note:** the in-memory map is correct for the single-instance
deployment this project targets. For serverless/multi-instance deployments it
must be swapped for a shared store (Upstash/Redis); the helper's interface is
unchanged by that swap.
