/**
 * R1 University — mobile design tokens.
 *
 * One source of truth for colour, type, spacing, radius and elevation on the
 * native app. Screens must never hard-code a hex value, a font size or a pixel
 * gap: read them from `useTheme()` / these scales so the whole app can be
 * re-skinned (and both light and dark are guaranteed complete).
 *
 * Visual direction (from the platform brief): ivory and warm neutrals for
 * surfaces, charcoal for text, a single restrained emerald accent, editorial
 * serif display type over a clean sans body, generous space, hairline borders
 * instead of heavy shadows. No neon, no gradients, no glass.
 *
 * Provenance of the palette: the neutral ramp is the existing R1 "paper" ramp
 * used by the desktop product (`--paper`, `--paper-ink`, `--paper-line` in
 * src/styles/globals.css), kept as the same warm family so web and native read
 * as one product. The accent is the emerald already present in the platform's
 * success token, promoted to the primary accent for the phone.
 */

// ─── Raw ramps ────────────────────────────────────────────────────────────────

/** Warm neutral ramp (R1 "paper"). Index 0 = lightest. */
export const neutral = {
  0: '#FFFFFF',
  25: '#FDFBF7',
  50: '#FAF7F1',
  100: '#F4F0E8',
  150: '#EDE8DE',
  200: '#E7E1D6',
  300: '#D8D1C4',
  400: '#B8AFA0',
  500: '#8C8274',
  600: '#6B6357',
  700: '#4A443C',
  800: '#302C27',
  850: '#231F1B',
  900: '#1C1917',
  950: '#12100E',
} as const;

/** Emerald accent ramp — restrained, used for emphasis only. */
export const emerald = {
  50: '#ECF6F1',
  100: '#D6EBE1',
  300: '#86C5AB',
  500: '#2E8B67',
  600: '#1F7354',
  700: '#175C43',
  800: '#124735',
  900: '#0D3327',
} as const;

export const support = {
  amber: '#B45309',
  amberSoft: '#FBF3E4',
  red: '#B42318',
  redSoft: '#FBEDEB',
  blue: '#1D4ED8',
  blueSoft: '#EEF2FF',
} as const;

// ─── Theme shape ──────────────────────────────────────────────────────────────

export interface Theme {
  scheme: 'light' | 'dark';
  /** App background — the ivory field. */
  background: string;
  /** Cards, sheets, rows that sit on `background`. */
  surface: string;
  /** A second surface step (inset fields, pressed rows). */
  surfaceSunken: string;
  /** Raised surface (modals, popovers). */
  surfaceRaised: string;
  /** Hairline border. */
  border: string;
  /** Border for emphasised containers (active, focused). */
  borderStrong: string;
  /** Primary text — charcoal. */
  text: string;
  /** Secondary text. */
  textMuted: string;
  /** Tertiary text, meta lines, placeholders. */
  textFaint: string;
  /** Text on top of `accent`. */
  onAccent: string;
  /** The single accent. */
  accent: string;
  /** Accent at low opacity for chips/selected rows. */
  accentSoft: string;
  /** Accent text on light surfaces (readable, not decorative). */
  accentText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  /** Skeleton/placeholder blocks. */
  skeleton: string;
  /** Scrim behind modals. */
  scrim: string;
  /** Tab bar / header top layer. */
  chrome: string;
}

export const lightTheme: Theme = {
  scheme: 'light',
  background: neutral[50],
  surface: neutral[0],
  surfaceSunken: neutral[100],
  surfaceRaised: neutral[0],
  border: neutral[200],
  borderStrong: neutral[300],
  text: neutral[900],
  textMuted: neutral[600],
  textFaint: neutral[500],
  onAccent: '#FFFFFF',
  accent: emerald[600],
  accentSoft: emerald[50],
  accentText: emerald[700],
  success: emerald[600],
  successSoft: emerald[50],
  warning: support.amber,
  warningSoft: support.amberSoft,
  danger: support.red,
  dangerSoft: support.redSoft,
  info: support.blue,
  infoSoft: support.blueSoft,
  skeleton: neutral[100],
  scrim: 'rgba(28, 25, 23, 0.42)',
  chrome: neutral[50],
};

export const darkTheme: Theme = {
  scheme: 'dark',
  background: neutral[950],
  surface: neutral[850],
  surfaceSunken: neutral[900],
  surfaceRaised: neutral[800],
  border: 'rgba(237, 232, 222, 0.14)',
  borderStrong: 'rgba(237, 232, 222, 0.28)',
  text: '#F5F1E8',
  textMuted: 'rgba(245, 241, 232, 0.72)',
  textFaint: 'rgba(245, 241, 232, 0.52)',
  onAccent: neutral[950],
  accent: emerald[300],
  accentSoft: 'rgba(134, 197, 171, 0.16)',
  accentText: emerald[300],
  success: emerald[300],
  successSoft: 'rgba(134, 197, 171, 0.16)',
  warning: '#E9A23B',
  warningSoft: 'rgba(233, 162, 59, 0.16)',
  danger: '#F4837A',
  dangerSoft: 'rgba(244, 131, 122, 0.16)',
  info: '#9DB2F5',
  infoSoft: 'rgba(157, 178, 245, 0.16)',
  skeleton: 'rgba(237, 232, 222, 0.10)',
  scrim: 'rgba(0, 0, 0, 0.62)',
  chrome: neutral[950],
};

export const themes = { light: lightTheme, dark: darkTheme } as const;

// ─── Spacing ──────────────────────────────────────────────────────────────────
// 4pt base grid. Named steps only, so vertical rhythm is consistent by
// construction rather than by eye.

export const spacing = {
  none: 0,
  xxs: 2,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
  huge: 40,
  giant: 56,
} as const;

export type SpacingStep = keyof typeof spacing;

// ─── Radius ───────────────────────────────────────────────────────────────────

export const radius = {
  none: 0,
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  pill: 999,
} as const;

// ─── Type scale ───────────────────────────────────────────────────────────────

export interface TypeStyle {
  fontSize: number;
  lineHeight: number;
  fontWeight: '400' | '500' | '600' | '700';
  /** Required on every variant so callers can read it without narrowing. */
  letterSpacing: number;
}

/**
 * `display` and `title` use the platform serif (matching the web product's
 * editorial Charter/Sitka display face); everything else is the platform sans.
 * `kicker` is the only uppercase style — a micro-label, as on the web.
 */
export const type = {
  display: { fontSize: 34, lineHeight: 40, fontWeight: '400', letterSpacing: -0.4 },
  title: { fontSize: 26, lineHeight: 32, fontWeight: '400', letterSpacing: -0.2 },
  heading: { fontSize: 20, lineHeight: 26, fontWeight: '600', letterSpacing: 0 },
  subheading: { fontSize: 17, lineHeight: 22, fontWeight: '600', letterSpacing: 0 },
  body: { fontSize: 16, lineHeight: 24, fontWeight: '400', letterSpacing: 0 },
  bodyStrong: { fontSize: 16, lineHeight: 24, fontWeight: '600', letterSpacing: 0 },
  small: { fontSize: 14, lineHeight: 20, fontWeight: '400', letterSpacing: 0 },
  smallStrong: { fontSize: 14, lineHeight: 20, fontWeight: '600', letterSpacing: 0 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '400', letterSpacing: 0 },
  kicker: { fontSize: 11, lineHeight: 14, fontWeight: '600', letterSpacing: 1.4 },
  metric: { fontSize: 28, lineHeight: 32, fontWeight: '400', letterSpacing: -0.3 },
} as const satisfies Record<string, TypeStyle>;

export type TypeVariant = keyof typeof type;

/** Font family per role. `serif` is used for display/title/metric only. */
export const fontFamily = {
  serif: 'serif',
  sans: 'sans-serif',
  mono: 'monospace',
} as const;

export function familyForVariant(variant: TypeVariant): string {
  return variant === 'display' || variant === 'title' || variant === 'metric'
    ? fontFamily.serif
    : fontFamily.sans;
}

// ─── Accessibility ────────────────────────────────────────────────────────────

/** Apple HIG / Material minimum touch target. Never render a control below it. */
export const hitTarget = {
  min: 44,
  comfortable: 56,
} as const;

// ─── Elevation ────────────────────────────────────────────────────────────────
// Deliberately restrained: hairline borders carry the structure, shadow only
// lifts modals off the page.

export const elevation = {
  none: {},
  card: {
    shadowColor: '#1C1917',
    shadowOpacity: 0.05,
    shadowRadius: 2,
    shadowOffset: { width: 0, height: 1 },
    elevation: 1,
  },
  overlay: {
    shadowColor: '#000000',
    shadowOpacity: 0.18,
    shadowRadius: 24,
    shadowOffset: { width: 0, height: 12 },
    elevation: 12,
  },
} as const;

/** Max content width for tablets — prevents 1000px line lengths. */
export const layout = {
  maxContentWidth: 720,
  screenPadding: spacing.xl,
} as const;