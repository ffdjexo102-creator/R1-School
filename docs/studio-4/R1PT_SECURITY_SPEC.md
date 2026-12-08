# R1 Presentation Studio 4.0 — `.r1pt` Security & Integrity Specification

**Implementations:**
- [`r1pt-zip-audit.ts`](../../src/lib/presentations/v4/r1pt-zip-audit.ts)
- [`package-security.ts`](../../src/lib/presentations/v4/package-security.ts)
- [`signing.ts`](../../src/lib/presentations/v4/signing.ts)
- [`asset-registry.ts`](../../src/lib/presentations/v4/asset-registry.ts)

---

## 1. Zero-Trust Packaging Threat Boundary

Every imported `.r1pt` file is treated as **untrusted binary input**. Verification runs strictly inside `verifyR1ptPackageBuffer()` before any scene executes, assets decode into DOM URLs, or state replaces a workspace document. No imported script or HTML runs inside the host application origin.

---

## 2. Raw Binary ZIP Audit (Pre-JSZip)

Standard JavaScript ZIP readers (including JSZip) overwrite duplicate paths silently in `zip.files`. To close ZIP-level smuggling and polyglot vectors, [`inspectRawZipArchive()`](../../src/lib/presentations/v4/r1pt-zip-audit.ts) inspects the raw archive structure BEFORE `JSZip.loadAsync`:

| Security Control | Rejected Condition | Failure Code |
| :--- | :--- | :--- |
| **Container Size & Signature** | `byteLength > maxCompressedBytes`; missing `PK\x03\x04` / `PK\x05\x06` | `archive_too_large` / `not_a_zip` |
| **EOCD Integrity** | Truncated `< 22B`, missing/unaligned EOCD, trailing garbage bytes, multi-disk, ZIP64 overflow sentinels | `malformed_zip` |
| **Encrypted Entries** | General purpose bit flag bit 0 (`0x0001`) set | `encrypted_entry` |
| **Compression Method** | Any compression method outside `0` (`STORE`) and `8` (`DEFLATE`) | `malformed_zip` |
| **LFH vs CDH Parity** | Local File Header signature invalid, payload bounds overrun, or `lfhName !== cdhName` | `malformed_zip` |
| **Symbolic Links** | POSIX external attribute symlink bit `(externalAttr >>> 16) & 0o170000 === 0o120000` | `symlink_forbidden` |
| **Zip-Slip / Allowlist** | `../`, `..\`, `/abs`, `C:\`, `%2e%2e`, control/BiDi chars, `//`, or paths outside `.r1pt` allowlist | `zip_slip` |
| **Exact Duplicate Entries** | Two Central Directory records sharing an identical path | `duplicate_entry` |
| **Case Collisions** | Paths colliding under case-insensitive normalization (Windows/Android safety) | `case_collision` |
| **Entry & Zip-Bomb Quotas** | `fileCount > maxEntryCount`; `uncompressedSize > maxSingleEntryBytes`; cumulative total `> maxUncompressedBytes`; ratio `> 100:1` above `16 KiB` | `too_many_entries` / `zip_bomb` |

Desktop defaults (`R1PT_LIMITS.desktop`): `150 MiB` compressed, `250 MiB` uncompressed, `64 MiB` single entry, `1000` entries, `100:1` compression ratio.
Mobile defaults (`R1PT_LIMITS.mobile`): `75 MiB` compressed, `120 MiB` uncompressed, `32 MiB` single entry, `800` entries, `100:1` compression ratio.

---

## 3. Streaming Decompression, Integrity & Payload Safety

1. **Bounded Streaming Decompression**: `readZipEntryBounded()` enforces `maxManifestBytes`, `maxPresentationJsonBytes`, `maxSignatureBytes`, `maxSingleEntryBytes`, `remainingTotalBytes`, and live `100:1` stream ratio on every read chunk.
2. **Zero Stray Archive Entries**: Any ZIP file entry outside `manifest.files` (besides `manifest.json` and `META-INF/signature.json`) is rejected with `unlisted_archive_entry`.
3. **Exact Length & SHA-256 Digest**: Every declared file in `manifest.files` must match `byteLength` and `sha256` exactly (`size_mismatch`, `hash_mismatch`), and `extractR1ptPackage()` cross-checks `integrity/integrity.json` against `presentation.json`, `theme/*`, `timeline/timeline.json`, `META-INF/licenses/fonts.json`, and all `assetDigests`.
4. **MIME, Executable & Network Scanning**:
   - `mimetype` must equal `application/vnd.r1.presentation+zip`.
   - `inspectAssetBinary()` validates binary magic bytes for PNG/JPEG/WebP/GIF, sanitized SVGs (blocking `<script>`, `<foreignObject>`, `on*=`, remote URLs), WOFF2/WOFF/TTF/OTF fonts, WAV/OGG/MP3/MP4 audio/video.
   - `scanOfflinePayloadSafety()` blocks native executable magic (`MZ` PE, `\x7fELF`, Mach-O, `#!` shebangs) across archive payloads and blocks `@import`, `https?://`, `//host`, `fetch(`, and `XMLHttpRequest` inside `theme/theme.css`, `scenes/*`, and `player/*`.
5. **IR v4 & Asset Audit**: Validates `presentation.json` with `parsePresentationIRv4()` and `validatePresentationIRv4({ strictAssetRefs: true })`, followed by `AssetRegistry.fromLocalManifest()` and `auditPresentationAssets()`.

---

## 4. Cryptography: SHA-256 Integrity vs Ed25519 Publisher Authenticity

Studio 4.0 explicitly separates **content integrity** from **publisher authenticity**:

- **SHA-256 Integrity (`integrityReport`)**: Proves the package bytes have not been corrupted or altered relative to `manifest.json` and `integrity/integrity.json`. Always enforced, even for local unsigned exports.
- **Ed25519 Publisher Authenticity (`authenticity`)**: Uses domain-separated detached signatures (`R1PT-MANIFEST-SIG-V1\n` + canonical UTF-8 `manifest.json` bytes) in `META-INF/signature.json`, verified strictly against an application-controlled `R1ptTrustStore` (`official-r1`, `institution`, `user-pinned`).
  - Embedded public keys or certificates (`publicKey`, `publicKeyPem`, `jwk`, `certificate`, `x5c`) inside `signature.json` are immediately rejected (`embedded_public_key_forbidden`).
  - Key lifecycle supports `active`, `revoked`, and `[notBefore, notAfter]` windows.
  - Private signing keys are **never** bundled in client code; export accepts keys strictly via `R1ptSigningConfig` (`mode: 'none' | 'optional' | 'required'`, using runtime key resolution) and cleanly surfaces `signingStatus: 'signing-key-unavailable'` under `'optional'` mode when unavailable.
- **Verification Modes (`signaturePolicy`)**:
  - `'require-trusted'` (default unless `allowUnsignedLocal: true`): Rejects missing or untrusted signatures.
  - `'allow-unsigned'`: Accepts missing `signature.json` as `trustState: 'unsigned-local'`, while still rejecting malformed/tampered/untrusted signatures if a signature file is present.
  - `'inspect-only'`: Verifies SHA-256 integrity strictly while recording exact `authenticity.status` (`'verified-publisher'`, `'unsigned'`, `'untrusted-key'`, `'revoked-key'`, `'expired-key'`, `'not-yet-valid-key'`, `'invalid-signature'`, `'malformed-signature'`, `'embedded-key-rejected'`) without trusting unverified keys.

---

## 5. Sandbox Execution Contract

- `SCENE_SANDBOX_FLAGS`: `'allow-scripts'` ONLY (forbids `allow-same-origin`, `allow-top-navigation`, `allow-popups`, `allow-forms`, `allow-modals`).
- `buildSceneCspHeader()`: Enforces `default-src 'none'`, `connect-src 'none'`, `img-src 'self' data: blob:`, `font-src 'self' data: blob:`, `media-src blob: data:`, `frame-src 'none'`, `object-src 'none'`.
- `RuntimeBridgeMessageSchema`: Requires session `nonce` authentication on all `r1-host` <-> `r1-scene` messages.
