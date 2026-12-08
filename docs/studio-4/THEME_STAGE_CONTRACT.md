# Theme & Stage Contract (`ThemeSpecV4` & `StageConfigV4`)

**Implementation:** `src/lib/presentations/v4/theme-stage.ts`

## 1. Stage Geometry & Multi-Resolution Scaling (ADR-003)
- **Primary Canonical Stage:** `1280×720` (`hd-720p`, `16:9` aspect ratio, default safe area `insetTop: 48`, `insetRight: 64`, `insetBottom: 48`, `insetLeft: 64`, 12-column grid with `24px` gutter).
- **Full-HD Preset:** `1920×1080` (`fhd-1080p`, `16:9` aspect ratio, proportionally scaled safe margins and gutters).
- **Responsive Viewport Scaling (`computeResponsiveStageTransform`):** Supports `'contain'` (default letterboxed uniform scaling for Studio/Desktop/Android), `'cover'`, `'fit-width'`, and `'integer-only'` modes.
- **Sub-Composition Normalization (`computeSubCompositionScale`):** Scenes authored at `1920×1080` (e.g., HyperFrames compositions) scale cleanly into a `1280×720` primary stage via exact aspect-preserving uniform scale (`1280 / 1920 = 2/3`) and centering offsets.

## 2. `ThemeSpecV4Schema` Token Architecture
Every theme (`specVersion: '4.0.0'`) unifies static design tokens and motion conventions:
1. **Colors (`ThemeColorsV4`):** `bg`, `bgSecondary`, `surface`, `surfaceElevated`, `text`, `textSecondary`, `muted`, `accent`, `accentSecondary`, `line`, `lineStrong`, `positive`, `warning`, `danger`, plus `chartPalette[]`.
2. **Typography (`ThemeTypographyV4`):** `fontPair` (`display`, `body`, `mono`), modular `scale` (`heroPx`, `h1Px`, `h2Px`, `h3Px`, `bodyPx`, `captionPx`, `eyebrowPx`, `statPx`), `lineHeights`, `tracking`, and `fontAssets[]` referencing licensed embeddable assets in `AssetRegistry`.
3. **Layout (`ThemeLayoutV4`):** `safeAreaPx`, `columns`, `gutterPx`, `cardRadiusPx`, `cardPaddingPx`, `maxWordsPerSlide`.
4. **Backgrounds (`ThemeBackgroundsV4`):** Role-specific `defaultBg`, `coverBg`, `dividerBg`, `closingBg`.
5. **Motion Conventions (`ThemeMotionV4`):** Locked `runtime: 'waapi-css'`, choreography `profile` (`editorial-measured`, `keynote-crisp`, `kinetic-bold`, `data-precision`, `calm-academic`), `defaultEntranceDurationMs`, `defaultStaggerMs`, `defaultEasing`, and `reducedMotion` (`instant | fade-only | static`).
6. **Transition Conventions (`ThemeTransitionsV4`):** `defaultKind`, `coverToContentKind`, `chapterBreakKind`, `durationMs`, and `fallbackTransitionKind`.
7. **Visual Identity (`ThemeIdentityV4`):** `motif`, `borderStyle`, and `shadowPreset`.

## 3. Legacy Theme Compatibility
`themeV3ToSpecV4(v3Theme?, fallbackName?)` maps all built-in themes in `src/lib/presentations/themes.ts` (`R1_THEMES`) plus any custom v3 token overrides into valid `ThemeSpecV4` records, computing light vs dark `colorMode` via WCAG luminance (`parseCssColorValue` / `isLightRgb`).

## 4. Theme Compiler Implementation (Phase 2)
The Phase 2 Theme Compiler (`src/lib/presentations/v4/theme-compiler.ts`) implements `ThemeCompilerContract` via `R1ThemeCompiler`:
- `compile(spec, options)` and `compileSafe(rawSpec, options)` emit `CompiledThemeSystem` (normalized `--r1-*` CSS variables, stage-scaled typography/layout/motion objects, deterministic `stylesheetText`, optional `@font-face` rules, `prefers-reduced-motion` media rules, and Agent R `theme/frame.md`).
- `validateContrast(spec)` evaluates WCAG 2.2 AA (`theme-contrast.ts`) without mutating original theme colors, producing structured `failures` and non-destructive `suggestions`.
- See [THEME_COMPILER_SPEC.md](file:///c:/Users/ezeze/Desktop/R1%20Univercity/R1-School-master/R1-School-master/docs/studio-4/THEME_COMPILER_SPEC.md) for the complete `--r1-*` token taxonomy and preview architecture.
