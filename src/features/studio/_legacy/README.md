# R1 Studio — Legacy IDE (Decommissioned)

This directory contains the **previous custom R1 Studio implementation** that has been
decommissioned and replaced by the Eclipse Theia product in `r1-studio/`.

## What was here

- `workbench/` — custom IDE shell (MenuBar, ActivityBar, Explorer, EditorArea, BottomPanel, Store, Commands, Search, Dialogs)
- `editor/` — textarea+pre syntax overlay (highlight/tokenizer/CodeEditor — not Monaco, not Theia)
- `preview/` — bootstrap for local preview iframe
- `storage/` remains active — `src/features/studio/storage/` is NOT legacy; it is the IndexedDB project store used by the Theia `r1-projects` extension for migration

## Why it was removed

The legacy shell was a bespoke UI that only resembled an IDE. It lacked:

- Real IntelliSense / language servers
- Real integrated terminal (xterm + pty)
- Debugging (DAP), Git SCM, extension host
- VS Code extension compatibility
- Workspace trust / multi-root

These are provided by Eclipse Theia (EPL-2.0) and are not reimplemented.

## Active Studio is now

- **Product:** `r1-studio/` (Theia browser-app + electron-app + `extensions/@r1/*`)
- **Host route:** `src/app/(studio)/studio/page.tsx` → `src/features/studio/host/TheiaStudioHost.tsx`
- **Proxy:** `src/app/api/studio/theia-proxy/route.ts` (same-origin, forwards auth cookies)
- **Config:** `src/lib/studio/theia-config.ts` (`THEIA_URL`)

## Migration

IndexedDB projects (`r1-studio` DB) are still in the browser. Import via
Command Palette → `R1: Import Project from R1 University` once Theia is running.

## Removal

After migration verification this `_legacy/` directory will be deleted. Do not add new features here.
Tests under `_legacy/**/*.test.ts` are kept for reference but excluded from the active suite
(see `vitest.config.mts` `exclude`).

