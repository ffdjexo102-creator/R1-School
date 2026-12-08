# Presentation IR v4 Specification (`r1-presentation-ir` v4)

**Implementation:** `src/lib/presentations/v4/ir.ts`, `src/lib/presentations/v4/v3-adapter.ts`

## 1. Purpose
Presentation IR v4 is the unified, strongly typed document contract bridging Studio editing, Agent R generation, `.r1pt` packaging, Windows Desktop playback, and Android WebView playback without replacing R1's existing v3 element model.

## 2. Document Root (`PresentationIRv4Schema`)
| Field | Type / Value | Responsibility |
|---|---|---|
| `format` | `'r1-presentation-ir'` | Document discriminator |
| `schemaVersion` | `4` | Strict integer IR version; versions `> 4` fail closed |
| `minCompatiblePlayerVersion` | SemVer (default `'4.0.0'`) | Oldest Studio/Player version required |
| `id`, `title`, `ownerId`, `metadata` | Preserved from v3 | Stable document identity + `migratedFromSchemaVersion` |
| `stage` | `StageConfigV4` | Canvas resolution (`1280×720` primary or `1920×1080`), safe area, grid, scaling |
| `theme` | `ThemeRefV4` | Theme ID, inline `ThemeSpecV4`, and preserved `legacyTheme` |
| `assets` | `LocalAssetManifest` | Content-addressed binary asset registry (`manifestVersion: '1.0.0'`) |
| `runtime` | `RuntimeRequirementsV4` | Primary (`waapi-css`), orchestrator (`hyperframes`), `embeddedFallback` |
| `slides` | `SlideV4[]` (max 200) | Ordered slide definitions |
| `story`, `settings`, `sharing`, `comments` | Preserved from v3 | Narrative context, grid preferences, link sharing (scrubbed on `.r1pt` export), comments |

## 3. Slide Structure (`SlideV4Schema`)
Each slide composes cleanly into explicit layers:
1. **`layers` (`SlideLayer[]`)**: Ordered layer stack (`background`, `scene`, `elements`, `overlay`, `audio`) with unique IDs and `zIndex`.
2. **`scene` (`SceneDefinition`)**: Optional authored scene layer specifying `engine` (`'hyperframes' | 'r1-html' | 'native-only'`), `compositionId`, native dimensions (`stageWidth`, `stageHeight`), `fps`, `durationMs`, optional packaged `entrypointPath` (`scenes/*.html`), `variables`, and sanitized `source`.
3. **`elements` (`ElementV4[]`)**: All 37 v3 `COMPONENT_KINDS` extended with optional `layerId`, `assetRef`, and element-level `waapiTracks`.
4. **`animation` (`SlideAnimationMetadata`)**: Runtime selector (`'waapi-css' | 'css-only' | 'hyperframes-seekable'`), monotonic step `fragments` (`FragmentCue[]`), deterministic `tracks` (`KeyframeTrack[]`), and `reducedMotion` behavior.
5. **`transitionSpec` (`TransitionSpecV4`)**: Normalized transition parameters (`kind`, `runtime`, `durationMs`, `easing`, `sound`, `fallbackTransitionKind`).

## 4. Security Invariants in IR v4
- **Forbidden Markup Guard:** `assertNoRawMarkup` rejects inline DOM/markup keys anywhere outside sanctioned `scene.source` and `element.code`. IR object keys explicitly avoid reserved DOM property names (`insetTop`/`insetRight`/`insetBottom`/`insetLeft` instead of `top`/`right`/`bottom`/`left`, and `KeyframeProperty` `{ prop, value }` pairs).
- **Scene Boundary Validation:**
  - `engine === 'r1-html'` enforces unmodified v3 `sanitizeSlideSource`.
  - `engine === 'hyperframes'` enforces strict disallowance of `<script>`, `<iframe>`, `on*=` attributes, `javascript:` URIs, `@import`, `expression()`, external `https?://` CSS/HTML URLs, and disallowed JS APIs via `checkCustomJs`.
- **Sharing Secret Scrubbing:** `stripSharingSecretsV4` strips `sharing.token`, `tokenHash`, and `shareId` before any `.r1pt` export.

## 5. Compatibility & v3 Migration Adapter
| Input `schemaVersion` | Handler | Behavior |
|---|---|---|
| Absent / `1` / `2` / `3` | `readV3Presentation` + `adaptV3ToV4` | Migrates through existing v3 chain, adapts losslessly into IR v4, preserves all elements, `slide.source`, groups, charts, tables, notes, animations, and reports remote URL warnings |
| `4` | `parsePresentationIRv4` | Direct schema + semantic + scene validation |
| `> 4` or invalid | Fails closed | Throws explicit version error — never silently reinterprets future documents |

Backward compatibility is verified via `projectV4ToV3Compat`, which maps IR v4 back to a valid v3 `Presentation` while warning when v4-only WAAPI tracks or HyperFrames timing features cannot be expressed in v3.
