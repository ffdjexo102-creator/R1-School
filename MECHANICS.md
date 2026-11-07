# DeckCraft → R1 University: Mechanics Sheet

Reverse-engineered from the installed DeckCraft 0.15.1 (`C:\Program Files\DeckCraft\deckcraft.exe`,
PE x86_64, Rust + egui, sha256 `1b2fd51df7a6c1daeba413cf8895a4422378ab60ba611a8774fcd4ac4e0e38b9`)
and verified against the live headless engine (`artcraft-deckcraft` MCP, probe deck under
`checks/deckcraft-probe/`). All values below came from the running engine or from
`transition.list` / `animation.list` / `design.themes` / `animation.get` — not from guesswork.

**Decompilation limitation (honest note):** no decompiler provider is configured in this
environment (Ghidra/IDA/Hopper/Kuna unavailable; the shipped binary is stripped and 119 MB).
`native_function_pseudocode`-style inspection was therefore not possible. Every value here is
marked with its true source: *live engine* (exact), or *strings* (exact text found in the
binary), or *estimated* (inferred, needs a decompiler or a licensed copy to confirm).
No function addresses are cited because none were readable; none are invented.

## App identity & format
| Item | Value | Source |
|---|---|---|
| Version | 0.15.1 | strings ("DeckCraft 0.15.1") + About page text |
| Bundle id | ai.storyteller.deckcraft | strings |
| License | MIT / Apache-2.0 (ArtCraft Team) | NOTICE file |
| UI stack | Rust + egui (epaint_default_fonts, egui-icons) | NOTICE + strings |
| PDF export | krilla 0.8.2 via craft-pdf | NOTICE |
| Audio decode | symphonia (MP3/AAC/ALAC/FLAC/Vorbis/WAV/AIFF/CAF) | NOTICE |
| Video decode | H.264/HEVC/VP9/AV1, MP4/MKV/Ogg (ported from FilmCraft) | NOTICE |
| Default slide size | 960 × 540 pt | live: `inspect_document → slideSize [960, 540]` |
| Native deck format | `.deckcraft` = ZIP + `mimetype` = `application/vnd.storyteller.deckcraft+zip` | strings |
| Interchange | `.pptx`/`.potx` (open & save), `.thmx` themes, `.pdf`, `.rtf`, `.outline`, `.gif`, PNG/JPEG renders | `file.export`, strings |
| Install folder | ships 30+ SIL-OFL fonts + OFL texts; no font binaries in this repo | OFL-*.txt |

## Slide model (live engine)
Slides have: id, index, layout, title, notes, hidden flag, transition, animation count.
Layouts (11): Title Slide, Title and Content, Section Header, Two Content, Comparison,
Title Only, Blank, Content with Caption, Picture with Caption, Title and Vertical Text,
Vertical Title and Text.
Sections exist (`section.add/rename/remove/removeAll`) and are stored per deck
(`sections: []` observed). Themes: 13 colour schemes, 6 effect schemes, 9 font schemes,
13+ built-in themes (DeckCraft, Harbor, Ember, Meadow, Nocturne, Paper, Coral Reef, Slate,
Grayscale, Ocean, Sunset, Forest, Berry). Theme import from .pptx/.potx/.thmx.

## Transitions (live: `transition.list`, 64 kinds, 3 categories)
Category Subtle: none(0 ms), morph(2000, options objects|words|characters), fade(700,
smoothly|throughBlack), push(1000, u|d|l|r), wipe(1000, r|l|u|d|ru|lu|rd|ld), split(1500,
vertOut|vertIn|horzOut|horzIn), reveal(2000, smoothlyLeft|smoothlyRight|blackLeft|blackRight),
cut(0, ""|throughBlack), randomBar(1000, vert|horz), shape(2000, circle|diamond|plus|in|out),
uncover(1000, 8 dirs), cover(1000, 8 dirs), flash(1000).
Category Exciting: fallOver(2000 l|r), drape(2000 l|r), curtains(2000), wind(2000 l|r),
prestige(2000), fracture(2000), crush(2000), peelOff(1500 l|r), pageCurlDouble(1500 l|r|singleL|singleR),
airplane(2000 l|r), origami(2000 l|r), dissolve(1200), checker(1500 horz|vert), blinds(1600 horz|vert),
clock(2000 clockwise|counterClockwise|wedge), ripple(1400 center|lu|ru|ld|rd), honeycomb(3000),
glitter(2500 l|r|u|d|hexL|hexR|hexU|hexD), vortex(3000 l|r|u|d), shred(2000 stripsIn|stripsOut|particlesIn|particlesOut),
switch(1250 l|r), flip(1250 l|r), gallery(1500 l|r), cube(1250 l|r|u|d), doors(1400 vert|horz),
box(1250 l|r|u|d), comb(1000 horz|vert), zoom(1000 in|out|rotate), random(2000).
Category Dynamic Content: pan(1000 u|d|l|r), ferris(2000 l|r), conveyor(2000 l|r),
rotate(2000 l|r|u|d), window(1250 vert|horz), orbit(2000 l|r|u|d), flythrough(1000 in|out|inBounce|outBounce).
Transition commands: `transition.set {kind, option?, duration?(ms), index?}`, `transition.options
{option}`, `transition.timing {duration?, onClick?, after?(ms|null)}`, `transition.sound {builtin?
chime|click|camera|whoosh|drumRoll|laser | path? | data?, none?, stopPrevious?, loop?}`,
`transition.applyAll`, `transition.list`. **The sound plays as the slide comes in.**

## Animations (live: `animation.list` + `animation.get`)
Model per animation (observed on a real shape):
`{class, effect, option, presetId, start, durationMs, delayMs, repeat, rewind, textBuild,
paragraph, path, trigger, amount, smoothStart/End, bounceEnd, autoReverse, after, color,
sound, shape}`.
- `class`: `entrance | emphasis | exit | path | mediacall`
- `start`: `onClick | withPrevious | afterPrevious` (OOXML: clickEffect / withEffect / afterEffect)
- `textBuild`: `asOne | byParagraph | byWord | byLetter`
- `repeat`: 1 = play once; `rewind`: bool; `trigger`: shape id | null
- `path`: motion-path points in slide points (offsets from the shape) or the OOXML path string
- presetId observed: fly/entrance=2, pulse/emphasis=26, fadeOut/exit=10
- Brother commands: `animation.add/set/remove/move(reorder)/timing/options/clear`,
  `animation.painter` (Alt+Shift+C) + `animation.painterApply` (Alt+Shift+V),
  `animation.preview`, `animation.list`, `animation.get`.
- Gallery: 24 entrance, 18 emphasis, 23 exit, 66 path, 3 mediacall (play/pause/stop).

## Present/show (live: `show.setup`, `show.fromStart`, `show.fromCurrent`)
`show.setup {type?: speaker|browsed|kiosk, loop?, noNarration?, noAnimation?, useTimings?,
showMediaControls?, from?, to?, custom?}`. Custom shows (`show.customShow`) name a subset of
slide indices. Presenter view: notes + clock + next slide in a separate window on the desktop
app; **the browser build draws it inside the same window** (strings: "window is false in the
browser build, which draws"). In-show tools: laser pointer colour, pen colour, show media
controls, rehearse timings (`Rehearse` tab in ribbon), screen recording. Slide Show ribbon
tab: Start From Beginning / From Current Slide / Set Up Slide Show / Rehearse Timings /
Record Slide Show / Custom Shows / Action Buttons? (action buttons live under Insert).

## Editor commands (live: `list_commands`, ~430 commands)
Ribbon tabs: File (Alt+F), Home, Insert, Draw, Design, Transitions, Animations, Record,
Review, View. Highlights:
- File: new/open/save(as)/save as template, **Save AutoRecover Information** (file.recovery.*,
  list/open/discard), export png|jpeg|pptx|deckcraft|outline|rtf|pdf|gif (pdf: slides|notes|
  handouts layout, 1|2|3|4|6|9 per page, letter|a4|legal|a3, portrait|landscape, dpi),
  document properties (title/subject/author/keywords/comments/category/company), Revert.
- Edit: undo/redo, cut/copy/paste(+paste special: destinationTheme|keepSource|picture|text),
  duplicate, select all, deselect.
- Slide: new/duplicate/delete/move/go/first/last/hide/layout/reset/notes/rename, sections,
  reuse slides (`slide.reuse`), from outline (`slide.fromOutline`), select range/multiple.
- Insert: picture, picture album (edit/create), table, chart (column/bar/line/pie/doughnut/
  area/scatter/stackedColumn), chart data, icons (Lucide paths, ISC), SmartArt, WordArt,
  text box, hyperlink + **Action Settings** (click|hover → none|next|previous|first|last|
  lastViewed|endShow|playMedia|slide|url|customShow|program, highlight, tooltip), symbol,
  datetime, slide number, audio, video, zoom summary, action buttons, media.
- Shape: presets, freeform, edit points, merge shapes (union/combine/fragment/intersect/
  subtract/smooth corners), fill/line/effects, quick styles, rotate/resize(lockAspect)/flip,
  size & position pane, align & distribute (`align-obj-*`, "Distribute{dir, to?: slide|selection}"),
  group/ungroup, set default, alt text, show/hide (shape.visible), eyedropper (`slide.colorAt`).
- Text: font grow/shrink, clear formatting, bold/italic/underline/strikethrough/super/subscript,
  char spacing, change case, highlight, font color, bullets/numbering, indent, line spacing,
  columns, **Find** (`text.find`), **Replace** (`text.replace`), AutoCorrect, Select word/
  paragraph/all, compose; spell check + Thesaurus (Shift+F7) + accessibility checker +
  track-changes accept/reject (`review.*`).
- View: normal, slide master, handout master, notes master, outline, ruler, guides, zoom
  (in/out/fit/dialog), reading/grid sorter, task pane (format|animation|selection|comments|
  designer|background|smartart), collapse ribbon.
- Selection pane with show/hide + selection cycling.
- Undo history is command-based; every mutation is one undo step (verified via `undo` labels,
  e.g. "Sound" after `transition.sound`).

## File formats & interop
- Open/save: .deckcraft (full fidelity, ZIP), .pptx (everything kept), export only: pdf, rtf,
  outline (plain text), gif (animated), png/jpeg renders (per slide or all, scale px/pt,
  transparentBackground, slides range "1-3,5", includeHidden, textLayer, frame).
- AutoRecover: periodic recovery save + recovery list on open (like Office).
- Embedded fonts subset for pptx export (font embed metadata seen in strings).

## R1 implementation mapping (what we reused vs added)
See `docs/deckcraft-integration.md`. New R1 modules added:
- `src/lib/presentations/deckcraft.ts` — DeckCraft-derived transition gallery
  (id → CSS keyframe + default duration + category), animation effect/class tables.
- `src/lib/presentations/transition-sound.ts` — synthesized chime/click/camera/whoosh/
  drumRoll/laser via Web Audio (no shipped audio assets).
Everything is data-driven off the tables above; R1 keeps its own renderer and identity.
