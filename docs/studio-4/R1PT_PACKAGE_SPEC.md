# `.r1pt` Package Format Specification (`r1pt` v1.0.0)

**Implementation:** `src/lib/presentations/v4/package-contract.ts`, `src/lib/presentations/v4/package-security.ts`, `src/lib/presentations/v4/r1pt-export-pipeline.ts`, `src/lib/presentations/v4/r1pt-package-io.ts`

## 1. Archive Identity
- **File Extension:** `.r1pt`
- **Filename Sanitizer:** `r1ptFilename(title)` normalizes filesystem-unsafe characters and appends `.r1pt`.
- **Media Type (MIME):** `application/vnd.r1.presentation+zip`
- **Container:** Deterministic standard ZIP archive using `platform: 'UNIX'`, fixed UTC entry timestamp `2026-01-01T00:00:00.000Z` (`R1PT_DETERMINISTIC_ZIP_DATE`), `STORE` (uncompressed) for `mimetype` (written first) and pre-compressed media binaries (`assets/*`, `thumbnails/*`), and `DEFLATE` level 6 for canonical JSON, CSS, Markdown, HTML, and SVG payloads.

## 2. Canonical Package Layout
```text
presentation.r1pt (ZIP archive)
├── mimetype                          # Uncompressed MIME type: application/vnd.r1.presentation+zip
├── META-INF/
│   ├── signature.json                # Optional detached Ed25519 signature over canonical manifest.json
│   └── licenses/
│       ├── fonts.json                # Font license & offline fallback manifest (R1ptFontLicensesManifest)
│       └── <slug>-<hash>-license.txt # Per-font SPDX/copyright notice files
├── manifest.json                     # Canonical package manifest (versions, runtime, sorted file SHA-256 index)
├── presentation.json                 # Canonical Presentation IR v4 (single editable source of truth, share tokens stripped)
├── theme/
│   ├── theme.json                    # Compiled ThemeSystem artifact (tokens, typography, layout, motion, contrast)
│   ├── theme.css                     # Deterministic offline CSS custom properties & reduced-motion rules
│   └── frame.md                      # Theme brief for Agent R / inspection
├── scenes/
│   └── slide-*.html                  # Optional HyperFrames composition scenes
├── timeline/
│   ├── timeline.json                 # Compiled PresentationTimeline snapshot for PlaybackController
│   └── choreography.json             # Slide transitions, fragment cues, and tracks index
├── integrity/
│   └── integrity.json                # SHA-256 package cross-index (IR, theme, CSS, timeline, fonts, assets)
├── player/
│   └── index.html                    # Optional embedded fallback offline viewer
├── assets/
│   ├── images/<16hex>.<ext>          # Content-addressed raster images
│   ├── graphics/<16hex>.svg          # Sanitized vector SVGs
│   ├── fonts/<16hex>.<woff2|...>     # Verified redistributable Latin & Arabic fonts
│   ├── audio/<16hex>.<ext>           # Audio tracks/cues
│   └── video/<16hex>.<ext>           # Video clips
└── thumbnails/
    ├── cover.webp
    └── slides/slide-*.webp
```

## 3. Manifest Contract (`manifest.json`)
`buildCanonicalR1ptManifest()` computes SHA-256 + `byteLength` for every payload file, enforces unique case-insensitive paths, forbids listing `manifest.json` or `META-INF/signature.json` inside `files[]`, sorts `files[]` lexicographically by `path`, and serializes cleanly with `canonicalizeJsonBytes()`.

| Field | Contract |
|---|---|
| `format` | `'r1pt'` |
| `formatVersion` | SemVer (current `'1.0.0'`) |
| `minReaderFormatVersion` | Minimum `.r1pt` reader SemVer (default `'1.0.0'`) |
| `minCompatiblePlayerVersion` | Minimum Studio / Player SemVer (default `'4.0.0'`) |
| `presentationSchemaVersion` | `4` (matches `IR_V4_SCHEMA_VERSION`) |
| `runtime` | `{ primary: 'waapi-css', orchestrator: 'hyperframes', embeddedFallback: 'css-static' \| 'waapi-lite', requiredCapabilities, optionalCapabilities }` |
| `entrypoints` | `{ ir: 'presentation.json', theme?, themeCss?, themeBrief?, timeline?, choreography?, integrity?, fontLicenses?, offlinePlayer?, coverThumbnail? }` |
| `files` | Canonically sorted list of `{ path, sha256, byteLength, mimeType, role }` |

## 4. Compatibility & Embedded Fallback (ADR-009)
`checkR1ptCompatibility(manifest, options)` enforces:
1. Fail closed if `parseSemver(manifest.formatVersion).major > 1` (`unsupported_format_major`).
2. Fail closed if reader `< minReaderFormatVersion` (`reader_too_old`) or player `< minCompatiblePlayerVersion` (`player_too_old`).
3. If a `requiredCapability` is missing on the target surface, engage `mode: 'embedded-fallback'` when `offlinePlayer` (`player/index.html`) and `embeddedFallback` capability exist; otherwise reject (`missing_required_capability`).

## 5. Resource Limits (`R1PT_LIMITS`)
| Profile | Max ZIP Size | Max Uncompressed Total | Max Entry | Max Entries | Max Compression Ratio |
|---|---|---|---|---|---|
| `desktop` | 150 MiB | 250 MiB | 64 MiB | 1000 | 100:1 |
| `mobile` | 75 MiB | 120 MiB | 32 MiB | 800 | 100:1 |

## 6. Safe Verification & Extraction Sequence
Untrusted packages pass through `verifyR1ptPackageBuffer()` strictly in this order **before** payload execution:
1. Archive byte cap & ZIP magic header check.
2. Zip-Slip (`unsafeOriginalName` + `name` inspection), symlink (`0o120000` mode check), and case-collision rejection.
3. Bounded streaming read of `manifest.json` (`<= maxManifestBytes`) and schema parse.
4. Format & player compatibility evaluation.
5. Ed25519 signature verification over re-canonicalized `manifest.json` against `trustStore` (rejecting unsigned packages unless `allowUnsignedLocal: true`, which marks `trustState: 'unsigned-local'`).
6. Zero-stray-entry check (archive cannot hold undeclared files).
7. Bounded streaming decompression + exact byte-length + exact SHA-256 check on every file in `manifest.files`.
8. Validation of `mimetype`, `presentation.json` (`validatePresentationIRv4`), binary magic headers, and `auditPresentationAssets()`.
