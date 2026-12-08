# R1 Presentation Studio 4.0 — `.r1pt` Export & Compatibility Pipeline Specification

**Implementations:**
- [`r1pt-export-pipeline.ts`](../../src/lib/presentations/v4/r1pt-export-pipeline.ts)
- [`r1pt-font-packager.ts`](../../src/lib/presentations/v4/r1pt-font-packager.ts)
- [`r1pt-package-io.ts`](../../src/lib/presentations/v4/r1pt-package-io.ts)

---

## 1. 10-Stage Deterministic Export Pipeline (`exportPresentationToR1pt`)

`exportPresentationToR1pt()` transforms a `PresentationIRv4` (or auto-adapted legacy v1/v2/v3 `Presentation`) into a reproducible, self-contained `.r1pt` archive:

1. **Input Normalization & V3 Adaptation**: Parses via `readPresentationAsV4()`, strips server share tokens with `stripSharingSecretsV4()`, and applies optional stage overrides cleanly.
2. **IR v4 Validation**: Validates structure, component bounds, scenes, fragments, and tracks via `validatePresentationIRv4()`.
3. **Theme Compilation**: Resolves `ThemeSpecV4` and compiles through `compileThemeV4Safe(..., { includeFontFaces: false })`, emitting `theme/theme.json`, pure-offline `theme/theme.css` (zero remote URLs), and `theme/frame.md`.
4. **Timeline Compilation**: Compiles unified `PresentationTimeline` via `compilePresentationTimeline()`, strips non-JSON runtime methods (`evaluateAt`) for `timeline/timeline.json`, and emits `timeline/choreography.json`.
5. **Asset Collection**: Resolves every `backgroundAssetRef`, element `assetRef`, and `imageSlot.assetId` from local `AssetRegistry` with SHA-256 verification and `inspectAssetBinary()`. Explicitly rejects unresolved `http(s)://` URLs (`unresolved_remote_url`) and missing binaries (`missing_asset`) — never substitutes remote fallbacks.
6. **Font Collection (`collectPackageFonts`)**: Resolves locally embedded fonts (`assets/fonts/*`), verifies SPDX licenses (`OFL-1.1`, `Apache-2.0`, `MIT`, `UFL-1.0`, `CC0-1.0`), generates `META-INF/licenses/fonts.json` + copyright notice `.txt` files, detects `'latin' | 'arabic' | 'mixed'` scripts, and falls back to offline system stacks (`OFFLINE_FONT_FALLBACK_STACKS`) when optional unembedded fonts omit binaries.
7. **Integrity Generation**: Generates `integrity/integrity.json` indexing SHA-256 digests of canonical `presentation.json`, `theme/theme.json`, `theme/theme.css`, `timeline/timeline.json`, `META-INF/licenses/fonts.json`, and every embedded asset.
8. **Canonical Manifest**: Builds sorted `manifest.json` via `buildCanonicalR1ptManifest()` using deterministic timestamps (`metadata.updatedAt`, `metadata.createdAt`, or `deterministicTimestamp`).
9. **Detached Ed25519 Signing**: Applies `signCanonicalManifest()` under `mode: 'none' | 'optional' | 'required'` without bundling private keys (`signing-key-unavailable` warning under `'optional'`; structured failure under `'required'`).
10. **Deterministic ZIP Assembly & Self-Validation**: Writes `mimetype` first (`STORE`), sorted payload files, `manifest.json`, and optional `META-INF/signature.json` using `platform: 'UNIX'` and fixed `R1PT_DETERMINISTIC_ZIP_DATE` (`2026-01-01T00:00:00.000Z`), producing byte-for-byte identical archives on repeated runs, then runs `verifyR1ptPackageBuffer()` before returning.

---

## 2. Offline Playback Hydration (`extractR1ptPackage` & `auditOfflinePackageReadiness`)

- `extractR1ptPackage()` verifies security, integrity, and signatures first, cross-checks `integrity/integrity.json`, rehydrates `CompiledTransitionPlan.evaluateAt` helpers via `defaultTransitionRegistry`, creates a disposable `PackageAssetLoader(registry)`, and runs `auditOfflinePackageReadiness()`.
- Extracted `timeline` drives Phase 3 `PresentationPlaybackController` immediately using locally resolved `blob:`/`data:` assets and `@font-face` rules with zero network requests.
- `auditOfflinePackageReadiness()` fails if any image, background, CSS rule, font, or scene source depends on `http(s)://`, protocol-relative URLs, `@import`, or unverified external assets.

---

## 3. Legacy Compatibility Bridge

- **`importPresentationPackageOrLegacy()`**: Sniffs binary ZIP magic vs JSON to handle `.r1pt` packages, standalone IR v4 JSON, and legacy `.r1presentation.json` (v1–v3 via `parsePortableDocument()` -> `adaptV3ToV4()`), preserving content and reporting adaptation warnings.
- **`exportLegacyV3ToR1pt()`**: Validates legacy v1–v3 documents through `readV3Presentation()` and packages them cleanly as `.r1pt` (`convertedFromVersion` recorded).
- **`exportV4ToLegacyV3Portable()`**: Projects IR v4 back to `.r1presentation.json` via `projectV4ToV3Compat()` and appends explicit downgrade warnings for WAAPI tracks, HyperFrames scenes, non-720p stages, embedded binary assets, and licensed font descriptors.
- **`exportAgentResultToR1pt()`**: Directly exports Phase 4 `Studio4EnrichmentResult` outputs into `.r1pt`.

---

## 4. Architectural Boundaries & Limitations

1. **No Browser `node:fs` Coupling**: All `src/lib/presentations/v4/` modules operate on in-memory `Uint8Array` buffers so client/Desktop/Android bridges never pull filesystem dependencies into browser bundles.
2. **Embedded Font Repository Baseline**: Consistent with `OFFLINE_FONT_INVENTORY`, `public/` bundles zero general display/body `.woff2` binaries by default; custom fonts require callers or Desktop/Android packs to supply verified local binaries + SPDX metadata via `AssetRegistry`.
3. **Host File UI / IPC Integration Deferred**: Existing Desktop `v3.1.0`, `mobile/`, Supabase database tables, and `Studio.tsx` toolbar/workspace constraints (`workspace-export.test.ts`) are intentionally preserved untouched in Phase 5; platform `.r1pt` file association, Share/Save dialogs, and native viewers belong to Phase 6.
