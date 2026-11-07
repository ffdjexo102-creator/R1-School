# DeckCraft Feature Inventory (Verified Reverse-Engineering Surface)

Date: 2026-11-07 (workspace session)  
Target: `C:\Program Files\DeckCraft\deckcraft.exe` (119,715,184 bytes, PE x86_64, stripped, toolchain hints: Rust/MSVC; REA evidence from `capture/README.md` + runtime probes)  
Companion CLI: `C:\Program Files\DeckCraft\deckcraft-cli.exe` (93,905,776 bytes)  
Primary verified evidence: `artcraft-deckcraft` MCP tools (`list_commands`, `run_command` galleries) — **331 commands** across 34 categories. Raw command dump saved to `docs/presentation-upgrade/deckcraft-commands-raw.json`.

## Evidence & Limitations
- **Verified**: command IDs/labels/params/shortcuts/menu placement/enabled state from MCP; live gallery data from `file.templates`, `design.themes`, `transition.list` (49), `animation.list` (107) after `file.new`.
- **Not fully accessible**: deep native decompilation/pseudocode of `deckcraft.exe` internals. Ghidra analysis unavailable in capture; REA provider stack unavailable/misaligned for this PE in-session (no Ghidra/Hopper/IDA/Kuna usable for x64 PE analysis here; PE resources inspection exceeded REA file-size budget). Therefore **no internal constants/formulas/rules were extracted from decompiled code**; capabilities below reflect observed/declared product surface, not invented behavior.
- **Not attributed without evidence**: features not present in command/galleries are not claimed as DeckCraft features.

## Category Summary (331 commands)

| Category | Count | Representative capabilities |
|---|---:|---|
| file | 19 | new/open/save/save-as/template/revert/close/export (png/jpeg/pptx/deckcraft/outline/rtf/pdf/gif, layout/scale/slides range/hidden), render, info/properties, recovery, colorAt |
| slide | 22 | new/duplicate/delete/move/go/next/prev/first/last, select range/slides, hide, layout/reset, notes/body, rename, from outline, reuse list/reuse |
| edit | 12 | undo/redo, cut/copy/paste/paste special/paste text, duplicate/delete, select all/deselect/select objects |
| section | 5 | add/rename/remove/remove all/move |
| shape | 37 | insert/presets, move/resize/set bounds/rotate/size-position/flip/adjust/change/smooth corners, fill/line/effects/quick style, rename/alt text/visible/lock/set default, connect/freeform/sites, merge/edit points/point editing (add/move/delete/open/close/segment type/handles) |
| insert | 18 | icons/gallery, text box, picture/photo album/edit album, table/chart, audio/video, wordArt, slide number/date-time, symbol, hyperlink/action settings, smartArt/action button |
| arrange | 15 | bring to front/forward/backward/to back, reorder, group/ungroup/regroup, align/distribute, rotate/flip, nudge |
| selection | 3 | select (toggle/add, hidden pickable), show all, hide all |
| format | 47 | character/paragraph formatting, bullets/numbering, text direction/fit/columns, etc. (full list in raw dump) |
| text | 17 | edit/exit/insert/compose/commit/delete/move/select, find/replace/autocorrect-related behaviors (per command params) |
| picture | 12 | crop, adjust (brightness/contrast/saturation/grayscale/transparency/reset), reset/change/remove background, style gallery/styles, recolor gallery/recolor, transparent color |
| media | 9 | playback options (autoplay/loop/rewind/across slides/hide/fullscreen/volume/trim/fade), play/pause/stop/seek/mute |
| chart | 3 | type, data (categories/levels/series), options/elements |
| table | 21 | insert/delete rows/cols, merge/split, distribute, style/options, cell formatting/align/borders/fill (raw dump) |
| smartArt | 13 | nodes/text pane/edit, add/remove/promote/demote, layout/style/colors, convert from/to text/shapes, picture |
| design | 14 | theme/browse theme, theme editor, variants, slide size/background/format background, fonts/colors/effects (per command set) |
| transition | 6 | `transition.set/options/timing/sound/applyAll/list` |
| animation | 11 | set/add/remove/move/timing/options/clear/painter/painterApply/list/get |
| master | 6 | insert/rename/delete layout, insert placeholder, preserve, layout placeholders |
| view | 4 | slide master, handout master, notes master/normal views (command surface) |
| notes | 1 | notes placeholders (header/date/slide image/body/footer/page number) |
| handout | 1 | handout placeholders (header/date/footer/page number) |
| guide | 4 | add/move/delete/list; supports defaults |
| show | 4 | from start, from current, custom show/setup/rehearsal-related commands |
| comment | 7 | add/reply/delete/resolve/list/edit/navigate (raw dump) |
| review | 12 | accessibility check, spelling (Hunspell/system + fallback), language/proofing-related tools |
| draw | 1 | ink to shape |
| font | 4 | used/list/replace/embed-related |
| document | 1 | inspect presentation |
| window | 1 | next window |
| commands | 1 | list commands |

## Verified Galleries (Runtime)
- **Templates (6)**: Briefing (Harbor), Lesson (Meadow), Pitch (Ember), Field Notes (Coral Reef), Quarterly (Paper), Evening Talk (Nocturne).
- **Themes (8)**: DeckCraft, Harbor, Ember, Meadow, Nocturne, Paper, Coral Reef, Slate (+ color/effect/font schemes exposed).
- **Transitions (49)**: Subtle/Exciting/Dynamic Content with IDs/options/durations (e.g., morph words/chars, push/wipe/cover/uncover 8-dir, split, reveal, cut through black, random bars, shape, flash, fallOver/drape/curtains/wind/prestige/fracture/crush/peelOff/pageCurl/airplane/origami, dissolve/checker/blinds/clock/ripple/honeycomb/glitter/vortex/shred/switch/flip/gallery/cube/doors/box/comb/zoom/random, pan/ferris/conveyor/rotate/window/orbit/flythrough).
- **Animations (107)**: entrance/emphasis/exit/path/mediacall classes with options (incl. direction variants, spin/wheel counts, text-relevant builds implied by command params elsewhere; motion paths and custom path supported by `animation.set/add/options` params).

## Browser-Native Consideration Flags
- **Directly transferable**: slide/object CRUD, text formatting, shape/picture transforms, alignment/distribution, undo/redo model, transitions/animations via CSS/Web Animations, themes/templates metadata, comments/notes/sections data, guides, accessibility/spelling (browser/worker/services) with fallbacks.
- **Needs adaptation**: master/layout inheritance, SmartArt/chart engines, advanced shape boolean/edit-points fidelity, media trim/fade/full playback, OLE/program launch actions, ink, photo album edit UX, embedded fonts, exact PPTX fidelity, Morph object matching.
- **High risk / constrained**: COM/OLE, desktop-only file/program actions, exact PowerPoint rendering parity for all effects; require documented fallbacks and must not break R1.
