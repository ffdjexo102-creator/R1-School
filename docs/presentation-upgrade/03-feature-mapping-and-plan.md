# Feature Mapping & Safe Integration Plan

## Mapping (DeckCraft verified surface → R1)

| Area | DeckCraft evidence | R1 status | Strategy / risk |
|---|---|---|---|
| Slide CRUD, reorder, hide, nav, notes | slide.*, edit undo/redo/copy/paste/duplicate | **Already implemented** | Preserve; extend only compatibly. |
| Sections | section.add/rename/remove/move | **Partial/missing UI** (schema/doc model support not evident in inspected paths) | Add backward-compatible model + navigator UI only with migration/default safety; defer if risky. |
| Slide transitions gallery/options/timing/sound/apply-all | 49 transitions + option sets; timing/sound commands | **Partially implemented** (subset in `deckcraft.ts`; schema/ops support transition/option/duration/sound; motion maps subset) | Expand catalog + schema enums + motion fallbacks + UI controls incrementally; preserve existing ids/behavior. |
| Object animations (entrance/emphasis/exit/path), triggers, reorder, painter, text build params | 107 effects + `start/duration/delay/repeat/rewind/trigger/textBuild/path` params | **Partially implemented** (strong base; subset gallery; path/media-call mapping incomplete) | Expand defs/mappings and inspector controls; map unsupported motion paths/media-calls to safe fallbacks with explicit status. |
| Themes/templates/variants/background | 8 themes, schemes, templates, browse .pptx/.thmx | **Partially implemented** | Reuse R1 themes; add compatible DeckCraft theme presets/import adapters carefully; no .thmx/.potx runtime dependency. |
| Shapes/presets/connectors/freeform/edit points/merge | 37 shape commands, shape.presets, boolean/connect/freeform/point ops | **Partially implemented** | Prioritize safe registry/canvas enhancements; isolate complex geometry editors; document unsupported precision gaps. |
| Pictures/media/audio/video | insert + crop/adjust/recolor/style/remove-bg/transparent color; media playback/trim/fade | **Partially implemented** | Extend inspector tools using browser Canvas/CSS/Media APIs; trim/fade as metadata+playback where feasible; no destructive asset ops. |
| Tables/charts/SmartArt | insert/chart type-data-options; table ops; SmartArt nodes/layout/style/colors/convert | **Partially implemented** | Preserve current engines; incremental command/UI parity; complex SmartArt/PPTX fidelity documented. |
| Guides/grid/align/distribute/selection pane | guide.*, arrange.*, selection.* | **Partial** | Add non-breaking overlay/inspector affordances; avoid canvas regression. |
| Masters/layouts/handout/notes placeholders | view.*master, master.*, handout/notes placeholders | **Missing/partial** | High schema/UI risk; implement minimal compatible metadata/views or document if it threatens stability. |
| Comments/review/accessibility/spelling/show setup | comment.*, review.*, show.* | **Partial** (comments model/sharing exist; review/show options limited) | Integrate browser-native checks and presenter options without changing ownership/auth flows. |
| Import/export breadth | pptx/deckcraft/outline/rtf/pdf/gif; reuse slides; recovery | **Partial** | Preserve R1 import/export; add adapters/fallbacks where safe; never depend on DeckCraft EXE. |

## Implementation Order (incremental, regression-safe)
1. **Foundation (this pass)**: deliverables + expand transition/animation catalogs & mappings to verified DeckCraft IDs/options with backward-compatible schema support and graceful fallbacks.
2. **UI parity**: expose expanded galleries/options/timing/sound/apply-all in existing panels; add missing safe controls (e.g., transition option/effect option coverage).
3. **Canvas/editor tools**: guides/selection visibility helpers, picture adjustments/crop polish, section/comments/review entry points only where existing components support them.
4. **Interop/presenter**: import/export adapter improvements and show options compatible with browser constraints.
5. **Verification**: targeted tests + typecheck/build + manual logic checks; document anything unverified/risky.

## Safety Rules Applied
- No replacement of `PresentationStore`, schema migration chain, AI agent flows, or storage contracts.
- Additive schema enum values/defaults only; unknown legacy/future-safe handling unchanged.
- New UI behind existing panels/components; feature fallback = no-op/previous behavior.
- No production DB/config changes.
