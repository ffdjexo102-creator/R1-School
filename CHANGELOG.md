# Changelog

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
