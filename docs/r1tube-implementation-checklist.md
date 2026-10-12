# R1Tube implementation checklist

Status legend: `[x]` done and verified · `[~]` done with a documented limitation · `[ ]` not done.

## 1. Database & schema

- [x] Migration `20261010000001_r1tube.sql` — 8 tables (`r1tube_videos`, `r1tube_purchases`, `r1tube_view_events`, `r1tube_subscriptions`, `r1tube_reward_policies`, `r1tube_creator_eligibility`, `r1tube_earnings`, `r1tube_moderation_events`)
- [x] CHECK constraints: price band 100–1000 cents (1–10 MAD), media mutual-exclusivity (hosted XOR external), rejection reason required when rejected, earnings `amount = views * rate / 1000`
- [x] Indexes: published discovery, review queue, owner+status, subject, level, purchase idempotency UNIQUE, view dedup UNIQUE (video, viewer, day)
- [x] RLS on every table; videos UPDATE is column-limited (metadata only — `status`, counters, review fields reachable only via SECURITY DEFINER RPCs)
- [x] `r1tube-media` private, policy-free bucket (100 MB, mp4/webm/mov + jpeg/png/webp)
- [x] updated_at triggers + reward-policy overlap trigger
- [x] RPCs: `submit_video`, `moderate_video`, `remove_video`, `record_view`, `partner_status`, `request_partner_review`, `recompute_earnings`, `set_earnings_status`; service-role-only `complete/fail/refund_purchase`
- [x] Seed reward policy: 500 cents / 1,000 views (5 MAD), effective 2026-10-10
- [x] Applied to the linked cloud project (`db push`); verified: 8 tables, bucket, seed row live
- [x] Migration `20261010000002_r1tube_view_threshold_cap.sql` — corrective: adds the documented 60 s cap to `r1tube_record_view` (code/DB parity); applied and verified via `pg_get_functiondef`
- [ ] (Pre-existing, unrelated) `20261004000001_promotions.sql` trips the migration linter's parenthesis counter (false positive on an already-applied file)

## 2. Core libraries (`src/lib/r1tube/`)

- [x] `types.ts` — row + API projections
- [x] `constants.ts` — price band, 100 MB / 5 MB ceilings, thresholds, qualification constants
- [x] `validation.ts` — zod schemas mirroring the DB CHECKs
- [x] `qualification.ts` — `LEAST(GREATEST(10s, 25%), 60s, duration)` (unit-tested; fixed a missing 60 s cap found by tests)
- [x] `earnings.ts` — exact-integer `views * rate / 1000`, calendar-month periods, strict `> 50,000` / `>= 5,000,000` thresholds
- [x] `external-video.ts` — https-only host allowlist, 11-char id regex, built (never stored raw) embed URLs, oEmbed verification with timeout + redirect re-check (no SSRF)
- [x] `media.ts` — magic-byte container sniffing (ftyp/EBML), uuid-keyed object paths (path-traversal guard)
- [x] `access.ts` — owner/admin → purchase → plan-rank verdict logic
- [x] `purchases.ts` — provider abstraction; **no provider configured** → `getPaymentProvider() === null`
- [x] `server.ts` — viewer context, access resolution against real plan + purchase rows, signed-URL minting, projections
- [x] Tests: 77 passing across 8 files (qualification, earnings, external-video, media, access, validation, projections, purchases)

## 3. API routes (`src/app/api/`)

- [x] `r1tube/videos` — GET discovery (filters, sort, pagination), POST create draft (teacher)
- [x] `r1tube/videos/[id]` — GET detail (+access verdict), PATCH metadata, DELETE (409 when financial history exists)
- [x] `r1tube/videos/[id]/upload` — multipart, sniffed, service-role write to the private bucket
- [x] `r1tube/videos/[id]/playback` — signed URL (15 min) / built embed URL after entitlement check; 402 when locked
- [x] `r1tube/videos/[id]/submit` — RPC-driven draft→pending (teachers can never self-publish)
- [x] `r1tube/videos/[id]/purchase` — **503 `payment_provider_not_configured`**; no pending row, no entitlement, no simulated success
- [x] `r1tube/videos/[id]/view` — server-side qualification + dedup + entitlement pre-check
- [x] `r1tube/import` — validated YouTube import with per-teacher dedupe
- [x] `r1tube/studio/videos`, `r1tube/studio/earnings` (+ recompute of closed months only)
- [x] `r1tube/channels/[id]/subscribe` — GET state / POST toggle; self-subscription blocked
- [x] `admin/r1tube/moderation` — queue + RPC actions + audit trail
- [x] `admin/r1tube/policy` — effective-dated rate windows (no in-place edits; overlap → 409)
- [x] `admin/r1tube/earnings` — ledger + approve/pay/void via RPC
- [x] Every route: `originGuard`, `rateLimit`, `requireAuth`/`requireAnyRole`/`requireAdmin`, runtime `nodejs`

## 4. UI

- [x] `/r1tube` — discovery (search, subject/level filters, sort, price/lock badges)
- [x] `/r1tube/[id]` — player (signed-URL video / privacy-enhanced iframe), locked panel (buy → 503 note, upgrade), subscribe, view reporting
- [x] `/teacher/r1tube` — Studio: create (price 1–10 MAD), upload, YouTube import, submit, status ledger, rejection reasons, earnings table, partner panel
- [x] Admin dashboard → new **R1Tube** tab (`AdminR1Tube`): moderation queue with reason field, reward policy editor, payout ledger
- [x] Nav: student `R1Tube` (`/r1tube`), faculty `Studio` (`/teacher/r1tube`), role-gated
- [x] i18n: 112 new keys in en/fr/ar (typed catalogues; 4 legitimately-identical keys allowlisted in `i18n.test.ts`)

## 5. Verification

- [x] `npx tsc --noEmit` — 0 errors
- [x] `npx vitest run` — full suite green (2027 tests / 192 files, incl. 77 new r1tube tests)
- [x] `npm run lint` — exit 0 (only pre-existing warnings elsewhere)
- [x] `npm run build` — green; `/r1tube`, `/r1tube/[id]`, `/teacher/r1tube` all present
- [x] Live DB verification (tables, bucket, seed policy, corrected RPC body)

## 6. Honest limitations (documented, not hidden)

- [~] **Duration is teacher-supplied** — no transcoding stage reads the real container duration; the 10 s floor + dedup keep this ungameable for short clips
- [~] **No payment provider** — purchase endpoint returns 503; wiring a provider means implementing `PaymentProvider` + a webhook calling the service-role purchase RPCs
- [~] **No automated browser QA run** for R1Tube surfaces yet — see `docs/testing/r1tube-qa.md` for the manual script
- [~] **Earnings void is the only correction path** — ledger rows are never hard-deleted (audit integrity)
- [~] Legacy `public.videos` (Firebase-shaped, dead) intentionally untouched
