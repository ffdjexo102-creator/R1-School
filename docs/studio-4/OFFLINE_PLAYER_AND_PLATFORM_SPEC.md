# R1 Presentation Studio 4.0 — Phase 6: Native Platform Integration & Offline Player Spec

## 1. Architecture Overview

Phase 6 connects Studio 4.0's `.r1pt` export and packaging contracts (Phases 1–5) to R1 Desktop (Electron), R1 Android (Expo / Storage Access Framework / hardened WebView), verified SIL OFL 1.1 offline fonts, and a dedicated unauthenticated offline player route (`/presentation/offline`).

---

## 2. Offline Verification & Cryptography

- **Browser-safe SHA-256 (`src/lib/presentations/v4/canonical-json.ts`)**: Pure TypeScript FIPS 180-4 implementation producing byte-identical lowercase 64-char hex digests across Node, Chromium, Electron renderer, and Hermes without `node:crypto` in browser bundles.
- **Browser WebCrypto Verifier (`src/lib/presentations/v4/r1pt-web-verifier.ts`)**:
  - Pre-scans raw ZIP headers via `inspectRawZipArchive()` (rejecting Zip-Slip, symlinks, encrypted entries, duplicates, case collisions, LFH/CDH mismatches, and Zip-Bombs).
  - Bounded streaming decompression (`entry.internalStream('uint8array')`) aborting immediately on size or compression-ratio overflow.
  - Detached Ed25519 signature verification (`META-INF/signature.json` over `R1PT-MANIFEST-SIG-V1\n` + canonical UTF-8 `manifest.json`) via `globalThis.crypto.subtle` against application-controlled keys (`R1ptTrustStore`). Embedded public keys inside signature envelopes are unconditionally rejected.
- **Trust & Integrity UX**:
  - `verified-publisher`: Valid Ed25519 signature matched to an active key in the application trust store.
  - `unsigned-local`: Valid ZIP & SHA-256 integrity across all declared files without a publisher signature.
  - `untrusted` (`untrusted-key`, `revoked-key`, `expired-key`, `invalid-signature`, `malformed-signature`, `embedded-key-rejected`): Explicitly surfaced; slide rendering is gated behind explicit user acknowledgment (or hard-rejected under strict signed-only policy).
  - `corrupted / malicious`: Refused prior to extraction with zero slide/scene mounting.

---

## 3. Desktop Native `.r1pt` Integration (Electron)

- **`desktop/r1pt-native.cjs`**:
  - Enforces `.r1pt` extension, 150 MiB limit, `PK` ZIP magic header verification, symlink rejection, UNC path denial, filename sanitization, and atomic `.tmp` + `rename` writes.
  - Never leaks host filesystem directories to the renderer (`fileName` basename only).
  - Refuses writing non-ZIP payloads (e.g., executables) even if requested over IPC.
- **`desktop/main.cjs` & `desktop/preload.cjs` & `desktop/menu.cjs`**:
  - Origin-verified IPC handlers (`r1:r1pt-open`, `r1:r1pt-save`, `r1:r1pt-consume-pending`) validate `event.sender === appView.webContents`, mainFrame, and `isAppUrl(...)`.
  - Cold-start `process.argv`, Windows `second-instance` launches, and macOS `open-file` stage the validated `.r1pt` package and navigate directly to `/presentation/offline?source=desktop`.
  - Menu adds `File -> Open .r1pt Presentation…` (`CmdOrCtrl+O`).
- **`desktop/electron-builder.yml`**:
  - Registers `.r1pt` file association (`application/vnd.r1.presentation+zip`).
- **Environment Limitation**: `node_modules/electron/dist/electron.exe` is not installed on this host, so Desktop handlers were verified directly in Vitest against real temporary files on disk while the Electron GUI binary launch remains to be verified during `npm run desktop:package`.

---

## 4. Android Native `.r1pt` Integration (Expo / Android SAF / Hardened WebView)

- **`mobile/src/features/presentations/r1pt-saf.ts`**:
  - Imports `.r1pt` via `expo-document-picker` (`copyToCacheDirectory: true`) and reads content URIs using Expo SDK 58 `File.bytes()` within a 75 MiB cap without requesting unrestricted external storage permissions.
  - Exports `.r1pt` via Android SAF `Directory.pickDirectoryAsync()` -> `dir.createFile(safeName, 'application/vnd.r1.presentation+zip')` -> `created.write(bytes)`.
- **`mobile/src/features/presentations/r1pt-mobile-package.ts`**:
  - Zero-dependency pure-TS RFC 1951 raw DEFLATE inflater (with streaming byte cap against Zip-Bombs), raw ZIP security auditor, and FIPS 180-4 SHA-256 verification.
  - Builds a self-contained zero-network WebView HTML player document (`connect-src 'none'`, embedded base64 `@font-face` fonts & images, Arabic `dir="rtl"` auto-detection, 1280×720 & 1920×1080 scaling, and WAAPI playback controls).
- **`mobile/src/features/presentations/components/AndroidOfflineR1ptPlayer.tsx` & `mobile/src/app/offline-presentation.tsx`**:
  - Mounted outside `Stack.Protected` so offline `.r1pt` playback requires zero sign-in (`ADR-005`).
  - Hardened WebView props: `originWhitelist={['about:blank', 'data:*']}`, `allowFileAccess={false}`, `allowUniversalAccessFromFileURLs={false}`, `mixedContentMode="never"`, and `onShouldStartLoadWithRequest` rejecting all `http(s)://` / `file://` URLs.
- **`mobile/app.json`**: Adds an additive `VIEW` intent filter for `application/vnd.r1.presentation+zip` / `.r1pt` without extra permissions.
- **Environment Limitation**: Physical Android device / emulator SAF testing was not executed here; Android SAF behavior, pure-TS DEFLATE extraction, and hardened WebView integration were verified via Mobile Jest and real Chromium execution of the generated HTML payload.

---

## 5. Dedicated Offline Player & Scene Sandbox (`src/features/presentations/`)

- **`/presentation/offline`** (`src/app/presentation/offline/page.tsx`) is exempted from middleware auth gating, `AppShell` workspace chrome, and `WelcomeGate` via `isOfflinePlayerPath` / `isAnonymousPresentationPath` in `src/lib/presentations/public-route.ts` (preserving `PUBLIC_SHARE_PATH_PREFIXES`).
- `next.config.mjs` applies an offline CSP header policy to `/presentation/offline` forbidding external CDN origins and third-party network connections (`connect-src 'none'` in production).
- **`SandboxedSceneFrame.tsx`** executes imported HyperFrames / `r1-html` scenes strictly inside `<iframe sandbox="allow-scripts" srcDoc={...}>` (never `allow-same-origin`) with `<meta http-equiv="Content-Security-Policy" content="... connect-src 'none' ...">` and nonce-scoped `postMessage` bridge validation.
- **`OfflineR1ptPlayer.tsx`** drives `PresentationPlaybackController` & `MotionRuntime`, resolving embedded fonts and binary images via `PackageAssetLoader` as local `data:` URLs, supporting play/pause/stop, fragment stepping, slide navigation, timeline scrubbing, playback speed (`0.5×–2×`), reduced-motion, Arabic RTL, and 1280×720 / 1920×1080 stage scaling.

---

## 6. Verified Offline Font Packs (SIL OFL 1.1)

Provisioned 8 verified `.woff2` binaries (with `wOF2` header magic & SHA-256 records in `src/lib/presentations/v4/font-packs.ts`) alongside verbatim SIL Open Font License v1.1 `LICENSE.txt` notices unpacked cleanly from official Fontsource npm packages:

| Family | Source Package | License | Subset / Weights | Path |
| --- | --- | --- | --- | --- |
| Inter | `@fontsource/inter@5.3.1` | `OFL-1.1` | Latin 400, 600, 700 | `public/fonts/inter/` |
| IBM Plex Sans Arabic | `@fontsource/ibm-plex-sans-arabic@5.3.1` | `OFL-1.1` | Arabic 400, 600, 700; Latin 400, 700 | `public/fonts/ibm-plex-sans-arabic/` |
