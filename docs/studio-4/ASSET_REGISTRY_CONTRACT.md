# Asset Registry & Integrity Contract (Phase 1)

**Implementation:** `src/lib/presentations/v4/asset-registry.ts`

## 1. Goals
1. Eliminate offline fragility caused by expiring Supabase signed HTTPS URLs inside slide JSON.
2. Assign deterministic, content-addressed IDs independent of original filenames or storage providers.
3. Validate actual binary headers and MIME consistency for all five media categories.
4. Enforce font embedding license compliance (ADR-007) and pre-packaging audit checks.

## 2. Supported Categories & Binary Magic Rules
| Category | MIME Types | Magic / Structural Verification | Max Size |
|---|---|---|---|
| `image` | `image/png`, `image/jpeg`, `image/webp`, `image/gif` | Reuses `@/lib/files/image-magic` `inspectRasterImage()` (IHDR / SOF / VP8 / GIF headers + dimensions) | 25 MiB |
| `graphic` | `image/svg+xml` | Well-formed standalone `<svg>` document rejecting `<script>`, `on*=`, `<foreignObject>`, `<iframe>`, `javascript:`, `@import`, `expression()`, and external `https?://` URLs | 5 MiB |
| `font` | `font/woff2`, `font/woff`, `font/ttf`, `font/otf` | Magic headers (`wOF2`, `wOFF`, `0x00010000`/`true`, `OTTO`) + `FontLicenseMetadata` check | 10 MiB |
| `audio` | `audio/mpeg`, `audio/wav`, `audio/ogg`, `audio/mp4` | `ID3` or MPEG sync frame, `RIFF....WAVE`, `OggS`, ISO BMFF `ftyp` (`M4A ` / `.m4a`) | 30 MiB |
| `video` | `video/mp4`, `video/webm` | ISO BMFF `ftyp` box bounds / EBML `webm` header | 50 MiB |

Any conflict between a non-generic declared MIME type and sniffed binary magic is rejected with `mime_mismatch`.

## 3. Content Addressing & Package Paths
- **Digest:** Lowercase 64-character SHA-256 hex digest of raw bytes (`sha256Hex`).
- **Asset ID:** `asset_<first-16-hex-of-sha256>` (valid `stableId`). Duplicate binary registrations deduplicate automatically.
- **Canonical Package Path:**
  - `assets/images/<16hex>.<ext>`
  - `assets/graphics/<16hex>.<ext>`
  - `assets/fonts/<16hex>.<ext>`
  - `assets/audio/<16hex>.<ext>`
  - `assets/video/<16hex>.<ext>`

## 4. Font License Contract (ADR-007)
Fonts embedded in `.r1pt` require `FontLicenseMetadata`:
```ts
{
  spdx: string;                 // e.g., "OFL-1.1", "Apache-2.0"
  embeddable: boolean;          // must be true
  redistributionAllowed: boolean; // must be true
  family?: string;
  copyrightNotice?: string;
  licenseFileRef?: string;
}
```
Attempting to register a font with `embeddable: false` or `redistributionAllowed: false` throws immediately; auditing a deck with an unattested font fails pre-packaging (`missing_font_license`).

## 5. Offline Local Resolution & Pre-Packaging Audit
- `AssetRegistry.resolveLocalRef(ref)` resolves assets strictly from memory/local extracted bytes (`verifyHash: true` by default) — **zero Supabase or HTTP fetches**.
- `auditPresentationAssets(doc, registry)` detects and blocks packaging when:
  - Referenced assets or binaries are missing (`missing_asset`, `missing_binary`).
  - Stored bytes fail byte-length, SHA-256, or magic-header checks (`integrity_mismatch`, `category_mismatch`).
  - Remote `https?://` URLs remain on images or backgrounds without a bound local `assetRef` (`unresolved_remote_url`).
  - Fonts lack valid embedding/redistribution rights (`missing_font_license`, `disallowed_font_license`).
  - Unreferenced assets in the registry emit a non-blocking `orphaned_asset` warning.
