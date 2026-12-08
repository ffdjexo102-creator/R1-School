# `.r1pt` & Studio 4.0 Security Threat Model (Phase 1)

**Implementation:** `src/lib/presentations/v4/package-security.ts`, `src/lib/presentations/v4/package-contract.ts`, `src/lib/presentations/v4/ir.ts`

## 1. Threat Actors & Attack Surfaces
Untrusted `.r1pt` archives received via file shares, email, Android intents, or web uploads expose four primary boundaries:
1. **ZIP Container Parser & Extractor** (host filesystem / memory).
2. **Manifest & Cryptographic Verification Boundary** (identity / provenance / tampering).
3. **Media & Scene Content Sanitizer** (SVG/HTML/CSS/JS payloads).
4. **Runtime Scene Execution Sandbox & Bridge** (Chromium Electron / Android System WebView).

## 2. Threat Matrix & Enforced Controls
| Threat | Attack Vector | Phase 1 Defense & Contract |
|---|---|---|
| **Zip-Slip Path Traversal** | `../../etc/passwd`, `..\`, `/abs`, `C:\`, `%2e%2e`, BiDi/null bytes, or raw central-directory `unsafeOriginalName` mismatch | `validatePackageEntryPath()` & `validatePackageDirectoryPath()` inspect BOTH `entry.unsafeOriginalName` and `entry.name` against a strict relative path allowlist. |
| **Symbolic Link Attack** | POSIX symlink mode `0o120000` pointing outside extract directory | `isZipSymlinkEntry()` rejects any entry with symlink bits in low or high 16 bits of `unixPermissions`. |
| **Windows Case Collision** | Archive carries both `scenes/Intro.html` and `scenes/intro.html` | Case-insensitive path set rejects duplicates (`case_collision`). |
| **Zip-Bomb / OOM DoS** | Highly compressed zero streams or forged ZIP size headers | `readZipEntryBounded()` streams chunks via `nodeStream`, aborting immediately on `maxSingleEntryBytes`, `remainingTotalBytes`, or `maxCompressionRatio` (`> 100:1` past 16 KiB). |
| **Post-Signing Tampering / Smuggling** | Modified asset bytes, stripped signature, or extra undeclared ZIP entry | `verifyR1ptPackageBuffer()` rejects unlisted entries (`unlisted_archive_entry`), validates signature over canonical manifest, and checks exact `byteLength` + SHA-256 on every file. |
| **Self-Signed / Spoofed Public Key** | Attacker signs rogue archive and embeds public key in `signature.json` | `verifyManifestSignature()` rejects embedded key fields (`embedded_public_key_forbidden`) and trusts ONLY keys in application `R1ptTrustStore`. |
| **XSS / Exfiltration via SVG or Scene** | `<script>`, `onload=`, `<foreignObject>`, `@import`, `fetch()`, or remote tracking pixel URLs | SVG inspector rejects scripts/events/external refs; IR v4 scene validator rejects dangerous markup & external `https?://` refs. |
| **Cross-Origin / IPC Privilege Escalation** | Compromised scene scripts reaching Electron IPC, cookies, local files, or network | Opaque-origin sandbox (`SCENE_SANDBOX_FLAGS = 'allow-scripts'`, NEVER `allow-same-origin` or `allow-top-navigation`) + zero-network CSP + nonce-authenticated bridge messages. |

## 3. Content Security Policy & Sandbox Boundaries
- **Required Iframe Sandbox:** `sandbox="allow-scripts"` (explicitly omitting `allow-same-origin`, `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals`).
- **CSP Baseline (`buildSceneCspHeader()`):**
  ```http
  default-src 'none'; script-src 'unsafe-inline' blob:; style-src 'unsafe-inline' blob:; img-src 'self' data: blob:; font-src 'self' data: blob:; media-src blob: data:; connect-src 'none'; frame-src 'none'; object-src 'none'; form-action 'none'; base-uri 'none'
  ```

## 4. Trusted Runtime Communication & Permissions
- **Bridge IPC (`RuntimeBridgeMessageSchema`):** All host-to-scene (`host:seek`, `host:state`) and scene-to-host (`scene:ready`, `scene:hotspot`, `scene:error`) messages carry `protocol: '1.0.0'`, explicit `source` discriminator, and a per-session cryptographic `nonce` verified via `validateRuntimeBridgeMessage()`.
- **Host Permission Separation (`RUNTIME_PERMISSIONS`):**
  - Offline `.r1pt` viewer/player requires **zero authentication** (`allowNetworkAuthRequired: false`).
  - Scene execution has **zero** filesystem, cookie/IndexedDB, IPC, window-open, or network fetch rights.
  - AI Agent (Agent R) and Supabase cloud sync remain blocked unless authenticated online (`allowCloudSyncWithoutAuth: false`, `allowAiAgentWithoutAuth: false`).
