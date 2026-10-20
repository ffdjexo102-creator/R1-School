# Mobile navigation — integration contract (Agent 1)

Agent 1 owns the shared mobile shell. The phone's **one primary navigation**
is the five-item bottom bar. Agents 2–5: do not build another mobile nav and
do not add a sixth tab — register your page and, if it is a destination that
deserves a permanent slot on a phone, route users to it from an existing
surface (see “Integrations”).

## What exists

- `src/components/mobile/MobileBottomNav.tsx` — the primary mobile bar:
  exactly five **icon-only** destinations, in this order:

  | Slot | Route | Registry id |
  | --- | --- | --- |
  | Community | `/community` | `community` |
  | AI Assistance | `/ai-tutor` | `ai-tutor` |
  | Chat | `/chat` | `chat` |
  | Presentation Generator | `/presentations` | `presentations` |
  | Profile | `/profile` | `profile` |

  It renders from `MOBILE_PRIMARY_IDS` in `src/lib/navigation.ts`, so routes,
  icons and labels cannot drift from the desktop sidebar. Each slot is a 56px
  row with a ≥44px tap target, an accessible name (`nav.goTo`, e.g. “Go to
  Chat”), `aria-current="page"` on the active destination, a non-colour active
  marker, and `pb-[env(safe-area-inset-bottom)]`. Desktop never renders it.
- `src/components/mobile/MobileNavVisibility.tsx` — `MobileNavVisibilityProvider`
  plus `useHideMobileBottomNav(boolean)`. Pages use the hook when the *state*
  of the page (not its route) needs the bar gone; requests are counter-based,
  so two children can hide independently and the bar returns only when both
  release it.
- `src/components/mobile/MobileSearchSheet.tsx` — the header's Quick Switcher
  sheet (opened from the Search button in `MobileHeader`). It is **not** a bar
  item. It indexes every authorized registry item, including nested routes
  (`/lab/circuits`, `/r1tube/*`), portals to `<body>` above the bar, focuses
  the search field on open, and returns focus to the trigger on Escape.
- `src/components/mobile/MobileQuickSwitcher.tsx` — the search index/list
  rendered inside that sheet.
- `src/lib/mobile-navigation.ts` — pure policy and helpers:
  `mobilePrimaryItems(roles)`, `mobileBarVisible(pathname, hideRequested)`,
  `isFullScreenMobileSurface(pathname)`, `searchableNavItems(roles)`,
  `filterNavItems(items, query, label)`, `prefersReducedMotion()`,
  `MOBILE_BAR_HEIGHT_PX` (56) and `MOBILE_MIN_TOUCH_PX` (44).
- `src/lib/navigation.ts` (`NAV_SECTIONS`, `MOBILE_PRIMARY_IDS`) — the single
  route registry. The bar, search, desktop sidebar and page integrations all
  read it.
- `src/components/mobile/index.ts` — the stable public API.

## Visibility policy (single source: `mobileBarVisible`)

| Surface | Bar | Why |
| --- | --- | --- |
| Standard app pages (`/dashboard`, `/community`, `/lessons`, `/courses`, `/r1tube`, `/gamification`, `/plans`, `/settings`, …) | visible | Normal chrome; content reserves clearance. |
| Chat **list** (`/chat`, no open conversation) | visible | Chat is a primary destination. |
| Chat **conversation** (`activeRoomId` set, same URL) | hidden | Full-width thread + composer. Hides via `useHideMobileBottomNav`. |
| AI Assistance (`/ai-tutor`) | hidden | Full-screen assistant; route-based. |
| Labs (`/lab`, `/lab/*`) | hidden | Full-viewport canvases with their own controls. |
| Presentation **list** (`/presentations`) | visible | Browsing chrome. |
| Presentation **editor** (`/presentations/[id]`) | hidden | Full-screen editing workspace. |

- Hiding is a policy decision, not a CSS accident: while hidden the bar
  unmounts (no focusable ghost) and `body.r1-mobile-nav-hidden` releases the
  `.workspace-mobile-bottom` clearance so composers sit at the true bottom
  edge. Deleting a route from this policy must be a deliberate product call.
- If you add another full-viewport mobile surface, extend
  `isFullScreenMobileSurface()` and add a unit test — do not ship a page that
  merely *looks* full-screen while the bar floats over its controls.
- The bar must never overlay content: standard pages get
  `pb-[calc(env(safe-area-inset-bottom)+5rem)]`; full-height pages own their
  composer inset.

## Rule 1 — Register, don't invent routes

To make a page reachable on a phone, add one entry to `NAV_SECTIONS`:

```ts
{ id: 'my-page', href: '/my-page', labelKey: 'nav.myPage', icon: MyIcon }
```

- `labelKey` must exist in **all three** catalogues (`messages.en/fr/ar`).
- `icon` must be a `lucide-react` icon.
- Role-gated pages add `allowed: [...]`; search and the sidebar apply the same
  gate. **Never** add a client-only gate where the route itself is not also
  guarded server-side.
- Nested routes work with no extra code. They are reachable through search.

**The bar stays at five items.** Do not append a sixth slot. If a page needs
persistent visibility on a phone, integrate it into an existing destination:

- R1Tube → Community masthead (Shorts / R1Tube link; R1 Q stays desktop-only).
- Lessons Generator → inside AI Assistance.
- Course Generator → Lessons header (visible on mobile).
- Progress → Profile masthead (`/gamification`).
- R1 Studio → Teacher Dashboard tab (`/teacher/r1tube`), server-guarded.
- Staff dashboards → Settings, gated by role for staff only.

## Rule 2 — Respect the layout boundaries

- Standard pages render inside the `(app)` / `(workspace)` scroll container.
  Do not add fixed bottom bars, FAB clusters or layout-space reservations:
  the shared bar occupies that edge and the layout already leaves clearance.
- Full-screen pages (assistant, labs, editor, chat conversation) must provide
  their own exit: a visible Back control that goes to a sensible parent, and a
  layout that keeps the composer/controls reachable above the keyboard.
- Keep the R1 page rhythm (`R1Masthead`, `R1Section`, `r1-*` tokens). Wide
  tables go in `r1-table-scroll overflow-x-auto` with a `min-w-*` table.
- Mobile-only adjustments belong in the `@media (max-width: 767px)` section of
  `src/styles/globals.css` or behind `sm:`/`md:` classes. Never restyle desktop.

## Rule 3 — Chat: list and conversation are two mobile states

`/chat` is one route. On a phone only one pane may be visible at a time:

- list → tap a room → thread opens with `.r1-chat-thread-in`;
- Back → `.r1-chat-thread-out` (~160ms) → list; the bar returns;
- `--r1-thread-x` is `100%` in LTR and `-100%` in RTL (`[dir='rtl']`), so the
  motion always comes from/goes to the inline-end edge;
- animations are mobile-only and disabled by `prefers-reduced-motion`;
- the thread Back is a real button (`aria-label="Back to conversations"`), not
  a fake browser action, and the composer stays above the keyboard.

The list aside is `hidden md:flex` while a room is active; there is no
side-by-side list + thread on a phone.

## Accessibility budget (don't regress it)

44px minimum tap targets, safe-area insets, icon-only slots with explicit
accessible names, `aria-current`, keyboard navigation in search
(ArrowUp/Down, Home/End, Enter, Escape), focus return to the Search trigger,
focus-visible rings, and reduced-motion support for the bar/sheet/chat
transitions. If you add controls to a page, match this budget.

## Verification

- `src/lib/mobile-navigation.test.ts` — five-item contract, route/state
  visibility policy, search index (nested routes + role gating).
- `src/components/mobile/MobileBottomNav.test.tsx` — five icon-only links,
  active state, route hide (`/ai-tutor`, `/lab*`, editor), state hide via the
  provider, body-class release, desktop isolation.
- `src/lib/navigation.test.ts` — registry integrity and desktop sidebar
  separation.
- Browser QA: `qa-mobile-overhaul.tmp.mjs` against a real production build
  (320/375/390/430px, chat transitions, search focus, RTL, reduced motion,
  role gates).
