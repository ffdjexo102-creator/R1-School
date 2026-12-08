# Architecture Decision Records — R1 Presentation Studio 4.0 (Phase 1)

**Status:** Approved Baseline (2026-12-06)  
**Scope:** R1 Presentation Studio 4.0 Foundation & Contracts

This document records the approved Architecture Decision Records (ADRs) governing Presentation Studio 4.0 across Web, Windows Desktop (Electron), and Android (Expo / React Native).

---

## ADR-001 — Primary Animation Runtime: WAAPI + CSS
- **Decision:** Use the standard Web Animations API (`element.animate()`) + CSS Keyframes (`waapi-css`) as the primary element and stage animation runtime.
- **Rationale:** Zero licensing encumbrances across visual editors on Desktop and Android (avoiding commercial visual-builder licensing restrictions tied to proprietary runtimes), native hardware compositing in Chromium and Android WebView, and full deterministic seek control (`Animation.currentTime`).
- **Contract Location:** `src/lib/presentations/v4/ir.ts` (`SlideAnimationMetadataSchema`, `KeyframeTrackSchema`), `src/lib/presentations/v4/theme-stage.ts` (`ThemeMotionV4Schema`).

## ADR-002 — Scene Timing & Orchestration: HyperFrames
- **Decision:** Integrate HyperFrames (`heygen-com/hyperframes`, Apache-2.0) for multi-track scene timing, composition DOM (`data-composition-id`, `data-start`, `data-duration`), and slideshow beat/fragment cues without replacing R1's existing structured `ElementView` layer.
- **Rationale:** Preserves HTML/CSS/JS as the presentation foundation while gaining deterministic frame seeking and structured motion composition without introducing Remotion or requiring Three.js.
- **Contract Location:** `src/lib/presentations/v4/ir.ts` (`SceneDefinitionSchema`, `FragmentCueSchema`).

## ADR-003 — Stage Geometry: 1280×720 Primary with 1920×1080 Support
- **Decision:** Preserve `1280×720` (`hd-720p`, `16:9`) as the primary IR coordinate stage while explicitly supporting `1920×1080` (`fhd-1080p`, `16:9`) stages and automatic aspect-locked scaling (`computeSubCompositionScale`) for `1920×1080` HyperFrames scenes.
- **Rationale:** Keeps 100% coordinate compatibility across every existing v1–v3 slide, Desktop canvas, and Android touch editor while seamlessly mounting 1080p HyperFrames compositions (`1280 / 1920 = 2/3` uniform scale).
- **Contract Location:** `src/lib/presentations/v4/theme-stage.ts` (`PRIMARY_STAGE_WIDTH`, `FHD_STAGE_WIDTH`, `computeResponsiveStageTransform`, `computeSubCompositionScale`).

## ADR-004 — Coexistence & Preservation of Desktop v3.1.0 & Existing v3 Stack
- **Decision:** Keep existing `src/lib/presentations/schema.ts` (`PRESENTATION_SCHEMA_VERSION = 3`), `themes.ts`, `custom-code.ts`, and uncommitted R1 Desktop v3.1.0 files completely intact during Phase 1, isolating v4 foundation contracts in `src/lib/presentations/v4/`.
- **Rationale:** Zero regressions to shipped presentation authoring/sharing/desktop flows while v4 contracts are hardened and tested independently.

## ADR-005 — Offline Local Presentations Without Authentication
- **Decision:** Local `.r1pt` packages and offline player surfaces operate cleanly without internet connectivity or Supabase authentication sessions.
- **Contract Location:** `src/lib/presentations/v4/package-security.ts` (`RUNTIME_PERMISSIONS.offlinePlayerHost`), `src/lib/presentations/v4/asset-registry.ts`.

## ADR-006 — Cloud Sync & AI Require Authentication
- **Decision:** Agent R generation, cloud persistence (`presentations` table), and link-sharing endpoints remain strictly gated behind Supabase authentication (`RUNTIME_PERMISSIONS.offlinePlayerHost.allowCloudSyncWithoutAuth = false`).

## ADR-007 — Embedded Fonts Must Respect Licensing & Redistribution Rules
- **Decision:** Theme fonts embedded into `.r1pt` packages must carry explicit SPDX licensing and `embeddable: true` + `redistributionAllowed: true` attestations in both `AssetRecord.license` and `ThemeTypographyV4.fontAssets`.
- **Rationale:** Prevents unlawful redistribution of commercial desktop fonts inside portable ZIP packages.
- **Contract Location:** `src/lib/presentations/v4/asset-registry.ts` (`FontLicenseMetadataSchema`, `auditPresentationAssets`).

## ADR-008 — SHA-256 Integrity & Ed25519 Digital Signatures
- **Decision:** Every file inside `.r1pt` carries a SHA-256 digest and byte count in canonical `manifest.json`; packages are signed via detached Ed25519 signatures (`META-INF/signature.json`) verified exclusively against an application-controlled trust store before extraction or scene execution.
- **Contract Location:** `src/lib/presentations/v4/canonical-json.ts`, `src/lib/presentations/v4/package-contract.ts`, `src/lib/presentations/v4/signing.ts`.

## ADR-009 — Hybrid Runtime with Embedded Fallback
- **Decision:** Packages declare both primary runtime capabilities (`waapi-css`, `hyperframes`) and a deterministic `embeddedFallback` (`css-static` or `waapi-lite`) alongside an optional self-contained `player/index.html` entrypoint so degraded mobile WebViews or older minor players still render cleanly.
- **Contract Location:** `src/lib/presentations/v4/package-contract.ts` (`checkR1ptCompatibility`).

## ADR-010 — Local Editable Projects as Source; `.r1pt` as Exported Package
- **Decision:** Live authoring happens on `PresentationIRv4` project state (`presentation.json` + local/cloud `AssetRegistry`); `.r1pt` is the immutable, self-contained, integrity-verified ZIP distribution package generated from an audited IR v4 project.

## ADR-011 — Adapters & Deterministic Migrations for Backward Compatibility
- **Decision:** Legacy `v1`, `v2`, and `v3` documents remain readable via unmodified v3 migration/validation gates (`readV3Presentation`) and adapt losslessly into IR v4 (`adaptV3ToV4`), while future schema versions (`> 4`) fail closed.
- **Contract Location:** `src/lib/presentations/v4/v3-adapter.ts`.
