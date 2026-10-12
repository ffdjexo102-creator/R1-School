# R1Tube QA script

Manual verification script for the R1Tube / R1Tube Studio / admin-moderation
delivery. Accounts: use a **teacher** account for Studio, a **student** account
for the catalogue, an **admin** account for moderation. Run against the dev
server (`npm run dev`) with the linked Supabase project.

Mark each step `[x]` only after observing the stated result. Any deviation is a
bug — file it rather than working around it.

## A. Teacher — create, upload, submit

- [ ] Sign in as teacher → sidebar shows **Studio** (Faculty section); students do not see it
- [ ] Studio → **New video**: title ≥ 3 chars, subject, level, Access = Paid, price `5.00` MAD → created as **Draft**
- [ ] Price `0.50` (below band) rejected client- or server-side; price `15` rejected; `5.50` accepted (integer cents)
- [ ] Draft row offers **Attach media**: upload a real `.mp4` → processing becomes ready, duration stored
- [ ] Upload a `.txt` renamed to `.mp4` → rejected `upload_spoofed_content` (magic-byte sniff)
- [ ] Upload a >100 MB file → rejected `upload_too_large`
- [ ] **Import from YouTube**: paste a normal watch URL → draft created with provider title; paste `youtu.be/short` or an evil host → rejected
- [ ] Import the same URL twice → second attempt 409 `already_imported`
- [ ] **Submit for review** on a draft with media → status becomes **In review**; teacher cannot set status to Published anywhere in the UI
- [ ] Submit a draft with no media → 400 `no_media` with a friendly Studio hint

## B. Admin — moderation

- [ ] Admin dashboard → **R1Tube** tab shows the pending video in the queue with teacher name
- [ ] **Reject** without a reason → blocked (`rejection_reason_required`)
- [ ] **Reject** with reason → row moves out of the pending queue; teacher's Studio shows the rejection reason verbatim
- [ ] Teacher resubmits → appears in queue again
- [ ] **Approve** then **Publish** → video visible in student discovery
- [ ] Audit trail endpoint returns the approve/reject/publish events with actor and timestamps

## C. Student — catalogue, access, playback

- [ ] Student sidebar shows **R1Tube**; open it → published video listed with price badge; drafts/pending/rejected invisible
- [ ] Search, subject filter and sort (newest/popular/price) change the result set
- [ ] Open the paid video as a FREE-plan student → locked panel: **Buy for 5.00 MAD** + **Upgrade your plan**; no media element receives a URL (network tab: no storage request)
- [ ] Click Buy → note: *payments are not configured yet* (503 `payment_provider_not_configured`); no entitlement gained; no purchase row created
- [ ] Open a **free published** video → player loads via a signed URL (short-lived, from the API — not a public bucket URL)
- [ ] Watch past the qualification threshold → teacher's eligible-view counter increments by at most **1** for the day (refresh does not add more)
- [ ] Owner watching their own video → view not counted (`owner_view`)
- [ ] External (YouTube) video → privacy-enhanced `youtube-nocookie.com` iframe; never counted as an eligible hosted view
- [ ] **Subscribe** toggles to **Subscribed**; refresh keeps the state; subscribing to yourself is impossible

## D. Teacher — earnings & partner program

- [ ] Studio earnings section: empty-state until a closed month exists; **Recalculate last month** refuses open periods (`period_not_closed`)
- [ ] Partner panel shows live subscriber and eligible-view counters with the 50,001 / 5,000,000 thresholds
- [ ] A channel at 50,000 exactly → thresholds **not** met (strict greater-than); 50,001 + 5,000,000 → met

## E. Admin — reward policy & payouts

- [ ] R1Tube tab → policy editor: add rate 750 cents from a future date → appears in history
- [ ] Add a window overlapping an existing one → 409 `reward_policy_window_overlap`
- [ ] Existing closed-month earnings keep their original rate (rate is snapshotted at period start)
- [ ] Ledger: **Approve** on an open period → refused; on a closed period → status Approved; **Mark paid** → Paid; **Void** keeps the row (never deleted)

## F. Security spot-checks

- [ ] Direct `GET /storage/object/r1tube-media/...` without a signed URL → denied (bucket is private and policy-free)
- [ ] A copied signed playback URL stops working after its 15-minute TTL
- [ ] Student PATCHes `/api/r1tube/videos/[id]` on someone else's video → 403 `not_owner`
- [ ] Student POSTs `/api/admin/r1tube/moderation` → 403
- [ ] Teacher attempts `update({ status: 'published' })` via the browser client → fails (status not in the UPDATE column grant)
- [ ] `externalUrl` of `https://169.254.169.254/…` or `http://…` → rejected at parse time (allowlist + https-only)

## G. Localization & responsive

- [ ] Switch to FR and AR: every R1Tube/Studio/admin label translates; Arabic lays out RTL
- [ ] Discovery grid, Studio list and admin table usable at 360 px width

## Automated coverage (already green)

- `npx vitest run src/lib/r1tube` — 77 tests (qualification rule incl. 60 s cap, earnings integer math, thresholds, SSRF guards, container sniffing, price band, access verdicts, projection leak guards, no-provider purchase behaviour)
- Full suite: `npx vitest run` — 2027 tests / 192 files
- `npm run typecheck` / `npx tsc --noEmit` — 0 errors
- `npm run lint` — 0 errors
- `npm run build` — green
