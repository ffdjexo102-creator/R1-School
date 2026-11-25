# Expo mobile — Agent 1 ↔ Agent 2 integration contract

**Status:** foundation complete and verified. Feature work is reserved for Agent 2.
**App location:** `mobile/` (this is the Expo project root; run every command from there).
**Audience:** whoever builds the next mobile feature. Read this before writing code; it records the decisions, the verified backend surface, and the file boundaries so two agents cannot overwrite each other.

---

## 1. Scope and non-negotiables

The mobile app is a **new client of the existing R1 backend**, not a new product:

- Same Supabase project as the web app. Same tables, same columns, same RPCs, same RLS policies.
- Same Next.js `/api/*` surface where the phone can reach it.
- Same localisation set (en / fr / ar) and the same catalogue **keys** the web nav registry uses.

Hard rules:

1. **Never invent a table, column, RPC, API route, env var or auth flow.** If it is not in the verified inventory (§11), it does not exist for the phone yet — ask for it to be added server-side first.
2. **Never expose a secret.** Only `EXPO_PUBLIC_*` values are bundled. `SUPABASE_SERVICE_ROLE_KEY` and provider keys are server-side only and must never appear under `mobile/`.
3. **Never present an unbuilt feature as working.** Every surface's status lives in `src/features/registry.ts`; placeholders are honest by construction.
4. **Never break the web app.** `mobile/` is isolated: the root `tsconfig.json` includes only `src/**` and the root vitest config matches only `src/**/*.test.{ts,tsx}`.
5. **Never hard-code design values.** Colours, type, spacing, radius and elevation come from the design system.

---

## 2. Architecture at a glance

### Provider stack (order is load-bearing)

`src/app/_layout.tsx`:

```
GestureHandlerRootView → SafeAreaProvider → ThemeProvider → I18nProvider → NetworkProvider → AuthProvider → RootNavigator
```

Theme and i18n come first because every primitive reads them; `NetworkProvider` is next so `useAsyncData` can report `offline`; `AuthProvider` is innermost because it settles last. Adding a provider means choosing a slot in this order deliberately.

### Layers

| Layer | Location | Responsibility |
|---|---|---|
| Routes | `src/app/**` | Navigation only. Screens compose design-system components. |
| Design system | `src/design/**` | Tokens, theme provider, primitives. No data access. |
| Shared libs | `src/lib/**` | Auth, API client, i18n, network, storage, routing policy, hooks. |
| App composites | `src/components/**` | Cross-screen compositions (`AuthShell`, `FeaturePlaceholder`). |
| Feature contract | `src/features/**` | `registry.ts` — the honest feature map. |

Data flow for a screen: `route file` → `useAsyncData` → `src/lib/supabase/<domain>.ts` (PostgREST/RPC with the user's JWT) **or** `src/lib/api/*` (bearer token to `/api/*`) → `AppError` → `StateView`.

---

## 3. Routing conventions

**Expo Router, file-based.** `src/app/` is the router root (configured in `app.json`). Every file is a route; `_layout.tsx` files are navigators. Non-route code must live outside `src/app/`.

### Route table

| Path | File | Access |
|---|---|---|
| `/` | `index.tsx` | public — redirects to `/dashboard` or `/sign-in` |
| `/sign-in`, `/sign-up`, `/reset-password` | `(auth)/*` | public |
| `/dashboard`, `/lessons`, `/assistant`, `/community`, `/profile` | `(app)/(tabs)/*` | authenticated — the five tabs |
| `/lessons/new`, `/lessons/[id]`, `/community/new`, `/community/[postId]`, `/chat/[roomId]` | `(app)/lessons/*`, `(app)/community/*`, `(app)/chat/*` | authenticated — pushed detail routes with a native header |
| `/courses`, `/chat`, `/presentations`, `/lab`, `/progress`, `/plans`, `/settings`, `/update-password` | `(app)/*.tsx` | authenticated — pushed detail routes with a native header |
| `*` | `+not-found.tsx` | public |

`/update-password` is an **authenticated** route (the recovery code exchange leaves the user signed in); `/reset-password` is the public request screen. Only `sign-in`, `sign-up` and `reset-password` are "auth routes".

### Protection

Rendering is gated by `Stack.Protected` in the root layout: the `(app)` group renders only when `isAuthenticated`, the `(auth)` group only when it is not. The **rules** themselves are pure and unit-tested in `src/lib/routing/policy.ts` (`canAccessRoute`, `resolvePostAuthDestination`, `signInRedirectFor`).

Nothing here is a security boundary — every protected operation is re-checked server-side by RLS and the route handlers. The policy only decides which screen a user sees, and it **fails closed** for unknown paths.

### Navigation

- Route strings live in `src/lib/routing/routes.ts` (`ROUTES`). Do not re-type paths in screens.
- Typed pushes go through `src/lib/routing/navigation.ts` (`navigatePush` / `navigateReplace`), which centralises the typed-route cast.
- Deep links: the scheme is `r1university`; the auth callback path is `auth-callback`. Recovery links are consumed by `useAuthDeepLink()` at the root so they work signed-in or signed-out.

---

## 4. Design system

**Tokens** — `src/design/tokens.ts`:

- `lightTheme` / `darkTheme` (`Theme`, 24 keys: `background`, `surface`, `surfaceSunken`, `surfaceRaised`, `border`, `borderStrong`, `text`, `textMuted`, `textFaint`, `onAccent`, `accent`, `accentSoft`, `accentText`, `success(+Soft)`, `warning(+Soft)`, `danger(+Soft)`, `info(+Soft)`, `skeleton`, `scrim`, `chrome`). Both schemes are complete — a key missing from one is a test failure.
- `spacing` (4pt grid: `none xxs xs sm md lg xl xxl xxxl huge giant`), `radius` (`none xs sm md lg xl pill`), `type` (11 variants; `display/title/metric` are serif, the rest sans), `fontFamily`, `familyForVariant`, `hitTarget` (`min: 44`), `elevation` (`none/card/overlay`), `layout` (`maxContentWidth: 720`, `screenPadding`).

Palette provenance: the neutrals are the existing R1 "paper" ramp; the accent is the platform's emerald promoted to the single accent. Visual direction is ivory surfaces, charcoal text, hairline borders, generous space — no neon, gradients or glass.

**Theme** — `src/design/theme.tsx`: `ThemeProvider` persists a `ThemePreference` (`system | light | dark`) to non-secret prefs and resolves it against the OS scheme. Read colours with `useTheme().theme` / `useThemeColors()`.

**Primitives** — `src/design/components/index.ts` (import from the barrel):

`AppText` · `Screen` · `Button` · `Icon` (Ionicons) · `TextField` · `Avatar` · `Card` / `ListRow` / `Divider` / `SectionHeader` / `Badge` / `StatusDot` / `Kicker` · `Spinner` / `Skeleton` / `SkeletonList` · `StateView` · `AppHeader` · `FeatureCard`.

**RTL.** Direction is a *value*, not a global mutation: `useI18n().direction` exposes `isRtl`, `row`, `textAlign`, `align()`, `start`, `end`. Arabic mirrors immediately with no relaunch — **use these helpers**, never `flexDirection: 'row'` / `marginLeft` / `textAlign: 'left'` by hand. (`I18nManager.allowRTL(true)` is on so native controls behave, but layout never reads `I18nManager.isRTL`.)

**Accessibility.** Never render an interactive control below `hitTarget.min` (44pt) tall. `Screen` handles safe areas, keyboard avoidance and the 720pt tablet cap. Avoid nested vertical scrolls — a screen is one scroll container.

---

## 5. Auth and Supabase conventions

**One client:** `src/lib/supabase/client.ts` → `getSupabaseClient()`. It carries the publishable key only, sets `flowType: 'pkce'`, `detectSessionInUrl: false`, `autoRefreshToken: true`, tags requests with `x-r1-client: mobile`. Never create a second client.

**Session storage:** `src/lib/supabase/auth-storage.ts` — `expo-secure-store` (iOS Keychain / Android Keystore) with chunking (1800-byte chunks + a manifest key, stale-chunk cleanup, per-key write queue). Web degrades to AsyncStorage. This is what makes persistent login survive a full restart. Never write a session to AsyncStorage on native.

**Authority:** `src/lib/auth/AuthProvider.tsx`, consumed via `useAuth()`:

```ts
interface AuthValue {
  session, user, isLoading, profileReady, isAuthenticated,
  signInWithEmail, signUpWithEmail, signInWithGoogle,
  resetPassword, updatePassword, signOut, refreshRoles
}
```

- Identity comes from the real Supabase session; roles come from the database, never client state.
- `user` is derived and **masked by the current user id**, so a previous account's profile can never be read after sign-out or an account switch.
- `signInWithGoogle` uses `WebBrowser.openAuthSessionAsync` + an explicit PKCE exchange.
- Auth error strings are mapped to catalogue keys in `src/lib/auth/errors.ts` (`mapAuthError`) and are **enumeration-neutral**.

**Profile data layer:** `src/lib/supabase/profile.ts` mirrors the web `src/lib/supabase/social.ts` functions of the same name — `getMyRoles()` (`get_my_roles` RPC), `fetchProfile()`, `syncProfileToDb()`, `statsFromProfile()`. Roles/progression live behind RLS; talk to PostgREST/RPC directly rather than inventing a parallel API.

---

## 6. API integration patterns

**Default: talk to Supabase directly** with the user's JWT (PostgREST + RPC). That is where RLS already lives, and it needs no new server code.

**Exception: the Next.js `/api/*` surface**, which authenticates with the **session cookie** via `createServerSupabaseClient()`. Native clients have two ways in: routes with an explicit bearer fallback (below) and the session-cookie bridge (later in this section).

### The bearer allow-list (verified)

`src/lib/api/client.ts` exports `BEARER_SUPPORTED_ROUTES = ['/api/plans/me', '/api/plans/select']`.

Both are verified **in this repository**:

- `src/app/api/plans/me/route.ts` — *"Fallback: accept Authorization: Bearer \<jwt\> for API clients / tests (cookies are primary)"*.
- `src/app/api/plans/select/route.ts` — same fallback.
- `src/lib/auth/origin.ts` — `isTrustedOrigin` returns `true` when there is **no `Origin` header** (*"non-browser clients (curl, mobile apps, server-to-server)"*), so the CSRF guard does not block the phone.

`apiFetch()` calls `assertBearerSupported(path)` first, so an unsupported route throws a `forbidden` `AppError` that names the cookie problem instead of 401-ing opaquely.

### The documented gap

Routes with **no** bearer fallback cannot be reached with `apiFetch()`. Two ways forward, both server-side work:

1. Add the same `Authorization: Bearer <jwt>` fallback to that route, then add its path to `BEARER_SUPPORTED_ROUTES` (adding a path is a *claim* the server supports it — not a wish list), **or**
2. Read the data directly from Supabase instead, **or**
3. Use the cookie bridge below for a route that must run server-side (LLM calls, exports).

Do **not** add a path to the allow-list "to make it work" — it will 401.

### The session-cookie bridge (`src/features/shared/r1fetch.ts`)

React Native can set a `Cookie` header directly, so a route that authenticates with the web session cookie **can** serve the phone. `r1Fetch`:

1. reads the current Supabase session (`getSession()`),
2. serialises the Supabase auth cookies into a `Cookie` header,
3. calls `${API_ORIGIN}${path}` with that header and no `Origin` header (which the CSRF guard explicitly allows).

Routes verified through this bridge (all kept server-side so provider keys never reach the phone):

| Route | Use |
|---|---|
| `POST /api/lessons` | create a lesson shell |
| `POST /api/lessons/blueprint` | plan the parts (explicit user action) |
| `POST /api/lessons/part` | generate one part (never regenerates an existing one) |
| `POST /api/ai/chat` | study assistant, non-streaming |
| `GET/POST /api/presentations`, `/api/presentations/agent`, `/api/presentations/[id]/*` | Presentation Studio |

`LONG_TIMEOUT_MS` (180 s) is the budget for LLM-backed calls; the default is 20 s. A route that is *not* on the bridge and not on the bearer allow-list must fail loudly — never silently.

### Config

`EXPO_PUBLIC_R1_API_ORIGIN` (in `mobile/.env.local`, see `.env.example`) defaults to `https://r1-univercity.vercel.app`. Override it to point at a preview deployment or `http://10.0.2.2:3000` for a local Next.js server on the Android emulator. `apiFetch` still throws a clear `AppError` naming the variable if the resolved origin is empty, and the Plans screen shows "not configured" — it never fabricates entitlement.

---

## 7. Shared types and error handling

Every failure is normalised to **one** shape:

```ts
type ErrorKind = 'offline' | 'timeout' | 'unauthorized' | 'forbidden' | 'notFound'
               | 'rateLimited' | 'server' | 'validation' | 'unknown';

class AppError extends Error { kind; status?; requestId?; messageKey; detail? }
```

- `kindForStatus(status)` maps HTTP → kind. `AppError.messageKey` maps kind → catalogue key (`error.*`, `state.notFoundTitle`).
- Screens render `t(err.messageKey)` and branch on `kind` — they never parse a raw string.
- `src/lib/hooks/useAsyncData.ts` is the single fetching primitive: `{ data, error, loading, refreshing, reload, setData }`, with abort handling and offline detection (a request that never reached the server is `offline`, which drives `StateView kind="offline"`).
- `src/lib/api/plans.ts` mirrors the plans response types and exposes `fetchMyPlan`, `selectPlan`, `planLabel`, `isAlreadyEntitled`, `isPaymentRequired`. **Pricing and plan definitions stay server-side** — do not duplicate them.

---

## 8. Localisation

- Catalogues: `src/lib/i18n/messages.ts` — `en` (source of truth, `as const`), `fr`, `ar` typed `Record<MessageKey, string>` so a missing translation is a compile error.
- Provider: `src/lib/i18n/provider.tsx` — `useI18n()` gives `t`, `locale`, `dir`, `isRtl`, `direction`, `formatNumber`, `formatDate`, `relativeTime`, `setLocale`.
- A test asserts the **`{placeholder}` set is identical across all three locales**, so a French string can't silently drop `{name}`.
- Adding a key = add it to `en` and both translations, in the same commit. Prefer the keys the web registry already uses (`nav.*`, `common.*`, `auth.*`, `dashboard.*`).

---

## 9. File ownership

### Agent 1-owned — foundation (treat as stable API; coordinate before changing)

```
mobile/package.json, app.json, tsconfig.json, eslint.config.js, jest.config.js, jest.setup.ts, babel.config.js
mobile/.env.example, mobile/README.md
mobile/src/app/_layout.tsx, index.tsx, +not-found.tsx
mobile/src/app/(auth)/_layout.tsx, (app)/_layout.tsx, (app)/(tabs)/_layout.tsx
mobile/src/design/**            (tokens, theme, all components)
mobile/src/lib/api/client.ts, errors.ts, plans.ts
mobile/src/lib/auth/**          (AuthProvider, errors, profile, use-auth-deep-link)
mobile/src/lib/i18n/config.ts, provider.tsx
mobile/src/lib/net/**, routing/**, storage/**, supabase/client.ts, env.ts, auth-storage.ts, polyfills.ts
mobile/src/lib/hooks/useAsyncData.ts
mobile/src/lib/config/app.ts
mobile/src/components/AuthShell.tsx, FeaturePlaceholder.tsx
mobile/src/features/registry.ts
mobile/src/**/__tests__/**      (the 115 tested behaviours are the regression net)
```

Changing these is allowed when a feature genuinely requires it — but it must keep `npm run typecheck`, `npm run lint`, `npm test` and `npm run doctor` green, and must not remove the honesty mechanisms (`registry.ts`, `FeaturePlaceholder`).

### Shared — extend in place, mirroring the web

```
mobile/src/lib/i18n/messages.ts            add keys to all three locales
mobile/src/lib/supabase/<domain>.ts        add functions mirroring src/lib/supabase/social.ts
mobile/src/features/registry.ts            flip a status; never invent entries
```

### Agent 2-reserved — build here

```
mobile/src/app/(app)/(tabs)/dashboard.tsx      (extend: real widgets)
mobile/src/app/(app)/(tabs)/lessons.tsx        library — real data
mobile/src/app/(app)/(tabs)/assistant.tsx      real chat via the cookie bridge
mobile/src/app/(app)/(tabs)/community.tsx      feed — real data
mobile/src/app/(app)/courses.tsx               still a placeholder
mobile/src/app/(app)/chat.tsx                  room list — real data
mobile/src/app/(app)/presentations.tsx         Presentation Studio
mobile/src/app/(app)/lab.tsx                   still a placeholder
mobile/src/app/(app)/progress.tsx              level/XP/leaderboard — real data
mobile/src/app/(app)/settings.tsx              (extend with real settings)
mobile/src/app/(app)/plans.tsx                 (extend: checkout is server-side)
mobile/src/app/(app)/lessons/**                new + [id] detail/reader
mobile/src/app/(app)/community/**              new + [postId] detail
mobile/src/app/(app)/chat/**                   [roomId] thread
mobile/src/components/<feature>/**             feature-scoped composites
mobile/src/features/<feature>/**               feature-scoped hooks/components/API wrappers
```

`dashboard.tsx`, `profile.tsx`, `settings.tsx` and `plans.tsx` already exist and are wired to real data — **extend** them, do not rewrite them.

### Off-limits

```
mobile/src/app/api/**                    (this is a static-export app; there is no server here)
_parallel-scaffold-archive/**            (a quarantined, incompatible scaffold — see its README)
docs/expo-mobile-agent-contract.md       (this file — update deliberately)
```

---

## 10. How to run and validate

From `mobile/`:

```bash
npm install
npm run typecheck   # tsc --noEmit            → expect 0 errors
npm run lint        # expo lint               → expect 0 problems
npm test            # jest                    → expect 15 suites / 196 tests
npm run doctor      # expo-doctor             → expect 20/20 checks
npx expo export --platform android --output-dir dist   # full Metro bundle, ≈1848 modules
```

Use `npx expo install <pkg>` (never `npm install <pkg>`) so versions stay SDK-58 compatible, and `npx expo install --fix` / `expo-doctor` when drift appears — `expo-doctor` must report 20/20 before a change is considered done.

Baseline (measured on this build): `tsc` clean · `expo lint` 0 problems · **196 tests passing in 15 suites** · `expo-doctor` **20/20** · Android Metro export succeeded (1848 modules, 5.1 MB Hermes bytecode, React Compiler enabled).

---

## 11. Verified inventory

**Supabase (direct, RLS-scoped):**

| Object | Use | Verified in |
|---|---|---|
| `profiles` (`id, display_name, username, bio, avatar_url, current_level, xp_total`) | profile read/upsert, post/chat authorship | `src/lib/supabase/social.ts`, `mobile/src/lib/supabase/profile.ts`, `mobile/src/lib/supabase/social.ts` |
| `get_my_roles()` RPC | trusted roles | same |
| `auth.getSession` / `getUser` | identity | `@supabase/supabase-js` |
| `community_posts`, `comments` | feed, detail, comments | `mobile/src/lib/supabase/social.ts` |
| `toggle_like_post`, `toggle_like_comment` RPCs | reactions | same |
| `xp_transactions`, `view_global_leaderboard` | progress ledger, leaderboard | same |
| `chat_rooms`, `chat_participants`, `messages` | room list, thread, read receipts, realtime inserts | same |
| `ai_lessons`, `ai_lesson_parts` | lesson library, blueprint, parts | `mobile/src/lib/supabase/lessons.ts` |

**Next.js API reachable from the phone:**

| Route | Method | Auth | Contract |
|---|---|---|---|
| `/api/plans/me` | GET | `Authorization: Bearer <jwt>` | `PlansMeResponse` |
| `/api/plans/select` | POST | `Authorization: Bearer <jwt>` | `PlanSelectResult` / 402 / 409 |
| `/api/lessons`, `/api/lessons/blueprint`, `/api/lessons/part` | POST | session-cookie bridge | `{ lesson }` / `LessonPartResult` |
| `/api/ai/chat` | POST | session-cookie bridge | `{ message, model, tokens_used }` (non-streaming) |
| `/api/presentations*` | GET/POST/DELETE | session-cookie bridge | `DeckSummary` / `AgentResult` etc. |

**Feature status (from `registry.ts`):** `implemented` — dashboard, profile, settings, progress; `integrated` — plans, assistant, presentations; `partial` — lessons, community, chat; `planned` — courses, lab.

---

## 12. Anti-overlap rules

1. **One route per feature.** Replace the placeholder at the existing `href`; never add a parallel route.
2. **One fetch primitive.** New screens use `useAsyncData`; new data functions live in `src/lib/supabase/<domain>.ts`, mirroring the web function name.
3. **One error vocabulary.** Throw/return `AppError`; never invent a second error type or a user-facing raw string.
4. **One design system.** Import from `@/design/components`; never hard-code a hex/size/gap.
5. **One catalogue per locale.** Adding a key means all three locales, in the same change.
6. **Update `registry.ts` when a status changes** — in the same commit as the feature.
7. **Treat `mobile/` manifests as contested.** A second agent was working in this directory and rewrote `mobile/package.json` and `mobile/tsconfig.json` **during** this build (its incompatible scaffold is now quarantined outside `mobile/` at `_parallel-scaffold-archive/mobile-parallel-scaffold/`). Re-read those two files before assuming your edits are still there, and prefer explicit, self-contained code (e.g. `import { describe, it, expect } from '@jest/globals'`) over config that another agent can silently revert.
8. **Never run destructive git or DB operations.** No `reset`/`clean`/`revert`; no migrations or data writes without authorisation.
9. **Commit only your own paths**, and never push or deploy without being asked.