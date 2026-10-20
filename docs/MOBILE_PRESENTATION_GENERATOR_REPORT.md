# Mobile Presentation Generator — UX redesign report

Scope: the phone creation experience for R1 University presentations. The
desktop Presentation Generator and the desktop Presentation Studio are
unchanged; the generation pipeline, its API contract, its database and the
model routing are untouched.

---

## 1. What was wrong

The phone had no creation experience. `/presentations` was one desktop page —
a masthead, a single "Presentation title" input, a Create button and a ledger
of decks — and it rendered on a 375px phone exactly as it rendered on a
1440px desktop. Creating a deck meant:

1. type a title, press Create;
2. get redirected into the full Presentation Studio (a second route bundle, a
   document fetch, an IndexedDB draft read, an autosave engine);
3. find the Agent panel, open it if it was collapsed, type an intent in a chat
   box, wait for a *discussion*, type "do it", wait for a *review*, press
   *Apply*.

The deck list was a desktop ledger of hairlines, the create control was a
32px-tall input, and the whole thing was framed by a lede written for
developers ("Canva-class visual decks with structured HTML output").

---

## 2. The redesign

Four steps, one screen at a time, on an ivory/charcoal/emerald editorial
surface. Nothing is fixed, nothing is decorative, and every number on screen
comes from the server.

### 2.1 Entry point — `PhoneDeckShelf`

* One primary action: **Create a presentation** (48px, full width).
* One real shortcut: **Start from a blank slide** — the same create route the
  desktop create row calls, landing in the same Studio. A shorter path to a
  known destination, not a stub.
* The reader's existing decks as cards (title, version, date) with a 44×44
  delete button that reuses the page's existing `ConfirmDialog`.

### 2.2 Brief

* One required field: **What is this presentation about?** A topic shorter
  than 8 characters is refused *before* any request, because a two-word topic
  would otherwise cost a full generation round trip.
* Everything else is optional and collapsed by default: deck title (derived
  from the topic when blank), audience, purpose, language, style.
* Sensible defaults: the deck language follows the app locale, the style
  follows the brief, the slide count is 8.

### 2.3 Design

* **Model** — the shared `ModelSelector` bound to
  `useModelSelection('presentation')`. Only models the account can actually
  run are ever named; with nothing configured the primary action is disabled
  and the reader is sent to Settings.
* **Theme** — the four real `R1_THEMES`, each drawn with its own four
  colours. Exactly one carries the emerald ring and a check.
* **Slides** — 4 / 6 / 8 / 12, the range the route accepts.

### 2.4 Build

* The real leg is named — "Creating the deck…", "Writing and reviewing the
  slides…", "Applying the plan…" — with a real elapsed clock and an
  **indeterminate** bar. There is no percentage, because no such number
  exists to print.
* Cancel aborts the same `AbortSignal` the route's execution budget watches,
  so the route's own 499 ("nothing was saved") is the truth the reader sees.
* When the route answers with `preview` — which it does for any large batch —
  its **own summary lines, operation counters and quality report** are shown
  and the reader approves before anything is written. That is the route's
  contract, surfaced rather than hidden.

### 2.5 Preview

* The generated slides rendered by the **same renderers the editor uses**
  (`ScaledSlide` + `SlideSourceView` + `ElementView`) — the same 1280×720
  stage, scaled to the phone. A different renderer would have shown a
  different picture from the one the reader is about to edit.
* Prev/next plus a scrollable rail of 44×44 numbered chips that keeps the
  active slide in view.
* **Open in Studio** — the existing editor at `/presentations/{id}`. The
  editor is not rebuilt, forked or embedded.

---

## 3. Files

### New

| File | Purpose |
| --- | --- |
| `src/features/presentations/mobile/brief.ts` | Pure brief logic: topic validation, title derivation, intent composition, reading a real result back. No React, no network. |
| `src/features/presentations/mobile/brief.test.ts` | 31 tests. |
| `src/features/presentations/mobile/MobilePresentationGenerator.tsx` | The four-step flow. |
| `src/features/presentations/mobile/MobilePresentationGenerator.test.tsx` | 22 tests. |
| `src/features/presentations/mobile/PhoneDeckShelf.tsx` | The phone entry point and deck list. |
| `src/features/presentations/mobile/DeckSlidePreview.tsx` | Read-only slide renderer (reuses the editor's renderers). |
| `src/features/presentations/mobile/generator-mobile.css` | The phone layer, scoped under `.r1-pgen`. |
| `src/features/presentations/mobile/presentations-page.test.tsx` | 9 tests: desktop parity, phone isolation, request counts. |
| `qa-pgen-mobile.tmp.mjs` | Playwright QA harness (166 checks). |
| `qa-pgen-perf.tmp.mjs` | Playwright performance comparison. |
| `qa-shots/agent3-pgen/` | 25 screenshots + `results.json` + `perf.json`. |

### Modified

| File | Change |
| --- | --- |
| `src/app/(app)/presentations/page.tsx` | The two desktop `R1Section`s are wrapped in `hidden md:block` (byte-identical markup inside); the phone branch is `md:hidden` **and** gated on `isPhone`; a phone-only "blank deck" shortcut; the desktop lede is dropped on phones. |
| `src/lib/i18n/messages.en.ts` | +130 lines: 66 `presentations.m.*` keys. |
| `src/lib/i18n/messages.fr.ts` | +127 lines: the same keys, translated. |
| `src/lib/i18n/messages.ar.ts` | +127 lines: the same keys, translated (RTL). |
| `src/lib/i18n/i18n.test.ts` | +3 lines: one allow-list entry (`presentations.m.versionLabel` is a `{n}` version marker, not prose). |

No backend, schema, route, model, navigation-registry, Profile, Settings or
Studio file was touched.

---

## 4. Performance

Measured in Chromium against a **production build** (`R1_DIST_DIR=.next-qa`,
`next start`), 390px, 5 runs, backend stubbed so the numbers describe the
client — the part this change owns.

| | OLD phone path | NEW phone path |
| --- | --- | --- |
| agent request issued | **1144 ms** (min 1124 / max 1153) | **179 ms** (min 169 / max 188) |
| plan answered (review card) | — | 284 ms |
| preview laid out | — | 413 ms |
| full navigations before generation | 1 (a second route bundle + editor boot) | 0 |
| deck list fetches | 1 | 1 |
| model-catalogue fetches | 1 (shell) + 1 (agent panel) | 1 (shell) + 1 (generator) |

**Δ to the agent request: −965 ms (−84 %).** The old path had to create the
row, leave the page, load the Studio route and boot the editor before it could
even ask for a deck.

### The generation requests themselves

Happy path, exactly four requests, no polling, no duplicate fetch, no extra
round trip:

```
GET  /api/ai/selection?feature=presentation   1×
POST /api/presentations                        1×   (48 B)
POST /api/presentations/agent  action=plan     1×   (403 B)
POST /api/presentations/agent  action=apply    1×   (325 B)
```

* **The theme costs no request.** It rides inside the *same* `apply` as an
  `apply_theme` operation, which the route re-validates from scratch like any
  other op. (The small-batch path, where the route commits without asking,
  falls back to exactly one `PATCH`.)
* **Model cost is unchanged.** The old desktop agent panel had to send the
  same approval `apply` before anything was written — the route answers any
  large batch with `preview`. Both paths make three mutating calls.
* **A double tap cannot become two generations.** A synchronous `inFlight`
  guard sits in front of every request; the browser pass fires three clicks
  on the same button and still observes one create + one plan.

DOM weight of the phone shelf: 337 nodes, of which 151 are the desktop
markup that stays in the DOM so the layout swap is flash-free. A desktop
session carries none of the phone's DOM.

---

## 5. Bugs found and fixed during this work

1. **The theme strip made the page scroll sideways.** The `sr-only` theme
   name is `position: absolute`; with no positioned ancestor it escaped to the
   initial containing block, straight past the strip's `overflow-x: auto`, and
   landed at its static position ~450px to the right. The page's own scroll
   container was **136px wider than a 320px phone** — a swipeable horizontal
   scroll. Fixed by making the swatch preview `position: relative`, so the
   absolute child is contained and clipped.
2. **The slide-rail chips were 24×44 slivers** — tall enough to look
   tappable, too narrow to be. Now 44×44.
3. **The rail over-scrolled on first paint.** `scrollIntoView` resolves
   against the layout as it is at that instant; on the first paint of the
   preview the rail had not settled, and the call scrolled it 40px and left
   the *first* chip outside the rail's own box. Replaced with arithmetic on
   the measured boxes, and only when the chip is genuinely out of view.
4. **"Modify 1 Modify"** in the result ledger — the singularisation bug the
   desktop panel's fallback has (it trims an "s" off the *verb*). The phone
   version takes the singular and plural nouns explicitly.
5. **"1 refinements"** → "Refinements applied: 1 · Still open: 0".
6. **Two Back controls** on the design step. One.
7. **The developer-facing lede** ("Canva-class visual decks with structured
   HTML output") was the first thing a phone reader saw. Dropped on phones;
   the shelf and the flow each carry their own one-line instruction.

---

## 6. Verification

```
npx vitest run     210 files, 2305 tests passed  (62 in the 3 new files)
npx tsc --noEmit   clean
npx next lint      0 errors, 0 warnings in every file touched here
                   (19 files with pre-existing warnings elsewhere, untouched)
```

Browser QA (`qa-pgen-mobile.tmp.mjs`, production build, real Chromium):
**166 / 166 checks passed**, zero console or page errors.

| Area | Result |
| --- | --- |
| New presentation creation | 320/375/390/430px: primary action, blank shortcut, deck list all present and tappable |
| Valid / invalid prompt | Empty and 2-character topics refused before any request; a valid topic enables Continue |
| Model / provider selection | Only the server's options are listed; a tri-state assertion proves exactly one theme carries the accent; nothing configured ⇒ disabled action + Settings link |
| Generation success | create → plan → review card → apply → preview, with the real summary and counters |
| Generation error | The server's own message and status code; a retry reuses the deck row (no second empty deck) |
| Cancellation | Aborts the request; "Cancelled — nothing was written"; a way forward is offered |
| Preview & navigation | Real slides render; the rail moves the preview; the active chip stays in view |
| Into the Studio | The hand-off targets `/presentations/{id}` — the existing editor |
| RTL | `dir=rtl`; Arabic copy end to end; the directional arrows flip |
| Reduced motion | The progress shimmer is `animation-name: none` |
| No duplicate requests | 1 list fetch, 1 catalogue fetch, 1 create, 1 plan, 1 apply, 0 polls, 0 extra PATCHs |
| No horizontal overflow | Clean on every step at 320/375/390/430 — measured on the document **and** on the page's own scroll container |
| Touch targets | Every control in the flow ≥ 44×44 CSS px, on every step, at every width |
| Desktop unchanged | At 1440px: the inline create row, the ledger and the masthead are unchanged, the phone branch is absent from the DOM entirely, no phone-only request is made, the two sections keep the 40px `space-y-10` gap and share the page container, and there is no overflow |

---

## 7. Limitations and unresolved items

1. **The generation path was exercised against stubbed agent responses** in
   the browser, using the route's own documented response shapes. The real
   pipeline needs a provider key and takes minutes, so it was not run
   end-to-end here. The unit tests assert the request/response contract
   against those same shapes, including the `preview` → `apply` sequence.
2. **The shared shell's Quick Note buttons are 24×44 and 28×44.** They belong
   to another surface's file and were left alone; the QA harness reports them
   separately from this feature's own controls, which all pass.
3. **The phone keeps the desktop markup in the DOM** (151 nodes) so the swap
   is flash-free. The reverse is not true: a desktop session carries none of
   the phone's DOM, because the phone branch is gated on `isPhone` as well as
   on `md:hidden`.
4. **The dev schema has no `user_api_keys` table**, so the QA account could
   not be given a provider key. The "no model configured" state is covered by
   the unit tests; the browser pass stubbed the catalogue with two real
   options.
5. **The shared `.next` directory is contended** by other agents' dev
   servers. This pass built into an isolated `.next-qa` via `R1_DIST_DIR` and
   removed it afterwards.
6. **Concurrent edits to the same files.** Another agent added an
   unmount-abort guard, a `beforeunload` warning, the active-chip auto-scroll
   and a history-based Back integration to `MobilePresentationGenerator.tsx`
   and `page.tsx` while this work was in progress. All of it was kept and
   verified; the auto-scroll was changed from `scrollIntoView` to box
   arithmetic because of bug 3 above.
7. **The QA account was deleted** after the run
   (`qa-pgen-1792333100248@r1-qa.test`), and the isolated build directory,
   the temporary servers and the scratch probe scripts were removed.
