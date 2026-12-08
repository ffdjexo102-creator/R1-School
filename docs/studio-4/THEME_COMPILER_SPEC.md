# R1 Theme Compiler & Design Token Architecture (Phase 2)

**Implementations:**
- [theme-compiler.ts](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/src/lib/presentations/v4/theme-compiler.ts)
- [theme-contrast.ts](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/src/lib/presentations/v4/theme-contrast.ts)
- [theme-frame-generator.ts](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/src/lib/presentations/v4/theme-frame-generator.ts)
- [theme-preview.ts](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/src/lib/presentations/v4/theme-preview.ts)
- [ThemePreviewStrip.tsx](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/src/features/presentations/ThemePreviewStrip.tsx)

---

## 1. Compiler Pipeline (`R1ThemeCompiler`)
`R1ThemeCompiler` implements `ThemeCompilerContract` cleanly behind `compile()` and `compileSafe()`:
1. **Schema Validation:** Parses `ThemeSpecV4` and `StageConfigV4` (defaulting to `1280×720` `hd-720p`).
2. **Value & Injection Guard:** Verifies every CSS color parses via `contrast-guard.ts` `parseCssColorValue()` and rejects unsafe CSS injection syntax (`;`, `{`, `}`, `</style`, `@import`, `expression()`).
3. **Stage-Scaled Token Normalization:** Scales typography sizes, spacing steps, safe-area margins, gutters, and border radii proportionally (`scaleFactor = stage.width / 1280`, so `1920×1080` produces `1.5×` exact metrics).
4. **WCAG 2.2 AA Contrast Audit:** Runs 17 deterministic contrast checks across `normal-text`, `large-text`, `ui-component`, and `surface-distinction` categories without mutating input colors.
5. **Deterministic CSS + `@font-face` + Reduced Motion:** Sorts all `--r1-*` variables lexicographically, emits optional `@font-face` blocks strictly for `embeddable: true` fonts, and emits `@media (prefers-reduced-motion: reduce)` CSS rules matching `instant`, `fade-only`, or `static`.
6. **Agent R Brief & Content Hash:** Compiles `theme/frame.md` (`frameMarkdown` / `agentPromptBrief`) and computes a deterministic SHA-256 `contentHash`.

## 2. `--r1-*` Design Token Taxonomy
| Group | Variables |
|---|---|
| **Colors** | `--r1-color-primary`, `--r1-color-secondary`, `--r1-color-on-primary`, `--r1-color-bg`, `--r1-color-bg-secondary`, `--r1-color-bg-cover`, `--r1-color-bg-divider`, `--r1-color-bg-closing`, `--r1-color-surface`, `--r1-color-surface-elevated`, `--r1-color-text`, `--r1-color-text-secondary`, `--r1-color-muted`, `--r1-color-border`, `--r1-color-border-strong`, `--r1-color-accent`, `--r1-color-accent-secondary`, `--r1-color-success`, `--r1-color-warning`, `--r1-color-error`, `--r1-color-chart-1..N` |
| **Typography & Sizes** | `--r1-font-display`, `--r1-font-heading`, `--r1-font-body`, `--r1-font-mono`, `--r1-font-weight-{regular,medium,semibold,bold}`, `--r1-font-line-height-{display,heading,body}`, `--r1-font-tracking-{display,body,eyebrow}`, `--r1-size-{hero,h1,h2,h3,body,caption,eyebrow,stat}` |
| **Spacing & Stage** | `--r1-spacing-{xs,sm,md,lg,xl,2xl,3xl}`, `--r1-spacing-{gutter,card-padding,safe-top,safe-right,safe-bottom,safe-left}`, `--r1-stage-{width,height,scale-factor}`, `--r1-layout-{columns,content-max-width,measure-max-width,border-width,max-words-per-slide}` |
| **Shape & Depth** | `--r1-radius-{none,sm,md,lg,xl,pill}`, `--r1-shadow-{none,sm,md,lg,card}` |
| **Motion** | `--r1-motion-{runtime,profile,duration-fast,duration-normal,duration-slow,stagger,easing-standard,easing-enter,easing-exit,transition-default,transition-cover,transition-chapter,transition-fallback,transition-duration,reduced-strategy}` |
| **Legacy Compatibility Aliases** | `--r1-bg`, `--r1-surface`, `--r1-text`, `--r1-muted`, `--r1-accent`, `--r1-line`, `--r1-stage-ink`, `--r1-diagram-{accent,muted,surface,text,line}` |

## 3. Non-Destructive WCAG 2.2 AA Reporting
- Enforces `>= 4.5:1` for normal text (`text`/`muted`/`textSecondary` over `bg`/`surface`) and `>= 3.0:1` for large text and primary UI component borders.
- Never silently rewrites user theme colors. Instead, `suggestAccessibleColor()` computes closest lighter/darker `#rrggbb` options meeting the target ratio and records them in `contrast.suggestions`.

## 4. Legacy Theme Adaptation (`R1_THEMES`)
- `adaptLegacyThemeV3()` and `listBuiltInThemeSpecsV4()` support all 8 built-in R1 themes verbatim (`R1 Editorial`, `R1 Ink`, `R1 Minimal`, `R1 Data`, `R1 Midnight Executive`, `R1 Swiss Neon`, `R1 Obsidian Keynote`, `R1 Parchment`).
- Custom saved legacy themes retain their exact `name` and receive structured `LegacyThemeWarning` diagnostics for malformed legacy color/variant/font fields rather than crashing.

## 5. Theme Preview Infrastructure
- `buildThemePreviewDeck()` generates an offline 5-slide inspection deck covering `title`, `content`, `image-heavy`, `data-chart`, and `section-divider` archetypes, validated under both IR v4 and v3 `validatePresentation()`.
- `<ThemePreviewStrip />` reuses existing `SlideScene` / `ScaledSlide` primitives to preview any compiled theme cleanly in React.
