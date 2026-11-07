# DeckCraft → R1 Feature Mapping & Integration Plan

Legend: **Existing** (already in R1) · **Partial** (present, needs parity work) · **Missing** (not in R1) · **Approx** (browser approximation) · **Excluded** (desktop-only / not transferable; documented).

## Mapping (by area)

| DeckCraft capability (engine-verified) | R1 status | Integration strategy (preserve R1) | Risk |
|---|---|---|---|
| File new/open/save/saveAs/template, bytes | Existing/Partial | R1 has its own persistence + portable `.r1presentation` + versioning; keep as source of truth. `.deckcraft` native format = Excluded; PPTX via web pipeline. | Low |
| Export png/jpeg/pptx/outline/pdf/gif, render, color picker | Partial | Keep existing export route/HTML/portable; add/extend render/PNG paths incrementally; GIF = Excluded/Approx (heavy in-browser). Eyedropper = browser API where available. | Med |
| Undo/redo, clipboard (incl. paste special scopes) | Existing | R1 validated history/commitExternal; preserve. Rich paste-special = Partial extension. | Low |
| Slide CRUD/layouts/reset/hide/notes/rename/reorder/sections/outline/reuse/zoom | Existing/Partial | Core exists in schema/ops/UI. Sections, reuse-slides, summary/section zoom, full layout parity = additive. | Low/Med |
| 180 shape presets + connectors + adjust/smooth/freeform/edit points/merge | Partial/Missing | R1 has base shape kinds & transforms. Add preset registry + SVG geometry incrementally (backward-compatible `kind`/appearance extensions or `shapePreset` metadata); boolean merge/edit-points = P2 (path libs). | Med/High |
| Fill/line/effects (gradient/pattern/pic/3D/bevel/material)/quick styles | Partial | CSS/SVG covers fills/strokes/shadows/reflection/glow. 3D bevel/material/lighting = Approx. | Med |
| Picture crop/adjust/bg remove/recolor/styles/artistic/compress | Partial | R1 has image slots/crop-ish behavior? Canvas filters for adjust/artistic; bg remove = heuristic Approx; compress = canvas re-encode. | Med |
| Arrange align/distribute/z/group/selection/lock/visible/guides | Existing/Partial | Geometry/ops/UI exist; expand parity (distribute-to, reorder panel) additively. | Low |
| Text engine (IME, rich runs, para, bullets/numbering, tabs, columns, warp, RTL, painter, find/replace, fonts) | Partial | R1 rich text exists; text warp = SVG Approx; system font rescan = Excluded; find/replace UI = additive. | Med |
| Tables (full grid ops, draw/erase borders) | Partial | R1 table model/edit exists; merge/split/draw-erase/banded styles = additive ops+UI. | Med |
| Charts (types/options/data incl. advanced) | Partial | R1 chart elements exist; extend type/options mapping; advanced stats charts = P2. | Med |
| SmartArt (many layouts, convert, picture nodes) | Missing | Large template/layout engine; P2 additive component kind/renderer with graceful degradation. | High |
| Themes/variants/fonts/effects/background/slide size/header-footer | Partial | R1 themes exist; extend variant/background/header-footer/master inheritance additively. | Med |
| Masters (slide/handout/notes), layouts, placeholders, preserve | Partial/Missing | Additive schema+render inheritance; handout/notes = P2. | Med/High |
| Design ideas | Missing | Heuristic/AI suggestions; P2, can leverage existing AI. | Med |
| Transitions (49 kinds, options, sound, timing, applyAll) | Partial | R1/DeckCraft subset mapped to CSS. **Implemented in this pass:** extend accepted kinds/gallery + mappings/approximations so all engine ids resolve (no broken/unknown state), preserving existing. 3D/page effects = Approx. | Low |
| Animations (entrance/emphasis/exit, 100+, motion paths, media, triggers, painter, text build) | Partial | Subset shipped. **Implemented in this pass:** broaden gallery/motion mappings toward catalog (additive). Motion-path offset-path/text-by-char = incremental; media-call actions = Approx. | Med |
| Media (audio/video options, poster, trim/fade) | Partial | HTMLMediaElement; trim/fade = Approx/limited. | Med |
| Comments, spelling/thesaurus, compare, accessibility | Partial/Missing | Comments = additive model/UI/API; spelling uses browser; compare/accessibility = heuristic P2. | Med |
| Slideshow (modes, range, custom show, kiosk/browsed, timings) | Partial | R1 has PresentationMode (fullscreen) — extend setup/range/custom show additively. | Low/Med |

## Conflicts with R1 (resolution rule)
- R1 behavior/data/APIs win. Integrate by extending schema/ops with optional fields, tolerant readers, and fallbacks; never remove/rename existing persisted meanings.

## Isolation strategy
- Localized changes in `src/lib/presentations/{schema,deckcraft,motion,ops}` and feature UI, covered by targeted tests; no shared infra/global refactors; docs in `docs/deckcraft-integration/`.