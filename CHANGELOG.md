# Changelog

## 2.2.8 - Public presentation links no longer require authentication

### Fixed

- **A valid public presentation link now opens for an anonymous visitor, including in Chrome Incognito / Private Browsing.** The redirect came from the client-side Welcome gate: `AppShell` wraps every page in `<WelcomeGate>`, and before this change the gate sent *every* visitor without a session to `/auth/login` — including visitors holding a share link.
  - `AppShell` now renders the two public presentation share routes as standalone pages (`/presentation/share/<token>` and `/s/<token>`): no sidebar, no header, no floating AI/note triggers, no chat provider, and no Welcome gate around the viewer.
  - `WelcomeGate` now allows those routes through without asking for a session (the `AppShell` branch and the gate agree).
  - The middleware now explicitly exempts the public share routes, so no future change to the gated prefixes can lock a shared deck behind a sign-in page.
- **The legacy `/s/<token>` short link works anonymously too** (it now also hands an anonymous visitor back to the canonical route).
- **The Welcome now hands the learner back to where they were going.** The middleware keeps the requested destination as `?next=` when it bounces a learner into `/welcome`, and the Welcome Experience returns there on completion. The value is accepted only as a same-origin path, so it cannot be used as an open redirect.

### Security

- Public share routes are anonymous by design and nothing else changes: authentication is still required for the Studio, the dashboard and private presentations; owner share-link mutations are still 401 for anonymous callers; the RLS policies are unchanged; and the public viewer exposes no owner identity, no Studio UI and no editing controls.

### Tests

- `src/lib/presentations/public-route.test.ts` — the public-path predicate never widens onto neighbouring paths (`/settings`, `/studio`, …).
- `src/components/r1/WelcomeGate.public-share.test.tsx` — the gate allows anonymous visitors on the share routes and still gates `/dashboard`.
- `src/components/layout/AppShell.public-share.test.tsx` — the share routes render without the authenticated workspace chrome, private routes keep it.
- `src/app/presentation/share/[token]/page.test.tsx` — the page renders the viewer for a valid token and the unavailable state otherwise.
- `src/app/api/shared/[token]/route.test.ts` — token-scoped responses are never cached.

## 2.2.7 - Welcome Experience access repair

### Fixed

- **The Welcome Experience was broken by a grant regression.** `20261110000001` (the self-scoped welcome read RPC) ended with `REVOKE SELECT ON TABLE public.profiles FROM anon, authenticated`. In PostgreSQL a table-level REVOKE also strips the column-level SELECT grants recorded for the same columns - and `20260815000004` had deliberately granted exactly such a whitelist (`id, display_name, username, bio, avatar_url, gender, flowers_count, xp_total, current_level, is_active, is_verified, declared_stage, declared_stage_at, r1_onboarded, r1_onboarded_at, updated_at`). The whitelist was therefore wiped while the table-level SELECT stayed revoked, and every client read of `profiles` answered **403 "permission denied for table profiles"**: the social profile reads, the chat author map, `/api/r1/me` (so the Welcome page could not recognise a returning learner) and the mandatory Welcome gate in the middleware.
- **The profile write failed the same way.** `syncProfileToDb` used `.update(writable, { count: 'exact' })`, and PostgREST answers a count with `SELECT count(*)`, which a column-level grant cannot satisfy - the update failed with "permission denied for table profiles", and the unique-username retry failed with it.
- **The Welcome now hands the learner back to where they were going.** The middleware keeps the requested destination as `?next=` when it bounces a learner into `/welcome`, and the Welcome Experience returns there on completion instead of always landing on the dashboard. The `next` value is accepted only as a same-origin path, so it cannot be used as an open redirect.

### Added

- `public.update_my_profile(...)` - a self-scoped `SECURITY DEFINER` write RPC. It can only touch the caller's own row (`auth.uid()`) and only the four ordinary profile columns, so the integrity columns (`r1_onboarded`, `r1_onboarded_at`, `is_verified`, `xp_total`, ...) stay unreachable from the browser and the mandatory Welcome gate cannot be bypassed with a forged payload. `syncProfileToDb` now uses it.

### Security

- The table-level SELECT on `public.profiles` stays revoked, and so do the PII / welcome columns (`first_name`, `last_name`, `education_level`, `education_specialization`, `academic_year`, `welcome_assessment`). Only the 20260815000004 whitelist is readable, so `SELECT *` over the table remains impossible for a client role.
- Verified live against the database: the whitelist columns are readable, `email` is not, `update_my_profile` only writes the caller's own row, and a NULL argument leaves a field untouched.

### Migrations

- `20261110000003_profile_self_service_access.sql` - the self-scoped write RPC.
- `20261110000004_profile_select_whitelist.sql` - restores the column-level SELECT whitelist. The table-level REVOKE has to run **first**: in PostgreSQL it also strips the column grants, so the two statements in the wrong order cancel each other out.
- `20261110000005_update_my_profile_null_safety.sql` - a NULL argument now means "leave this field alone" instead of overwriting the username with a generated one.

## 2.2.6 - Public presentation sharing

### Added

- **Public presentation sharing.** An owner publishes a deck to the open web from the Studio's Share dialog: generate a unique link, copy it, pick the link role (view / comment / edit), disable public access, revoke a published link, or rotate it into a brand-new one. A link holder opens `/presentation/share/<token>` in any browser - no account, no login, no dashboard, no Studio.
- **Hashed, revocable share tokens** (`src/lib/presentations/share-token-server.ts`): a 32-byte (256-bit) base64url secret stored as an HMAC-SHA256 lookup key plus an AES-256-GCM envelope, so the owner can still read back a link they already published while the plaintext never touches the database.
- **`presentation_shares` table** (`supabase/migrations/20261110000000_presentation_public_shares.sql`): one row per published link, a UNIQUE token hash and a partial UNIQUE index guaranteeing at most ONE live link per presentation. RLS is enabled and every policy is owner-only (`p.creator_id = auth.uid()`); the `anon` role holds no privileges on the table at all. Applied to `R1-school` (production) and verified against the live database - table, columns, constraints, indexes, policies, grants, trigger, uniqueness and one-active-link invariants all confirmed.
- **Dedicated public viewer** (`src/features/presentations/PublicPresentationViewer.tsx`): canvas, previous/next, slide counter, progress bar, fullscreen, keyboard navigation (arrows, Space, PageUp/PageDown, Home, End, F, Escape), responsive from phone to desktop, plus explicit loading and "link no longer available" states.
- **Share dialog** (`src/features/presentations/ShareDialog.tsx`): deck title, sharing status (Private / Public link enabled / Link revoked), copy-link, revoke and regenerate actions, with success and error feedback.
- `docs/PUBLIC_PRESENTATION_SHARING.md` and `supabase/verification/presentation_public_shares_verify.sql` (a read-only schema verification that never prints a secret).

### Changed

- **One renderer, one playback engine.** `PresentationStage.tsx` (the stage Present Mode already used) and `useDeckPlayback.ts` (its navigation lifecycle) were extracted, so the Studio's Present Mode and the public viewer draw and navigate through exactly the same code: the same element layer, the same authored slide source, the same entrance/emphasis/exit animations with their duration, delay, easing and order, and the same slide transitions.
- `/s/<token>` now redirects to the canonical `/presentation/share/<token>`; links published before the migration keep working.
- `robots.txt` disallows `/presentation/share/`, and both share routes are `noindex`.
- Token resolution is rate limited (`shared-read`).

### Fixed

- The share secret was stored **in plaintext** inside `presentations.document.sharing.token`, so a database dump exposed every live link.
- **Revoking a link did not revoke it.** Switching visibility to Private kept the secret in the document, so switching it back on silently re-published the OLD link. The secret is now dropped from the document and the share row is marked `revoked`; a revoked link is never reissued.
- The Share button opened a side panel with no status and no revoke action; it now opens a real dialog.

### Security

- Public payloads never carry the secret, its hash, the share row id or the owner identity (`publicDocument`).
- The owner share API is scoped by `creator_id = auth.uid()`: anonymous callers get 401, non-owners get 404 (no existence leak, no IDOR).
- Public reads are resolved server-side with the service role after the token has been validated. No anonymous RLS policy was added and no existing policy was weakened.

### Also in this release

- Concurrent presentation writes: a canonical version registry (`src/lib/presentations/canonical-version.ts`) and a three-way document merge (`src/lib/presentations/merge.ts`), so a refused compare-and-swap save reconciles instead of dropping edits.
- A `update_theme` presentation op, a self-scoped welcome-profile read RPC, and least-privilege hardening for the R1 file/zoom tables.

## 2.2.5 - Presentation creative direction & repair recovery

### Added

- Creative Director stage (`src/lib/presentations/agent/creative-direction.ts`): one deck-level model leg before generation that decides audience, purpose, language, narrative arc, tone, design language, palette (2–6 colours with jobs), type pairing, shape vocabulary, image strategy, motion/transition strategy, layout variety and per-slide visualConcept/composition/layoutClass. Strict zod schemas separate from `DesignPlanSchema`; deterministic fallback from the brief when the leg fails or budget is gone; `checkDeckVariety` enforces variety after generation. It enriches the brief but never invents facts — missing evidence is flagged, not manufactured.
- Vision repair recovery flow (`src/features/presentations/vision-repair-recovery.ts`): bounded, IO-injected recovery from the 409 compare-and-swap conflict when AI visual repair overlaps with user edits/autosave. Stale output is discarded, never merged; unsaved edits to the target slide are never overwritten; retries bounded (`maxAttempts` clamped to [1, 5], default 2); never throws — IO failures surface as an `error` result. Terminal reasons: `repaired`, `resolved-elsewhere`, `slide-removed`, `invalidated`, `retry-limit`, `not-repairable`, `error`.
- Per-class repair guidance keyed off measured findings (clipping / contrast / density) so the redraw prompt gives a remedy per defect class instead of raw findings.
- `src/lib/presentations/stage-baseline.ts` and render-inspection/quality coverage for design-mode decks whose content lives in `slide.source` (previously invisible to the composition gate).

### Fixed

- Composition gate (`analyzeVisualQuality`) measured only native `slide.elements`; design-mode decks keep everything in `slide.source`, so their scores were all 0. The gate now accounts for authored scenes.
- "Visually empty but technically valid" slides (huge prose, no type scale, no composition) passed as non-defects; they are now real defects in the repair loop.
- Editor / filmstrip / Present / HTML export each invented their own base styles — inherited ink and display font now agree everywhere (`SlideCanvas`, `SlideNavigator`, `ScaledSlide`, `SourceEditor`, `PresentationMode`, `export-html`), fixing blank-looking authored scenes in the editor.
- Cancelled request before the model leg started was reported as timeout (504) instead of cancelled (499).

### Also in this release

- Render-verification screenshot refresh and `R1_PRESENTATION_CREATIVE_DIRECTION_REPORT.md` / `R1_PRESENTATION_REPAIR_RECOVERY_REPORT.md` documenting root causes and fixes.

## 1.76.8 — SEO foundation

### Added

- Production origin single source of truth (`src/lib/site-config.ts`): `SITE_URL` (from build-time `NEXT_PUBLIC_APP_URL`, falling back to the verified `https://r1-univercity.vercel.app/`), site name/title/description, OG image path, and `openGraphFor`/`twitterFor` helpers.
- `src/app/sitemap.ts` — sitemap with the only genuinely public canonical pages: `/` and `/portfolio` (no synthetic `lastModified`/priority).
- `src/app/robots.ts` — robots.txt allowing public surface, disallowing `/api/`, `/auth/`, `/s/`, and pointing to the sitemap.
- `noindex` armor: `src/app/auth/layout.tsx` and `src/app/s/[token]/layout.tsx` wrappers, plus `robots: { index: false }` in the five middleware-guarded route-group layouts (`(app)`, `(workspace)`, `(studio)`, `(welcome)`, `(lab)`).
- Root-level Organization + WebSite JSON-LD (`@graph`, factual fields only) and site-level Open Graph / Twitter metadata with `metadataBase`.

### Improved

- Root layout metadata: `metadataBase`, default title/description, application name, Twitter card — keeping the existing Google site-verification token and icons.
- Homepage and `/portfolio` metadata: explicit self-canonicals, complete OG/Twitter tags; the portfolio page keeps its original title/description copy.
- Landing heading semantics: the dual-viewport landing previously served two identical `<h1>` tags (both stage copies stay mounted). The desktop copy now renders the same headline as a styled element with `role="heading" aria-level="1"` (`src/components/landing/stage-variant.ts`), leaving exactly one real `<h1>` for crawlers while preserving screen-reader heading structure. No visual change.

## 1.1.1 — R1Tube Studio

### Added — R1Tube Studio (`/teacher/r1tube`)

YouTube Studio–style creator platform for teachers, branded for R1 University:

- **Dashboard** — subscriber/video/view stats, content status histogram, 28-day views chart, recent and top videos, latest comments.
- **Content** — status tabs with counts, search, media/access filters, sorting, pagination, bulk submit/delete, per-video edit with dirty-state guard.
- **Upload** — local file upload (client validation, duration probe, real progress, cancel) or YouTube import; drafts created then file attached.
- **Analytics** — 7/28/90/365-day ranges with previous-window deltas, views chart, per-video breakdown, qualification and earnings notes.
- **Comments** — moderation feed with search, sort, video deep-link filter, pagination, and delete.
- **Playlists** — create/edit/delete, add and remove videos, manual reorder.
- **Channel** — tagline, banner upload, up to six links, comment toggle, live preview.
- **Settings** — account and roles, moderation/data info, partner status, earnings ledger with recompute.

Supporting work:

- New API routes under `/api/r1tube/studio/*`, plus video PATCH, upload, submit, and comment moderation routes.
- Schema migration `20261011000002_r1tube_studio.sql`: `r1tube_channel_settings`, `r1tube_playlists`, `r1tube_playlist_items`, playlist and analytics RPCs, indexes (applied to remote project).
- Studio server helpers (`src/lib/r1tube/studio.ts`), validation schemas, and shared components (`StudioShell`, `MetricCard`, `ViewsChart`, `StatusBadge`).
- Full English, French, and Arabic localization for all Studio strings (`r1studio.*`), enforced by i18n parity tests.

### Fixed

- **Paid access entitlement** (`src/lib/plans/entitlements.ts`): access stays valid for the whole paid period and ends at expiry, instead of being cut off immediately after the latest invoice; regression tests added.
- Studio engagement tests updated to the new entitlement helper without widening production types.

### Also in this release

- Presentation IDE improvements (autosave, coding drafts, search, agent execution budget) and AI per-feature model selection, carried from the working tree alongside the Studio work.
