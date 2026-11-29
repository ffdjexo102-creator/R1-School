/**
 * R1 University — mobile design tokens.
 *
 * Centralized global application themes (Saffron, Sky Day, Sky Night,
 * Monochrome, Green, Red), each defining curated Light and Dark palettes
 * sharing semantic tokens with Web (`src/lib/theme/themes.ts`). Presentation
 * slide themes live strictly separately in `features/presentations/elements.ts`.
 */

// ─── Raw compatibility ramps ──────────────────────────────────────────────────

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

/** Emerald accent ramp. */
export const emerald = {
  50: '#E6F4EE',
  100: '#D6EBE1',
  300: '#4ADE9F',
  500: '#2E8B67',
  600: '#166549',
  700: '#114E38',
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

// ─── Application Theme Identities ─────────────────────────────────────────────

export type AppThemeId =
  | 'saffron'
  | 'sky-day'
  | 'sky-night'
  | 'monochrome'
  | 'green'
  | 'red';

export const APP_THEME_IDS: readonly AppThemeId[] = [
  'saffron',
  'sky-day',
  'sky-night',
  'monochrome',
  'green',
  'red',
] as const;

export const DEFAULT_APP_THEME_ID: AppThemeId = 'green';

export interface Theme {
  themeId: AppThemeId;
  scheme: 'light' | 'dark';
  /** App background canvas. */
  background: string;
  /** Cards, sheets, rows that sit on `background`. */
  surface: string;
  /** Secondary inset surface (subtle grouped wells, pressed rows). */
  surfaceSunken: string;
  surfaceSecondary: string;
  /** Raised surface (modals, popovers, dropdowns). */
  surfaceRaised: string;
  /** Hairline border. */
  border: string;
  /** Emphasised container border (active, focused). */
  borderStrong: string;
  /** Primary text. */
  text: string;
  /** Secondary text. */
  textMuted: string;
  /** Tertiary text, meta lines, placeholders. */
  textFaint: string;
  /** Text on top of `primary` / `accent`. */
  onAccent: string;
  primary: string;
  primaryForeground: string;
  /** Accent highlight color & accessible ink variant. */
  accent: string;
  accentSoft: string;
  accentText: string;
  success: string;
  successSoft: string;
  warning: string;
  warningSoft: string;
  danger: string;
  dangerSoft: string;
  info: string;
  infoSoft: string;
  skeleton: string;
  scrim: string;
  /** Tab bar / top header surface. */
  chrome: string;
  navigation: string;
  overlay: string;
  focus: string;
}

export interface MobileThemePalettePair {
  id: AppThemeId;
  light: Theme;
  dark: Theme;
}

export const APP_THEMES: Record<AppThemeId, MobileThemePalettePair> = {
  saffron: {
    id: 'saffron',
    light: {
      themeId: 'saffron',
      scheme: 'light',
      background: '#FCF8F0',
      surface: '#FFFFFF',
      surfaceSunken: '#F5EEE0',
      surfaceSecondary: '#F5EEE0',
      surfaceRaised: '#FFFFFF',
      border: '#E8DEC9',
      borderStrong: '#D5C6A8',
      text: '#211A11',
      textMuted: '#665743',
      textFaint: '#85755F',
      onAccent: '#FFFDF8',
      primary: '#9A5006',
      primaryForeground: '#FFFDF8',
      accent: '#9A5006',
      accentSoft: '#FBF1DC',
      accentText: '#7A3E05',
      success: '#1D7A4C',
      successSoft: '#E6F5EC',
      warning: '#B45309',
      warningSoft: '#FBF1DC',
      danger: '#B42318',
      dangerSoft: '#FCEBE9',
      info: '#1D4ED8',
      infoSoft: '#EBF1FE',
      skeleton: '#EFE6D5',
      scrim: 'rgba(25, 18, 9, 0.44)',
      chrome: '#F9F3E6',
      navigation: '#FCF8F0',
      overlay: 'rgba(25, 18, 9, 0.56)',
      focus: '#9A5006',
    },
    dark: {
      themeId: 'saffron',
      scheme: 'dark',
      background: '#16120C',
      surface: '#211A12',
      surfaceSunken: '#2B2217',
      surfaceSecondary: '#2B2217',
      surfaceRaised: '#2F2519',
      border: '#3A2F21',
      borderStrong: '#544430',
      text: '#F7EFE2',
      textMuted: '#CEC1AC',
      textFaint: '#9C8D77',
      onAccent: '#1C1308',
      primary: '#E8A438',
      primaryForeground: '#1C1308',
      accent: '#E8A438',
      accentSoft: 'rgba(232, 164, 56, 0.16)',
      accentText: '#F3C46D',
      success: '#4ADE9F',
      successSoft: 'rgba(74, 222, 159, 0.16)',
      warning: '#F59E0B',
      warningSoft: 'rgba(245, 158, 11, 0.16)',
      danger: '#F28B82',
      dangerSoft: 'rgba(242, 139, 130, 0.16)',
      info: '#93C5FD',
      infoSoft: 'rgba(147, 197, 253, 0.16)',
      skeleton: '#2E251A',
      scrim: 'rgba(0, 0, 0, 0.65)',
      chrome: '#18130D',
      navigation: '#1A140E',
      overlay: 'rgba(0, 0, 0, 0.72)',
      focus: '#E8A438',
    },
  },
  'sky-day': {
    id: 'sky-day',
    light: {
      themeId: 'sky-day',
      scheme: 'light',
      background: '#F3F9FE',
      surface: '#FFFFFF',
      surfaceSunken: '#E6F2FC',
      surfaceSecondary: '#E6F2FC',
      surfaceRaised: '#FFFFFF',
      border: '#CEE4F6',
      borderStrong: '#A9CEE9',
      text: '#0F1F2E',
      textMuted: '#46617A',
      textFaint: '#627D95',
      onAccent: '#FFFFFF',
      primary: '#0369A1',
      primaryForeground: '#FFFFFF',
      accent: '#0369A1',
      accentSoft: '#DCF0FE',
      accentText: '#075985',
      success: '#167A52',
      successSoft: '#E5F5EE',
      warning: '#B45309',
      warningSoft: '#FBF3E4',
      danger: '#B42318',
      dangerSoft: '#FCEBE9',
      info: '#0284C7',
      infoSoft: '#E0F2FE',
      skeleton: '#E1EEF9',
      scrim: 'rgba(12, 24, 38, 0.42)',
      chrome: '#EBF4FC',
      navigation: '#F3F9FE',
      overlay: 'rgba(12, 24, 38, 0.56)',
      focus: '#0369A1',
    },
    dark: {
      themeId: 'sky-day',
      scheme: 'dark',
      background: '#0B1520',
      surface: '#111E2D',
      surfaceSunken: '#18293D',
      surfaceSecondary: '#18293D',
      surfaceRaised: '#1D3047',
      border: '#1F364E',
      borderStrong: '#305173',
      text: '#EAF3FB',
      textMuted: '#A7C1D9',
      textFaint: '#7895B2',
      onAccent: '#071826',
      primary: '#38BDF8',
      primaryForeground: '#071826',
      accent: '#38BDF8',
      accentSoft: 'rgba(56, 189, 248, 0.16)',
      accentText: '#7DD3FC',
      success: '#4ADE9F',
      successSoft: 'rgba(74, 222, 159, 0.16)',
      warning: '#FBBF24',
      warningSoft: 'rgba(251, 191, 36, 0.16)',
      danger: '#F48A82',
      dangerSoft: 'rgba(244, 138, 130, 0.16)',
      info: '#7DD3FC',
      infoSoft: 'rgba(125, 211, 252, 0.16)',
      skeleton: '#192C40',
      scrim: 'rgba(4, 10, 18, 0.68)',
      chrome: '#0E1926',
      navigation: '#0E1926',
      overlay: 'rgba(4, 10, 18, 0.74)',
      focus: '#38BDF8',
    },
  },
  'sky-night': {
    id: 'sky-night',
    light: {
      themeId: 'sky-night',
      scheme: 'light',
      background: '#EFF3FA',
      surface: '#FFFFFF',
      surfaceSunken: '#E1E8F5',
      surfaceSecondary: '#E1E8F5',
      surfaceRaised: '#FFFFFF',
      border: '#CFDAED',
      borderStrong: '#AEBFE0',
      text: '#0B1530',
      textMuted: '#455478',
      textFaint: '#647396',
      onAccent: '#F8FAFF',
      primary: '#1E3A8A',
      primaryForeground: '#F8FAFF',
      accent: '#1E3A8A',
      accentSoft: '#DCEAFE',
      accentText: '#1E3A8A',
      success: '#167A52',
      successSoft: '#E5F5EE',
      warning: '#B45309',
      warningSoft: '#FBF3E4',
      danger: '#B42318',
      dangerSoft: '#FCEBE9',
      info: '#2563EB',
      infoSoft: '#DBEAFE',
      skeleton: '#DFE6F4',
      scrim: 'rgba(10, 18, 42, 0.44)',
      chrome: '#E8EEF9',
      navigation: '#EFF3FA',
      overlay: 'rgba(10, 18, 42, 0.56)',
      focus: '#1E3A8A',
    },
    dark: {
      themeId: 'sky-night',
      scheme: 'dark',
      background: '#060B18',
      surface: '#0D162B',
      surfaceSunken: '#14213D',
      surfaceSecondary: '#14213D',
      surfaceRaised: '#19294B',
      border: '#1C2C4B',
      borderStrong: '#2E4573',
      text: '#EBF1FC',
      textMuted: '#A8BBE0',
      textFaint: '#788EB8',
      onAccent: '#061126',
      primary: '#60A5FA',
      primaryForeground: '#061126',
      accent: '#60A5FA',
      accentSoft: 'rgba(96, 165, 250, 0.16)',
      accentText: '#93C5FD',
      success: '#4ADE9F',
      successSoft: 'rgba(74, 222, 159, 0.16)',
      warning: '#FBBF24',
      warningSoft: 'rgba(251, 191, 36, 0.16)',
      danger: '#F48A82',
      dangerSoft: 'rgba(244, 138, 130, 0.16)',
      info: '#93C5FD',
      infoSoft: 'rgba(147, 197, 253, 0.16)',
      skeleton: '#15223D',
      scrim: 'rgba(2, 5, 14, 0.72)',
      chrome: '#091021',
      navigation: '#091021',
      overlay: 'rgba(2, 5, 14, 0.78)',
      focus: '#60A5FA',
    },
  },
  monochrome: {
    id: 'monochrome',
    light: {
      themeId: 'monochrome',
      scheme: 'light',
      background: '#F7F7F7',
      surface: '#FFFFFF',
      surfaceSunken: '#EFEFEF',
      surfaceSecondary: '#EFEFEF',
      surfaceRaised: '#FFFFFF',
      border: '#DBDBDB',
      borderStrong: '#BDBDBD',
      text: '#121212',
      textMuted: '#575757',
      textFaint: '#737373',
      onAccent: '#FAFAFA',
      primary: '#171717',
      primaryForeground: '#FAFAFA',
      accent: '#171717',
      accentSoft: '#EAEAEA',
      accentText: '#171717',
      success: '#262626',
      successSoft: '#E5E5E5',
      warning: '#404040',
      warningSoft: '#EDEDED',
      danger: '#262626',
      dangerSoft: '#E5E5E5',
      info: '#333333',
      infoSoft: '#EAEAEA',
      skeleton: '#E8E8E8',
      scrim: 'rgba(10, 10, 10, 0.44)',
      chrome: '#F2F2F2',
      navigation: '#F7F7F7',
      overlay: 'rgba(10, 10, 10, 0.56)',
      focus: '#171717',
    },
    dark: {
      themeId: 'monochrome',
      scheme: 'dark',
      background: '#0A0A0A',
      surface: '#141414',
      surfaceSunken: '#1F1F1F',
      surfaceSecondary: '#1F1F1F',
      surfaceRaised: '#262626',
      border: '#2E2E2E',
      borderStrong: '#4A4A4A',
      text: '#F2F2F2',
      textMuted: '#B8B8B8',
      textFaint: '#8A8A8A',
      onAccent: '#0D0D0D',
      primary: '#F5F5F5',
      primaryForeground: '#0D0D0D',
      accent: '#F5F5F5',
      accentSoft: 'rgba(245, 245, 245, 0.14)',
      accentText: '#F5F5F5',
      success: '#E5E5E5',
      successSoft: 'rgba(229, 229, 229, 0.14)',
      warning: '#D4D4D4',
      warningSoft: 'rgba(212, 212, 212, 0.14)',
      danger: '#E5E5E5',
      dangerSoft: 'rgba(229, 229, 229, 0.14)',
      info: '#D4D4D4',
      infoSoft: 'rgba(212, 212, 212, 0.14)',
      skeleton: '#222222',
      scrim: 'rgba(0, 0, 0, 0.72)',
      chrome: '#0F0F0F',
      navigation: '#0F0F0F',
      overlay: 'rgba(0, 0, 0, 0.78)',
      focus: '#F5F5F5',
    },
  },
  green: {
    id: 'green',
    light: {
      themeId: 'green',
      scheme: 'light',
      background: '#FAF7F1',
      surface: '#FFFFFF',
      surfaceSunken: '#F2EFE7',
      surfaceSecondary: '#F2EFE7',
      surfaceRaised: '#FFFFFF',
      border: '#E7E1D6',
      borderStrong: '#D2C9B9',
      text: '#1C1917',
      textMuted: '#635B50',
      textFaint: '#7D7468',
      onAccent: '#FFFFFF',
      primary: '#166549',
      primaryForeground: '#FFFFFF',
      accent: '#166549',
      accentSoft: '#E6F4EE',
      accentText: '#114E38',
      success: '#166549',
      successSoft: '#E6F4EE',
      warning: '#B45309',
      warningSoft: '#FBF3E4',
      danger: '#B42318',
      dangerSoft: '#FBEDEB',
      info: '#1D4ED8',
      infoSoft: '#EEF2FF',
      skeleton: '#EDE8DE',
      scrim: 'rgba(28, 25, 23, 0.42)',
      chrome: '#F6F3EC',
      navigation: '#FAF7F1',
      overlay: 'rgba(28, 25, 23, 0.56)',
      focus: '#166549',
    },
    dark: {
      themeId: 'green',
      scheme: 'dark',
      background: '#0D1210',
      surface: '#141C18',
      surfaceSunken: '#1B2620',
      surfaceSecondary: '#1B2620',
      surfaceRaised: '#212F28',
      border: '#26362F',
      borderStrong: '#3B5247',
      text: '#F2EFE7',
      textMuted: '#BEB9AC',
      textFaint: '#8E8A7F',
      onAccent: '#081C13',
      primary: '#4ADE9F',
      primaryForeground: '#081C13',
      accent: '#4ADE9F',
      accentSoft: 'rgba(74, 222, 159, 0.16)',
      accentText: '#86E6BD',
      success: '#4ADE9F',
      successSoft: 'rgba(74, 222, 159, 0.16)',
      warning: '#E9A23B',
      warningSoft: 'rgba(233, 162, 59, 0.16)',
      danger: '#F4837A',
      dangerSoft: 'rgba(244, 131, 122, 0.16)',
      info: '#9DB2F5',
      infoSoft: 'rgba(157, 178, 245, 0.16)',
      skeleton: '#1E2A24',
      scrim: 'rgba(0, 0, 0, 0.65)',
      chrome: '#101714',
      navigation: '#101714',
      overlay: 'rgba(0, 0, 0, 0.72)',
      focus: '#4ADE9F',
    },
  },
  red: {
    id: 'red',
    light: {
      themeId: 'red',
      scheme: 'light',
      background: '#FBF6F5',
      surface: '#FFFFFF',
      surfaceSunken: '#F5ECEA',
      surfaceSecondary: '#F5ECEA',
      surfaceRaised: '#FFFFFF',
      border: '#EBD9D7',
      borderStrong: '#D8BAB6',
      text: '#241414',
      textMuted: '#6D4F4D',
      textFaint: '#8A6B69',
      onAccent: '#FFF9F8',
      primary: '#A83232',
      primaryForeground: '#FFF9F8',
      accent: '#A83232',
      accentSoft: '#F9E6E4',
      accentText: '#7D2121',
      success: '#1D7A4C',
      successSoft: '#E6F5EC',
      warning: '#B45309',
      warningSoft: '#FBF3E4',
      danger: '#9E2A2A',
      dangerSoft: '#FBE8E8',
      info: '#1D4ED8',
      infoSoft: '#EEF2FF',
      skeleton: '#EFE2E0',
      scrim: 'rgba(32, 15, 16, 0.42)',
      chrome: '#F7EEEC',
      navigation: '#FBF6F5',
      overlay: 'rgba(32, 15, 16, 0.56)',
      focus: '#A83232',
    },
    dark: {
      themeId: 'red',
      scheme: 'dark',
      background: '#160E0F',
      surface: '#211416',
      surfaceSunken: '#2C1B1E',
      surfaceSecondary: '#2C1B1E',
      surfaceRaised: '#342023',
      border: '#3D292B',
      borderStrong: '#593C3F',
      text: '#F6ECEA',
      textMuted: '#CBB6B4',
      textFaint: '#9B8280',
      onAccent: '#1E0B0B',
      primary: '#DF6B6B',
      primaryForeground: '#1E0B0B',
      accent: '#DF6B6B',
      accentSoft: 'rgba(223, 107, 107, 0.16)',
      accentText: '#F2A3A3',
      success: '#4ADE9F',
      successSoft: 'rgba(74, 222, 159, 0.16)',
      warning: '#E9A23B',
      warningSoft: 'rgba(233, 162, 59, 0.16)',
      danger: '#F28B82',
      dangerSoft: 'rgba(242, 139, 130, 0.16)',
      info: '#9DB2F5',
      infoSoft: 'rgba(157, 178, 245, 0.16)',
      skeleton: '#2D1D1F',
      scrim: 'rgba(0, 0, 0, 0.68)',
      chrome: '#1A1011',
      navigation: '#1A1011',
      overlay: 'rgba(0, 0, 0, 0.74)',
      focus: '#DF6B6B',
    },
  },
};

export const APP_THEME_LIST: readonly MobileThemePalettePair[] = APP_THEME_IDS.map((id) => APP_THEMES[id]);

export function isAppThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && (APP_THEME_IDS as readonly string[]).includes(value);
}

export function resolveThemeTokens(
  themeId: AppThemeId | string | null | undefined,
  scheme: 'light' | 'dark',
): Theme {
  const id = isAppThemeId(themeId) ? themeId : DEFAULT_APP_THEME_ID;
  return APP_THEMES[id][scheme];
}

export const lightTheme: Theme = APP_THEMES.green.light;
export const darkTheme: Theme = APP_THEMES.green.dark;
export const themes = { light: lightTheme, dark: darkTheme } as const;

// ─── Spacing ──────────────────────────────────────────────────────────────────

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
  letterSpacing: number;
}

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

export const hitTarget = {
  min: 44,
  comfortable: 56,
} as const;

// ─── Elevation ────────────────────────────────────────────────────────────────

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

export const layout = {
  maxContentWidth: 720,
  screenPadding: spacing.xl,
} as const;
