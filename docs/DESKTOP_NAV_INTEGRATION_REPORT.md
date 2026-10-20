# Desktop Navigation & Feature Integration — Engineering Report

Scope: reorganize the desktop sidebar to exactly seven entries and wire the
Features A–G into existing pages. Desktop only — the mobile navigation contract
(`MobileRadialNav`, `RADIAL_PRIMARY_IDS = 6`, bottom bar, "More" sheet, Quick
Switcher) is untouched. No new routes, no new pipelines, no new pipelines' data;
every integration reuses the existing implementation behind its existing route.

Verification: `npm run lint` (no new issues), `npm run typecheck` (clean),
`npm test` — 817/817, full `vitest run` — 2157/2157 (204 files), `npm run build`
(success, integrity-verified).

## 1. Sidebar (seven entries)

The navigation registry `src/lib/navigation.ts` stays a single source of truth
shared by desktop and mobile. The desktop surface now renders a flat,
desktop-specific slice of it:

- `DESKTOP_SIDEBAR_IDS` — the spec's seven entries, in order:
  `community, lessons, ai-tutor, presentations, profile, dashboard, settings`.
- `desktopSidebarItems(roles)` — that list filtered through the same
  `isNavItemAllowed` role gate every other nav surface uses.
- `NavItem.desktopLabelKey` — an optional desktop-only label override. The
  desktop sidebar shows the spec's full feature names while the phone bar keeps
  its short labels: "Lessons Generator" (`nav.lessonsGenerator`) vs "Lessons",
  "AI Assist Chat" (`nav.aiAssistChat`) vs "Study Assistant",
  "Presentation Generator" (`nav.presentationGenerator`) vs "Presentation
  Studio". `Sidebar.tsx` resolves `desktopLabelKey ?? labelKey`.

What left the sidebar (desktop): Course Generator, Simulation Library (+ three
labs), R1Tube (student), Progress, Plans, Teacher Dashboard, Admin Panel,
R1Tube Studio (Chat has since been restored — see the addendum below). Each
keeps its registry entry, so mobile keeps rendering the
rounded surface set it has always had; desktop reachability moves to in-page
integrations (below). The registry, `NAV_SECTIONS`, `visibleSections`,
`MOBILE_PRIMARY_IDS`, `MOBILE_PRIMARY` and `activeNavHref` are unchanged —
`Sidebar.tsx` alone switched entry list (flat `<nav>`, no section headings).

Dashboard entry: visible to every authenticated role and pointing at the
personal `/dashboard`. Staff dashboards are deliberately NOT sidebar rows;
they are reachable via Settings (Integration E). The routes stay guarded
server-side by `src/middleware.ts` + RBAC — the sidebar cannot leak, and a
typed URL cannot bypass the guard.

Masthead/footer unchanged (brand link, user footer).

New tests in `src/lib/navigation.test.ts` pin the desktop contract: exactly
seven entries in order, role-filtered flat list, desktop label keys resolving in
the catalogue, and every dropped route still present in the registry for mobile.

## 2. Integrations

**A — Course Generator from Lessons.** `src/app/(app)/lessons/page.tsx`:
the masthead `action` slot gained an outline button "Open Course Generator"
(`/courses`), using the same pattern as the dashboard's "View profile" action.
Desktop-first (`hidden sm:inline-flex`). New i18n key `lessons.openCourses`
(en/fr/ar).

**B — Lessons Generator from AI Assist Chat.** `TutorConversationPanel` gained
an optional `headerSlot`, rendered under the "New chat" button on the desktop
header only — the mobile drawer layout is untouched. The ai-tutor page passes a
quiet link "Open Lessons Generator" (`/lessons`), reusing the page's lesson
context mechanics unchanged. The page now wires `useI18n()`; the new copy keys
through the catalogue (`aiTutor.openLessons`). Pre-existing hardcoded strings in
that file/panel were left as-is (out of scope).

**C — R1 Q / Shorts in Community.** Two desktop-only buttons (`hidden md:*`)
in the Community masthead action row:

- "R1 Q" → activates the feed filtered to **question** posts. The codebase has
  no separate "R1 Q" product; the Q surface IS the community question feed
  (`PostType = 'question'`, existing filter chip "Questions").
- "Shorts" → links to `/r1tube`. There is **no Shorts feature and no
  short/long content kind** anywhere in R1Tube (`media_kind` is only
  `hosted | external`; the only "shorts" reference is YouTube URL parsing for
  embeds). The button is documented, honest discoverability for the video
  platform — no feature was invented, and the R1 Q vs Shorts ambiguity is
  recorded here per spec.

New keys `community.r1q`, `community.shorts` (en/fr/ar; fr kept identical for
the brand/format names and added to the i18n allowlist with justification).

**D — R1Tube Studio inside the Teacher Dashboard.** `TeacherDashboard` gained a
fourth tab "Studio" (`nav.r1tubeStudio`): a primary "Open Studio" CTA plus a
"Create video" shortcut and a tile grid to the Studio's own sections
(Content, Playlists, Comments, Analytics, Channel, Settings). Every link goes
to the existing `/teacher/r1tube/*` implementation — nothing was duplicated.
New key `teacher.openStudio` (en/fr/ar).

**E — Role-based dashboards in Settings.**
`src/features/settings/DashboardsSection.tsx` (new) renders the dashboard links
the account's roles allow: `/dashboard` always; `/teacher` for
teacher/admin; `/admin` for admin. Which tiles render is derived from the
navigation registry's own `allowed` gates (`isNavItemAllowed`) — no second role
table — and the routes remain server-guarded (middleware + `guard-server`),
which the audit asserts independently. `SettingsNav.tsx` gained a
`dashboards` section id and `settingsSectionsFor(roles)`; the settings page
renders tabs/panels from the role-aware list, validates the `#hash` deep-link
against that list (re-checked when roles resolve), and falls back safely if a
stored section is no longer visible. New keys `settings.nav.dashboards`,
`settings.dashboards.lede` (en/fr/ar).

**F — Progress in Profile.** The Profile masthead action row gained an outline
"Progress" button (`/gamification`) next to "Edit Profile", reusing the
existing `nav.progress` label and the registry's `Award` icon. No key changes.

**G — Presentation Generator reliability.** Review of the agent route, design
parsing and custom-code formatting. The pipeline was already deeply hardened
(origin guard, rate limit, per-presentation advisory lock + version-fenced
commit, execution budget with abort signals, bounded refine loops,
sanitize-before-store, "a heuristic never takes a slide away" commit policy).
Two real defects found and fixed — no performance claims made or needed:

1. `src/lib/presentations/custom-code.ts` — authored CSS is embedded inside a
   `<style>` element by every container (Studio views, present mode, sandbox
   document, export). A literal `</style` sequence in authored CSS would close
   that element early and inject the remainder as markup. The canonical CSS
   sanitizer now neutralizes the terminator with a CSS hex escape
   (`</style` → `\3c /style`) that parses back to the exact same characters, so
   rendering is unchanged, the written value stays canonical/idempotent, and
   every injection site is covered by the one sanitizer.
2. `src/app/api/presentations/agent/route.ts` — the `discuss` branch re-parsed
   the boundary envelope *outside* its `try`, so a parse failure there would
   escape as an unhandled 500 instead of the intended 502
   ("invalid agent response"). The re-parse now sits inside the same `try`,
   mapping to the existing 502 path.

## 3. i18n

All new labels are keys added to **all three** catalogues (en/fr/ar) and obey
the parity tests (no missing keys, no extras, no blanks, real Arabic script,
interpolation preserved, French values differ from English except documented
allowlist entries — `community.r1q`, `community.shorts` added with
justification, mirroring the existing `nav.r1tube` brand rule).

## 4. Audit updates (`scripts/run-e2e-audit.js`)

The audit had five stale assertions that failed at HEAD before this task (each
verified against `git show HEAD:` — none of the audited strings existed in the
current files):

- Two encoded the pre-registry Sidebar implementation (`href: '/teacher'`,
  `staffNavigation.filter`) — the sidebar has rendered from the registry since
  the drift-fix refactor. Updated to the new spec contract: the desktop
  sidebar renders the seven-entry registry with **no** staff rows, the
  `DESKTOP_SIDEBAR_IDS` list contains exactly the seven ids in order, and the
  Settings Dashboards section gates staff links through the same registry role
  rule.
- "Student dashboard empty states" grepped resolved English copy; the page
  routes copy through the catalogue. Now asserts the keys
  (`dashboard.noLessonsYet` / `dashboard.noProjectsYet`).
- "Teacher XP never editable" expected the literal `not editable`; the
  comment (and behavior — `evaluationXp`, no XP setter) has said
  `never editable`. Assertion aligned with the code.
- The preset-independence walk scanned co-located test files, so
  `agent/route.test.ts`'s design fixture (`informationDensity: 'low'`) tripped
  the `'low'` preset check. Test files are now skipped — the check's intent
  (server routes never depend on UI presets) is unchanged and still enforced
  on every route file.

## 5. Notes / limitations

- Desktop routes that left the sidebar but are not covered by an in-page
  integration — Simulation Library (and its labs), Plans, and Chat — are no
  longer reachable from desktop chrome; they remain fully reachable on mobile
  (bar/More sheet/Quick Switcher) and by URL. The spec fixes the sidebar at
  seven entries and defines the in-page entry points above; if desktop
  discoverability for these three matters, that is a follow-up product
  decision that cannot use an eighth sidebar entry (per spec). Candidates the
  codebase already supports: dashboard quick-links cards.
- The collapsed 68px rail shows the same seven entries; the AI Tutor panel's
  collapsed state intentionally hides the Lessons link (user-chosen minimal
  surface).
- Pre-existing uncommitted changes across ~90 files (dashboards, r1tube
  clients, ai-tutor, settings sections, etc.) were preserved throughout; this
  task only added the changes listed above.

## Addendum — sidebar follow-up (Oct 2026): Chat restored, Settings pinned

Follow-up product decision, supersedes parts of the seven-entry spec above:

- **Chat is a desktop sidebar entry again.** Inspection confirmed `/chat`
  (people-to-people messaging: contacts, rooms, media) and `/ai-tutor` (the AI
  study assistant) are separate routes and separate features, so there is no
  duplicate destination — Chat is its own row, placed right after Community.
  `DESKTOP_SIDEBAR_IDS` is now `community, chat, lessons, ai-tutor,
  presentations, profile, dashboard` (Settings is no longer a member of that
  list — see next point). The existing `/chat` route, `nav.chat` icon and
  labels are reused; no new i18n keys were needed.
- **Settings is pinned to the bottom** of the sidebar column, above the user
  footer and visually separated by a hairline, via the new registry exports
  `DESKTOP_SIDEBAR_PINNED_ID` / `desktopSidebarPinnedItem(roles)` (same role
  gate, same active-state logic, never duplicated in the primary list). It
  stays anchored on short screens (`shrink-0`) and works collapsed
  (centered tile + rail tooltip) and expanded.
- **Scrollbar removed from the sidebar**: `r1-scroll-none` is now applied to
  the expanded nav container too (it was rail-only). Scrolling is preserved
  for short screens — only the visible bar is gone.
- **Icons centered in their containers**: every icon renders in a fixed
  square slot with `flex items-center justify-center` (plus `aria-hidden`), so
  glyphs sit dead-center of their slot and all labels share the same x
  offset; in the collapsed rail the nav is now a `flex-col items-center`
  container so 44px tiles center exactly in the 68px rail (rail tooltips,
  sizes and interactive states unchanged). Mobile rendering is untouched.
- **Primary group vertically centered**: the Community / Chat / Lessons
  Generator / AI Assist Chat / Presentation Studio / Profile / Dashboard list
  is centered in the sidebar column (`margin: auto` on the nav inside a flex
  container — overflow-safe, so short screens still scroll from the top
  without clipping, unlike `justify-center`). Settings stays pinned at the
  bottom; the group keeps its contract order.

Verification for this addendum: `npx vitest run` — 2158/2158 (204 files),
`npm test` — 818/818, `npm run typecheck` clean, `npm run lint` (pre-existing
warnings only), `npm run build` success (integrity-verified).
