# DeckCraft Feature Inventory (reverse-engineered)

**Target analyzed:** `C:\Program Files\DeckCraft\deckcraft.exe` (Windows x64 PE, Rust hints, stripped symbols).  
**Evidence sources (authoritative, verified):** (1) static PE triage in `capture/README.md` (sha256 `1b2fd51df7a6c1da…`, entry `0x1429641e0`, x86_64, rich set of Windows/media/graphics DLLs incl. `dxgi`, `dwmapi`, `opengl32`, `ole*`, `uiautomationcore`); (2) the live **headless DeckCraft engine command catalog** queried via `artcraft-deckcraft.list_commands` / `transition.list` / `animation.list` / `shape.presets` in-process (same product engine; commands report id, label, menu, shortcut, params, enabled state); (3) representative engine exercise (`new_presentation`, `inspect_document`). Native pseudocode decompilation was **not** available on this host (all REA analysis providers unavailable on Windows for this PE) — recorded as residual unknown `unk_c900cb4f0a33e043e62b3ab5cc7adda7c0ac0b27b9aee130fb7d52048b13a384`. Where a capability is inferred only from command presence (not visually executed in the desktop GUI), it is marked *engine-verified*.

**Scope note:** DeckCraft is a PowerPoint-class desktop presentation app. The catalog below reflects the engine's exposed command surface (comprehensive). GUI-shell-only behaviors (window chrome, native dialogs beyond command params) are out of scope for browser re-engineering.

## 1. Document & file
| # | Feature | Description / params (engine) | Interaction | Priority | Browser notes |
|---|---|---|---|---|---|
| 1.1 | New/open/close/save/saveAs/saveTemplate/saveBytes/openBytes/adopt/revert | `.deckcraft`/`.pptx`; bytes/base64; staged adopt | File menu / commands | High | R1 uses its own persistence + portable; PPTX import/export via web libs/server. |
| 1.2 | Export (png/jpeg/pptx/deckcraft/outline/rtf/pdf/gif) | scale, all, slides range, includeHidden, paper/orientation, transparentBackground, gif width/seconds/loop, textLayer, layout slides/notes/handouts | `file.export` | High | PNG/JPEG/HTML/portable exist in R1; PDF/print paths exist; GIF/video export = web media APIs (partial). |
| 1.3 | Render slide / colorAt | `file.render` (edit/transparent), `slide.colorAt` (eyedropper) | commands | Med | Canvas/SVG render feasible. |
| 1.4 | Properties / info / recovery list-open-discard-save / templates | document props, autorecover entries, starter templates | File/Info | Med | Autosave/versioning exist in R1; recovery semantics differ in browser. |
| 1.5 | Multi-window next | `window.next` | Window | Low | Browser tabs; N/A as desktop windows. |

## 2. Editing core
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 2.1 | Undo/redo | command history | High | Present in R1 (validated history). |
| 2.2 | Cut/copy/paste/pasteSpecial/pasteText/duplicate/delete/selectAll/deselect/select | scopes slides/objects; paste rich/keep source/destination/picture/text | High | Clipboard API + internal model. |
| 2.3 | Find/replace | `text.find` (matchCase/wholeWords) across slides/shapes/notes/cells → locations; `text.replace` one/all | High | Pure model operation; UI wiring. |

## 3. Slides, sections, outline
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 3.1 | Slide new/duplicate/delete/move/go/next/prev/first/last/selectRange/selectSlides/hide/layout/reset/notes/rename | layouts title/titleAndContent/sectionHeader/twoContent/comparison/titleOnly/blank/contentWithCaption/pictureWithCaption | High | Core R1 capability; verify parity of layout intents. |
| 3.2 | Sections add/rename/remove/removeAll/move | | Med | Additive to slide model. |
| 3.3 | From outline / reuse list+reuse (keepFormatting, pick slides) | markdown headings→slides, import from other deck | Med | Browser file pick + parser. |
| 3.4 | Zoom (slide/section/summary, returnToZoom) | `insert.zoom` | Med | Navigation/presentation feature. |

## 4. Objects & canvas
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 4.1 | Insert shape/text box/picture/photo album/icon/table/chart/audio/video/wordArt/slide number/date&time/symbol/smartArt/action button/hyperlink | rich param sets (rect, data, media bytes/paths) | High | Shapes/text/images/tables/charts/media/hyperlinks — browser-native (SVG/Canvas/HTML/media). |
| 4.2 | Shape presets (engine-verified count **180**) | Lines(6), Rectangles(9), Basic(52), Block Arrows(28), Equation(6), Flowchart(28), Stars & Banners(19), Callouts(16), Action Buttons(12) incl. connectors, polygons, gear, callouts, flowchart, action buttons | High | SVG path geometry library; incremental. |
| 4.3 | Transform: move/resize/setBounds/rotate/flip/adjust/change/sizePosition/smoothCorners | absolute/relative, lockAspect, scale%, squircle smoothing | High | DOM/SVG transforms. |
| 4.4 | Fill/line/effects/quickStyle/rename/altText/visible/lock/setDefault | solid/gradient/pattern/picture/background fill; compound/dash/cap/join/arrowheads; shadow/glow/softEdge/reflection/3D (camera/bevel/material/lighting) | High | CSS/SVG covers most; 3D bevel/material = approximate. |
| 4.5 | Picture crop/adjust/reset/change/removeBackground/style/recolor/transparentColor/compress/artisticEffect | brightness/contrast/saturation/grayscale/transparency; tolerance bg removal; 28+ styles/recolors; artistic effects | Med/High | Canvas/image filters; bg removal = heuristic/approx. |
| 4.6 | Arrange z-order/group/ungroup/regroup/align/distribute/rotate90/flip/nudge/reorder/selection pane ops | align to slide/selection | High | Present/extend in R1. |
| 4.7 | Merge shapes (union/combine/fragment/intersect/subtract) | boolean ops, keeps first formatting | Med | paper.js/clipper or SVG path ops. |
| 4.8 | Edit points/freeform/connectors/sites/open/close/segment/handle ops | vertex/path editing, glue connectors to sites | Med | Complex; SVG path editor. |
| 4.9 | Guides add/move/delete/list | drawing guides | Med | Canvas overlay. |

## 5. Text & typography
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 5.1 | Rich edit: insert/delete/move/select word/para, compose/commit IME, surrounding delete, get/set | full caret/selection model | High | R1 has rich text; editor depth varies. |
| 5.2 | Character: bold/italic/underline styles/strike/super/sub/font/size/grow/shrink/color/transparency/highlight/case/caps/spacing/clear/fontDialog/shadow/outline/warp, language, RTL direction | text warp presets, per-run formatting | High | CSS covers most; warp = SVG textPath/approx. |
| 5.3 | Paragraph: align/justify/RTL/bullets/numbering (schemes,start,color,size)/indent/outdent/lineSpacing/paragraph/ruler/tabs/anchor/direction/columns/autofit/wrap/margins | tabs, multi-column text boxes | High | CSS + model. |
| 5.4 | Format painter (sticky/apply) / format state / replace fonts | | Med | Model copy of styles. |
| 5.5 | Hyperlinks & actions on shapes/click/hover | slide/url/customShow/program/media; tooltips, highlight | High | Anchors + action dispatch. |

## 6. Tables, charts, SmartArt
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 6.1 | Table insert/row/col/merge/split/style/options/cell fill+borders+margins+align/distribute/size/draw/erase/select cells | banded/header/total, per-cell, border drawing/eraser | High | HTML table/grid + model; draw/erase = pointer tools. |
| 6.2 | Charts insert/type/data/options | column/bar/line/pie/doughnut/area/scatter/stacked…; categories/series/levels; title/legend/labels/grid/palette; histogram/box/waterfall options | High | Chart libs (existing stack) or SVG. |
| 6.3 | SmartArt insert/nodes/layout/style/colors/picture/fromText/toText/toShapes | many layouts (process/cycle/hierarchy/pyramid/matrix/picture/timeline/venn/org…), text pane, add/promote/demote | Med | Template-driven layout engine; big scope. |

## 7. Design, masters, themes
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 7.1 | Themes (built-ins: DeckCraft, Harbor, Ember, Meadow, Nocturne + browse .pptx/.potx/.thmx), theme/colors/variant/fonts/effects galleries | apply master+layouts from template | High | R1 has themes; extend catalog + variant model. |
| 7.2 | Background (color/gradient/picture/pattern/style/reset, all/index, hide background graphics), slide size presets/custom + scale strategy | | High | CSS backgrounds; size constraints. |
| 7.3 | Header/footer (date/number/footer, hide on title, all) | handout/notes masters too | Med | Master/layout model. |
| 7.4 | Slide/handout/notes masters, layouts, placeholders, preserve, insert/rename/delete layout | master views | Med | Schema + rendering inheritance. |
| 7.5 | Design ideas / apply idea | suggestion engine | Low | Heuristic/AI; optional. |

## 8. Transitions & animations (engine-verified galleries)
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 8.1 | Slide transitions (49) | Subtle: none,morph,fade,push,wipe,split,reveal,cut,randomBar,shape,uncover,cover,flash. Exciting: fallOver,drape,curtains,wind,prestige,fracture,crush,peelOff,pageCurlDouble,airplane,origami,dissolve,checker,blinds,clock,ripple,honeycomb,glitter,vortex,shred,switch,flip,gallery,cube,doors,box,comb,zoom,random. Dynamic: pan,ferris,conveyor,rotate,window,orbit,flythrough. Per-transition options (directions/modes), duration, sound (chime/click/camera/whoosh/drumRoll/laser/custom), onClick/after, applyAll. | High | CSS/Web Animations; 3D page/curtain/cube = approximations or WebGL (progressive). |
| 8.2 | Object animations (100+) | Entrance(24), Emphasis(17), Exit(23), Motion paths(35 incl. custom/lines/arcs/shapes/loops/curves/stars), Media(3: play/pause/stop). Timing: start (onClick/withPrevious/afterPrevious), duration, delay, repeat, rewind, trigger by shape. Text build: asOne/byParagraph/byWord/byLetter. Add/set/remove/move/reorder/clear/painter. | High | Web Animations API/CSS keyframes + sequencer; motion paths = offset-path/SVG path. |

## 9. Media & playback
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 9.1 | Audio/video insert (path/base64), playback controls (play/pause/stop/toggle/seek/info/posterFrame), options (autoplay/loop/rewind/acrossSlides/hide/fullScreen/volume/trim/fade) | GIF play toggle | Med/High | HTMLMediaElement. |

## 10. Review & accessibility
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 10.1 | Comments add/reply/delete/resolve/list/next/prev | anchored to slide/shape | Med | Model + UI. |
| 10.2 | Spelling, add to dictionary, thesaurus, replace word | Hunspell/system dictionaries noted; built-in fallback | Med | Browser spellcheck + optional libs; dict persistence differs. |
| 10.3 | Compare/accept/reject/end review | deck diff vs file | Low/Med | Structural diff of model. |
| 10.4 | Accessibility check | missing alt, reading order issues, contrast heuristics etc. (`review.accessibility`) | Med | Heuristics over model/DOM. |

## 11. Slideshow
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 11.1 | From start/current, setup (speaker/browsed/kiosk, loop, noNarration/noAnimation/useTimings, range, custom show), custom shows | full-screen presenter | High | Fullscreen API; R1 has presentation mode — extend. |

## 12. Inspection & automation surface
| # | Feature | Description | Priority | Browser notes |
|---|---|---|---|---|
| 12.1 | document/slide/shape inspect, slide actions inspect, commands.list | machine-readable state | Med | Dev/internal tooling; not end-user UI parity. |

## Implementation priority summary (for R1 integration)
- **P0 preserve:** all existing R1 presentation features/AI/storage/APIs (non-negotiable).
- **P1 high-value, browser-feasible, incremental:** broaden transition/animation galleries toward DeckCraft parity (more kinds + faithful timing/triggers/text-build), richer shape preset library & styling, alignment/distribution/nudge/z-order/guide polish, find-replace, comments, enhanced slideshow controls, table/chart/smart-object improvements, accessibility checks — all additive/backward-compatible.
- **P2 medium/complex:** merge-shape booleans, edit-points/connector glue, masters inheritance depth, SmartArt full layout engine, compare revisions, advanced photo/bg removal.
- **P3 desktop/approximate/out-of-scope:** true morph (object interpolation), 3D shader transitions (page curl/cube/airplane) at full fidelity, embedded font install/rescan, native autorecover files, Hunspell system dicts, multi-window desktop chrome. Implement web approximations or document exclusions.
