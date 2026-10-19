/**
 * R1 University mobile design tokens.
 *
 * Direction (per the mobile brief): premium, Apple-inspired, ivory/neutral
 * backgrounds, charcoal text, restrained emerald accents. These tokens are the
 * single source of style for every mobile screen — screens must not invent
 * ad-hoc colours or spacing.
 *
 * The token names are deliberately semantic (surface / text / accent / border)
 * so light and dark themes swap values without touching component code.
 */

export const radius = {
  sm: 8,
  md: 12,
  lg: 16,
  xl: 22,
  pill: 999,
} as const;

/** 4pt base scale. */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 24,
  xxl: 32,
  xxxl: 48,
} as const;

/** Minimum touch target, matching the web app's mobile contract (44px). */
export const MIN_TOUCH = 44;

export const typography = {
  display: { fontSize: 30, lineHeight: 36, fontWeight: '700' as const, letterSpacing: -0.6 },
  title: { fontSize: 22, lineHeight: 28, fontWeight: '700' as const, letterSpacing: -0.3 },
  heading: { fontSize: 17, lineHeight: 23, fontWeight: '600' as const, letterSpacing: -0.2 },
  body: { fontSize: 15, lineHeight: 22, fontWeight: '400' as const, letterSpacing: 0 },
  bodyStrong: { fontSize: 15, lineHeight: 22, fontWeight: '600' as const, letterSpacing: 0 },
  label: { fontSize: 13, lineHeight: 18, fontWeight: '600' as const, letterSpacing: 0.2 },
  caption: { fontSize: 12, lineHeight: 16, fontWeight: '500' as const, letterSpacing: 0.2 },
  /** Monospace-ish label used for technical metadata (ids, versions, counts). */
  mono: { fontSize: 11, lineHeight: 15, fontWeight: '600' as const, letterSpacing: 0.6 },
} as const;

export interface ThemeColors {
  /** App background (ivory in light, near-black in dark). */
  background: string;
  /** Card / sheet surface. */
  surface: string;
  /** Secondary surface (inputs, chips, skeletons). */
  surfaceMuted: string;
  /** Elevated surface for modals. */
  surfaceElevated: string;
  text: string;
  textMuted: string;
  textFaint: string;
  border: string;
  borderStrong: string;
  /** Restrained emerald accent. */
  accent: string;
  accentMuted: string;
  accentText: string;
  danger: string;
  dangerMuted: string;
  warning: string;
  warningMuted: string;
  success: string;
  skeleton: string;
  scrim: string;
}

export const lightColors: ThemeColors = {
  background: '#FBF9F5',
  surface: '#FFFFFF',
  surfaceMuted: '#F3F1EC',
  surfaceElevated: '#FFFFFF',
  text: '#1C1B19',
  textMuted: '#5C5852',
  textFaint: '#8C877E',
  border: '#E5E1D8',
  borderStrong: '#D3CEC2',
  accent: '#0F6E52',
  accentMuted: '#E4F1EC',
  accentText: '#FFFFFF',
  danger: '#A8321F',
  dangerMuted: '#FBE9E5',
  warning: '#8A6412',
  warningMuted: '#FBF1DC',
  success: '#0F6E52',
  skeleton: '#EDEAE3',
  scrim: 'rgba(28, 27, 25, 0.45)',
};

export const darkColors: ThemeColors = {
  background: '#131312',
  surface: '#1C1B1A',
  surfaceMuted: '#242322',
  surfaceElevated: '#262524',
  text: '#F4F1EA',
  textMuted: '#B4AFA4',
  textFaint: '#847F76',
  border: '#2E2D2B',
  borderStrong: '#3D3B38',
  accent: '#3FAF8B',
  accentMuted: '#1B2C27',
  accentText: '#0B1F19',
  danger: '#E08370',
  dangerMuted: '#33211D',
  warning: '#D9AC5B',
  warningMuted: '#332A18',
  success: '#3FAF8B',
  skeleton: '#262524',
  scrim: 'rgba(0, 0, 0, 0.6)',
};

export type ThemeName = 'light' | 'dark';

export interface Theme {
  name: ThemeName;
  colors: ThemeColors;
  radius: typeof radius;
  spacing: typeof spacing;
  typography: typeof typography;
  minTouch: number;
}

export const lightTheme: Theme = {
  name: 'light',
  colors: lightColors,
  radius,
  spacing,
  typography,
  minTouch: MIN_TOUCH,
};

export const darkTheme: Theme = {
  name: 'dark',
  colors: darkColors,
  radius,
  spacing,
  typography,
  minTouch: MIN_TOUCH,
};

export function themeFor(name: ThemeName): Theme {
  return name === 'dark' ? darkTheme : lightTheme;
}