# Phase 9 — Mobile Experience Overhaul

**Date:** 18 October 2026
**Scope:** R1 University phone shell, navigation, Chat, AI Assistance, page
integrations and responsive behavior.
**Status:** Implementation complete. Source checks and a 93-check browser QA run
are green. No commits were made; all changes remain in the working tree.

---

## A. Outcome

The phone experience now has **one primary navigation surface**: a persistent,
icon-only, five-item bottom bar (Community · AI Assistance · Chat · Presentation
Studio · Profile). It is context-aware, safe-area aware, never overlays page
content, and never appears on desktop. The radial nav and the old "More" sheet
were retired without losing the Quick Switcher: search now lives in a dedicated
sheet opened from the mobile header and is deliberately **not** a sixth tab.

The two full-screen conversation surfaces were rebuilt for phones:

- **Chat** has two explicit states on the same route — list and thread. Opening
  a room hides the bar, fills the width, slides in horizontally and gives the
  composer the bottom edge; Back reverses the motion and restores the bar.
- **AI Assistance** is a focused full-screen surface with its own Back button.
  Model, persona, power mode and API-key controls live behind a dedicated tools
  toggle, so the default composer is just the field and Send.

R1Tube, the Lessons Generator, the Course Generator, Progress, R1 Studio and the
role-gated dashboards are all reachable inside the new five-destination model
(section B6). Browser QA at 320, 375, 390 and 430 px found **no horizontal
overflow** and **no console or page errors** (section D).

---

## B. What changed

### B1. Primary mobile navigation

- New `src/components/mobile/MobileBottomNav.tsx`: exactly five icon-only links,
  read from `MOBILE_PRIMARY_IDS` in `src/lib/navigation.ts` so routes, icons and
  labels cannot drift from the desktop sidebar.
- Each slot: 56 px row, ≥44 px target (64 px at 320, 78 px at 390, 86 px at
  430), explicit accessible name (`nav.goTo` → "Go to Chat"), `aria-current`
  on the active destination, a non-colour active marker and a
  `pb-[env(safe-area-inset-bottom)]` safe-area inset.
- `src/lib/mobile-navigation.ts` owns the pure policy:
  `mobileBarVisible(pathname, hideRequested)` and
  `isFullScreenMobileSurface(pathname)`.
- `src/components/mobile/MobileNavVisibility.tsx` adds
  `MobileNavVisibilityProvider` + counter-based `useHideMobileBottomNav` for
  state-driven hiding (an open Chat thread).
- While hidden, the bar unmounts and `body.r1-mobile-nav-hidden` releases the
  `.workspace-mobile-bottom` clearance; standard pages reserve
  `calc(env(safe-area-inset-bottom) + 5rem)` (80 px measured at 390).
- Desktop is untouched: the bar is `md:hidden`; the desktop sidebar still
  renders its own registry-driven links.

### B2. Search — the radial replacement

- New `src/components/mobile/MobileSearchSheet.tsx`, opened from the Search
  button added to `MobileHeader` (`aria-expanded` / `aria-controls`).
- Portals to `<body>` (scrim z-55, sheet z-60), focuses the search field on
  open, closes on Escape/scrim/route change, and returns focus to the trigger
  only for Escape. The existing `MobileQuickSwitcher` index is reused, so nested
  routes such as `/lab/circuits` remain reachable.
- The retired radial trigger/panel and the layout-level
  `src/components/layout/MobileBottomNav.tsx` were removed. No radial nav
  component or floating trigger remains.

### B3. Chat — list vs conversation

- `src/app/(workspace)/chat/page.tsx`:
  - list state: bar visible, aside visible;
  - thread state: bar hidden through `useHideMobileBottomNav`, aside
    `hidden md:flex`, thread full width;
  - open uses `.r1-chat-thread-in`; Back sets `.r1-chat-thread-out` for ~160 ms
    before clearing the active room, then restores the bar;
  - `--r1-thread-x` is `100%` in LTR and `-100%` under `[dir='rtl']`;
  - animations are mobile-only and disabled under `prefers-reduced-motion`;
  - a real `aria-label="Back to conversations"` control is always available;
  - composer clearance drops from 68 px on the list to 0 px in the thread.
- No side-by-side list + thread exists on a phone.

### B4. AI Assistance

- `src/app/(workspace)/ai-tutor/page.tsx` is now a focused full-screen surface:
  route-based bar hiding, a mobile Back control using `useSmartBack('/dashboard')`,
  and a dedicated tools toggle in the composer controls row
  (`aria-controls="r1-mobile-tools"`, distinct from Send).
- The tools panel (model, Persona, Power mode, API key) is collapsed and not
  rendered by default; expanding it keeps the composer usable. Streaming,
  persistence and model selection behavior are unchanged.
- The desktop "Work" affordance stays desktop-only.

### B5. Back navigation

- New `src/lib/hooks/useSmartBack.ts`: calls `router.back()`, then verifies the
  pathname after the transition and pushes a fallback when the entry was a deep
  link. Used by AI Assistance (fallback `/dashboard`).
- Chat Back is a real state transition (not a fake browser action). R1Tube and
  gamification deliberately rely on the visible bar/Profile tab instead of
  adding another Back control to their dense headers.

### B6. Page integrations

| Surface | Integration | Verified |
| --- | --- | --- |
| Community | R1Tube link in the masthead (mobile-visible); R1 Q stays desktop-only | 320 px browser check |
| AI Assistance | Lessons Generator entry remains inside the assistant | source + suite |
| Lessons | Course Generator (`/courses`) link is mobile-visible | 320 px browser check |
| Profile | Progress (`/gamification`) link is mobile-visible | 320 px browser check |
| Teacher Dashboard | R1 Studio tab (`/teacher/r1tube`); `/teacher` remains server-guarded | teacher/student browser checks |
| Settings | Dashboards entries only for staff roles (`settingsSectionsFor`) | student browser check |

### B7. Responsive and lab/studio follow-through

- 320/375/390/430 px checks: five slots, ≥44 px targets, 0 px horizontal
  overflow on `/dashboard`, `/community`, `/lessons`, `/profile`,
  `/presentations`, `/chat`.
- Labs keep their existing `--rlab-radial-inset` breathing room; comments now
  state that the bar is hidden there and the band is inherited overlay spacing.
- Studio zoombar spacing retained with comments explaining it is breathing room
  in a surface that hides the bar. No dead-space removal was justified without
  a real device visual check.

### B8. Change inventory

**Created**

- `src/components/mobile/MobileBottomNav.tsx`
- `src/components/mobile/MobileBottomNav.test.tsx`
- `src/components/mobile/MobileNavVisibility.tsx`
- `src/components/mobile/MobileSearchSheet.tsx`
- `src/lib/mobile-navigation.ts`
- `src/lib/mobile-navigation.test.ts`
- `src/lib/hooks/useSmartBack.ts`
- `qa-mobile-overhaul.tmp.mjs` (QA harness; not application code)
- `docs/PHASE_9_MOBILE_OVERHAUL_REPORT.md` (this report)

**Rewritten**

- `docs/MOBILE_NAV_CONTRACT.md` — now documents the five-item bar, visibility
  matrix, search sheet, chat two-state behavior and integration rules (it
  previously documented the retired radial nav).

**Modified**

- `src/components/layout/AppShell.tsx` — provider + bar mount
- `src/components/layout/MobileHeader.tsx` — Search trigger + sheet
- `src/components/layout/Sidebar.tsx` — registry comment only
- `src/lib/navigation.ts` / `src/lib/navigation.test.ts` — `MOBILE_PRIMARY_IDS`
  and the five-item contract
- `src/app/(workspace)/chat/page.tsx` — list/thread behavior + transitions
- `src/app/(workspace)/ai-tutor/page.tsx` — Back + tools toggle/panel
- `src/app/(app)/community/page.tsx` — R1Tube masthead integration
- `src/app/(app)/layout.tsx` — clearance comment / contract
- `src/app/(lab)/layout.tsx` — bar-hidden contract comment
- `src/styles/globals.css` — bar/sheet/chat-transition CSS + clearance release
- `src/components/layout/presentation-studio-nav.test.ts` — presentations is a
  primary bar slot
- `src/components/plans/PlansView.test.tsx` — Quick Switcher indexes `/plans`
- `src/features/presentations/Studio.tsx` / `SlideCanvas.tsx` +
  `studio-mobile.css` — stale radial comments corrected
- `src/components/labs/shared/mobile-workspace.css` — stale radial comments
  corrected (geometry retained)

**Deleted**

- `src/components/layout/MobileBottomNav.tsx` (layout-level bar)
- The radial nav component/trigger and its CSS. No render references remain;
  legacy `nav.radial.*` catalogue strings and historical comments were left in
  place for catalogue parity/history.

**Tests added or updated**

- `src/lib/mobile-navigation.test.ts` — five ids/order, 56 px bar, ungated
  destinations, visibility policy (including prefix lookalikes), search index,
  reduced-motion helper.
- `src/components/mobile/MobileBottomNav.test.tsx` — five icon-only links, no
  search item, `aria-current`, route hiding + body class, provider
  hide/restore, unmount cleanup.
- `src/lib/navigation.test.ts` — five-item contract and new ids.
- `src/components/layout/presentation-studio-nav.test.ts` — presentations is a
  primary bar slot.
- `src/components/plans/PlansView.test.tsx` — Quick Switcher indexes `/plans`.

---

## C. Script verification

Environment: Windows, Node v24.18.0, Next.js 14.2.35, Playwright/Chromium
headless. All commands ran from the repository root.

| # | Command | Result |
| --- | --- | --- |
| 1 | `npm run typecheck` | **PASS** — `tsc --noEmit`, exit 0 |
| 2 | `npx vitest run` | **PASS** — 206 files, 2207 tests, exit 0 |
| 3 | `npm test` | **PASS** — 818/818 audit checks, exit 0 |
| 4 | `npm run lint` | **PASS** — exit 0; warnings only (pre-existing `<img>` and hook-deps warnings) |
| 5 | `$env:R1_DIST_DIR='.next-dev'; npm run build` | **PASS** — exit 0; `✓ Compiled successfully`; wrapper: “Production build ready and integrity-verified.” |
| 6 | `node -e "…isDistBuildValid/verifyWebpackRuntimeChunks…"` | **PASS** — `BUILD_VALID: true`, `CHUNKS: {"ok":true,"missing":[]}` |
| 7 | `$env:QA_BASE_URL='http://localhost:3100'; node qa-mobile-overhaul.tmp.mjs` | **PASS** — 93/93 checks, 0 skipped, 0 unexpected console/page errors (final build) |

Build note: another OpenCode session was concurrently rebuilding the shared
`.next` directory, so this task's builds were isolated with
`R1_DIST_DIR=.next-dev` and served with
`$env:R1_DIST_DIR='.next-dev'; node node_modules/next/dist/bin/next start -p 3100`.
The build flags and app code are
otherwise unchanged. The final project-script build on the finished tree exited
0, passed the wrapper's chunk-integrity check, and is the exact build the final
93/93 QA run used. The full QA log is
`qa-shots/mobile-overhaul/qa-final-run.log`.

Pre-existing tooling noise (not failures): jsdom reports
`HTMLCanvasElement.getContext()` not implemented; Node emits
`MODULE_TYPELESS_PACKAGE_JSON` for `seed/core-domains.ts`; Next/Vite emits
config-loader warnings.

---

## D. Browser QA evidence

Harness: `qa-mobile-overhaul.tmp.mjs` — real Chromium against the production
build, QA student/teacher accounts from `.tmp/qa-accounts.json` (credentials not
reproduced here). Raw output: `qa-shots/mobile-overhaul/results.json`.
**93/93 checks passed, 0 skipped, 0 unexpected errors.**

### D1. Bar contract (390 px)

- Exactly five links, exact order:
  `/community`, `/ai-tutor`, `/chat`, `/presentations`, `/profile`.
- Icon-only (zero text content), each with a "Go to …" accessible name.
- 57 px total = 56 px row + 1 px top border; full 390 px width; pinned at
  `top=787` (bottom edge); 78 px per slot.
- Active state: `aria-current="page"` on Community; no active item on
  `/dashboard`.
- Standard pages reserve 80 px `main` bottom padding; 0 px page overflow.

### D2. Search sheet

- Header trigger present, `aria-expanded=false` initially.
- Opens a dialog, search input focused, nested `/lab/circuits` result present.
- Escape closes it and returns focus to the trigger.

### D3. Chat

- List: bar visible, no hide class.
- Thread: bar unmounted, body class set, aside not visible, thread width exactly
  390 px, composer clearance 68 px → 0 px.
- Entry animation `r1-chat-thread-in`; Back applies `r1-chat-thread-out`;
  bar returns after the transition.
- RTL: `dir=rtl`, thread offset `--r1-thread-x = -100%`, Back restores the bar.
- Reduced motion: `animation-name: none`; bar returns immediately after Back.

### D4. AI Assistance

- Bar hidden + body class on `/ai-tutor`; mobile Back present.
- Tools toggle collapsed by default, panel not in the DOM; toggle is a distinct
  control from Send.
- Expanded panel carries the model selector, Persona and Power comboboxes, and
  the API-key control.
- Back returns to `/dashboard`.

### D5. Presentation Studio

- List: bar visible, Presentation Studio `aria-current="page"`, no hide class.
- Editor (fixture created through the real `POST /api/presentations`): bar
  hidden, body class set, 0 px horizontal overflow.

### D6. Widths and integrations

- 320/375/430 px × six routes: five slots, 64/75/86 px slots, **0 px overflow**
  everywhere.
- 320 px: Community → R1Tube visible, R1 Q hidden; Lessons → Course Generator
  visible; Profile → Progress visible; Settings → no Dashboards tab for the
  student.
- `/teacher` as a student → server-side "Access denied"; as a teacher → R1
  Studio tab present.

### D7. Desktop and RTL

- 1440 px: mobile bar not visible; sidebar still links all seven desktop
  destinations (`/community`, `/chat`, `/lessons`, `/ai-tutor`,
  `/presentations`, `/profile`, `/dashboard`).
- Arabic: `<html dir="rtl">`, five slots, 0 px overflow, registry order in the
  DOM.

### D8. Screenshots

`qa-shots/mobile-overhaul/`:
`390-dashboard.png`, `390-search-sheet.png`, `390-chat-list.png`,
`390-chat-conversation.png`, `390-ai-tutor-focused.png`,
`390-ai-tutor-tools.png`, `320-community.png`, `320-presentations.png`,
`430-dashboard.png`, `390-dashboard-rtl.png`, `390-teacher-dashboard.png`,
`1440-dashboard.png`.

---

## E. Problems found and resolved

1. **Retired radial leftovers.** The old contract doc, sidebar/registry comments
   and lab/studio comments described the radial trigger. The doc was rewritten;
   stale comments were corrected. No radial component or trigger remains.
2. **Community JSX regression.** An extra `</span>` introduced during the
   R1Tube integration was fixed before typecheck/build.
3. **QA harness vs WelcomeGate.** The shell blocks on `/api/r1/me`; fixed sleeps
   produced false "bar missing" results. The harness now waits for the bar's
   mount signal (nav element or body hide class).
4. **Incorrect QA assertions.** 57 px is the 56 px row plus its border; standard
   page clearance is on `<main>`, not `.workspace-mobile-bottom`; hidden
   desktop-sidebar links match route selectors. Assertions were corrected.
5. **Concurrent-session build collision.** A second OpenCode session repeatedly
   rebuilt `.next` while the first QA server was running, causing 400 responses
   for static chunks. QA was moved to an isolated `.next-dev` build on port
   3100. No files from that session were modified or reverted.
6. **Concurrent failing test (transient).** That session briefly added an
   untracked `src/lib/presentations/agent/formatting-regression.test.ts` that
   failed typecheck/vitest. It was fixed by that session; the final full
   typecheck and 2207-test suite are green.
7. **Two timing-sensitive QA checks.** The teacher Studio tab and the AI model
   selector hydrate after the shell; the checks now wait for the tab/selector
   to settle instead of sampling a fixed instant. Both pass in the final run.
8. **QA fixtures.** The QA student had no friends, so a direct-message room was
   seeded through the app's own `/chat?user=` flow; the editor was tested with
   one empty deck created through the real presentations API. Both are QA-account
   data only.

No application regressions were found by the browser run: 0 unexpected console
or page errors.

---

## F. Confirmed vs assumptions and limitations

### Confirmed

- Five icon-only destinations, exact order, accessible names, active state,
  safe-area CSS, no desktop rendering.
- Route hiding on `/ai-tutor` and `/presentations/*` in-browser, and on
  `/lab`/`/lab/*` through the shared policy + unit tests; state hiding for an
  open Chat thread; body-class clearance release.
- Chat list/thread states, horizontal transitions, RTL direction, reduced
  motion, real Back control, full-width thread, composer at the bottom edge.
- AI Assistance Back to parent, collapsed tools by default, all four secondary
  controls present when expanded.
- Search sheet focus/Escape/nested-route behavior; Quick Switcher preserved.
- Browser-checked integrations (R1Tube, Course Generator, Progress, Studio tab)
  at 320 px; the Lessons Generator entry is source/suite-verified; teacher and
  student server-guard behavior for `/teacher`.
- 320–430 px no overflow; desktop bar absent and sidebar intact.
- All script results in section C on the final tree.

### Assumptions / not verified

- Browser QA is headless Chromium only. Real iOS Safari/Android Chrome, physical
  notches, browser chrome collapse and soft-keyboard resize were **not**
  exercised. `env(safe-area-inset-bottom)` evaluates to 0 in headless Chromium,
  so the safe-area CSS is verified by implementation and layout, not on notched
  hardware.
- AI streaming, conversation persistence and API-key storage were not exercised
  end-to-end. The change relocates the existing controls in the composer; the
  send/streaming code path was not rewritten.
- Lab canvases were not opened in the browser run; `/lab*` bar hiding is covered
  by the shared policy (`mobileBarVisible`) and its unit tests. The browser run
  exercised the same bar mount/effect on `/ai-tutor` and the editor.
- Only `/teacher` was exercised for role gates. Other admin-only routes rely on
  their pre-existing server guards and were not re-enumerated. Teacher-side
  Settings dashboard visibility was code-reviewed, not browser-checked.
- The presentation editor was opened with an empty deck fixture and checked for
  bar policy/overflow only; deep editor interactions were not re-tested.
- The Chat conversation was opened through a seeded DM; the friend-request
  picker path for creating a new conversation was not exercised.
- RTL was checked for the shell, bar and chat transition with
  `r1-locale=ar`; full Arabic copy/typography was not audited.
- Desktop was checked at 1440 px only; desktop code was intentionally left
  unchanged.
- The working tree contains pre-existing uncommitted work and concurrent-session
  changes. A commit review should scope itself to the inventory in B8; the
  `.next` directory is not claimed as this task's artifact.

### Handoff

- Navigation rules: `docs/MOBILE_NAV_CONTRACT.md`.
- Re-run QA (PowerShell):
  `$env:R1_DIST_DIR='.next-dev'; npm run build`, then
  `$env:R1_DIST_DIR='.next-dev'; node node_modules/next/dist/bin/next start -p 3100`,
  then `$env:QA_BASE_URL='http://localhost:3100'; node qa-mobile-overhaul.tmp.mjs`.
- `.next-dev` currently holds the isolated production build (gitignored); delete
  it before a dev session if the project's stale-chunk guard requires it.
- No git commits were created. Nothing was reset or discarded.
