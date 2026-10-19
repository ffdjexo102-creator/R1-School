# Quarantined parallel scaffold

> **Location note.** This folder was originally `mobile/legacy-parallel-scaffold/`.
> It now lives *outside* `mobile/` because `mobile/tsconfig.json` includes
> `**/*.ts` / `**/*.tsx`: anything left inside `mobile/` would be typechecked as
> part of the shipping app and would fail (`@/lib/api`, `@/theme/*`, `@/i18n`
> do not resolve — those are this scaffold's own paths). Keeping it outside the
> project root is what makes the app's `tsc`/`jest`/`expo lint` results clean
> without any exclude entry that a concurrent writer could revert.

These files were written into `mobile/` by a **second agent** while the Expo
Router scaffold was being built in the same directory. They implement a
different, mutually exclusive stack and **none of them are imported by the
shipping app**:

| | This folder (quarantined) | The shipping app |
|---|---|---|
| Expo SDK | 57 | **58** |
| Navigation | React Navigation (`index.js` → `App.tsx`) | **Expo Router** (`src/app/**`) |
| Entry point | `main: index.js` | `main: expo-router/entry` |
| Tests | vitest (`vitest.config.mts`) | **jest** (`jest.config.js`) |
| i18n | `src/i18n/**` | `src/lib/i18n/**` |
| Theme | `src/theme/**` | `src/design/**` |
| API/session | `src/lib/*.ts` (session-cookie based) | `src/lib/api/**`, `src/lib/supabase/**` (direct Supabase + bearer) |

## Why they were moved, not deleted

The task's required stack is **Expo Router**, so the shipping app uses it. The
two scaffolds cannot coexist: the router bundles every file under `src/app/`, so
`src/app/AppProviders.tsx` would have been treated as a route and pulled in
React Navigation (a dependency that is not installed), and `src/i18n`/`src/theme`
would have been dead duplicates of `src/lib/i18n`/`src/design`.

Nothing was edited or removed — every file is byte-for-byte as it was found.
`App.tsx`, which `index.js` imports, never existed, so that entry point was
already non-functional.

If the second agent's work is the one you want, restore these files to their
original paths (`src/…`, `index.js`, `vitest.config.mts`) and switch
`package.json` back to the SDK 57 / React Navigation dependency set.