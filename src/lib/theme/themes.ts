/**
 * Canonical R1 University Application Theme Registry (Web).
 *
 * Strictly application-level chrome & surface themes — presentation slide
 * themes (`src/lib/presentations/themes.ts`) stay completely independent.
 */

export type AppThemeId =
  | 'saffron'
  | 'sky-day'
  | 'sky-night'
  | 'monochrome'
  | 'green'
  | 'red';

export type ThemeMode = 'light' | 'dark' | 'system';
export type ResolvedScheme = 'light' | 'dark';

export const APP_THEME_IDS: readonly AppThemeId[] = [
  'saffron',
  'sky-day',
  'sky-night',
  'monochrome',
  'green',
  'red',
] as const;

export const DEFAULT_APP_THEME_ID: AppThemeId = 'green';
export const DEFAULT_THEME_MODE: ThemeMode = 'system';

export const THEME_MODE_STORAGE_KEY = 'r1_school_theme';
export const THEME_ID_STORAGE_KEY = 'r1_school_theme_palette';

/** HSL channels (`H S% L%`) consumed by `hsl(var(--token))` in globals.css & Tailwind. */
export interface WebThemePaletteTokens {
  background: string;
  foreground: string;
  surface: string;
  surfaceSecondary: string;
  card: string;
  cardForeground: string;
  popover: string;
  popoverForeground: string;
  primary: string;
  primaryForeground: string;
  secondary: string;
  secondaryForeground: string;
  muted: string;
  mutedForeground: string;
  accent: string;
  accentForeground: string;
  destructive: string;
  destructiveForeground: string;
  success: string;
  warning: string;
  border: string;
  input: string;
  ring: string;
  sidebar: string;
  sidebarForeground: string;
  sidebarBorder: string;
  navigation: string;
  overlay: string;
}

export interface ThemePreviewSwatches {
  background: string;
  surface: string;
  surfaceSecondary: string;
  primary: string;
  accent: string;
  border: string;
  foreground: string;
  primaryForeground: string;
}

export type PaletteLabelKey =
  | 'settings.palette.saffron'
  | 'settings.palette.skyDay'
  | 'settings.palette.skyNight'
  | 'settings.palette.monochrome'
  | 'settings.palette.green'
  | 'settings.palette.red';

export type PaletteDescriptionKey =
  | 'settings.palette.saffronDesc'
  | 'settings.palette.skyDayDesc'
  | 'settings.palette.skyNightDesc'
  | 'settings.palette.monochromeDesc'
  | 'settings.palette.greenDesc'
  | 'settings.palette.redDesc';

export interface AppThemeDefinition {
  id: AppThemeId;
  labelKey: PaletteLabelKey;
  descriptionKey: PaletteDescriptionKey;
  light: WebThemePaletteTokens;
  dark: WebThemePaletteTokens;
  preview: {
    light: ThemePreviewSwatches;
    dark: ThemePreviewSwatches;
  };
}

export const APP_THEMES: Record<AppThemeId, AppThemeDefinition> = {
  saffron: {
    id: 'saffron',
    labelKey: 'settings.palette.saffron',
    descriptionKey: 'settings.palette.saffronDesc',
    light: {
      background: '40 60% 96%',
      foreground: '32 32% 10%',
      surface: '0 0% 100%',
      surfaceSecondary: '40 46% 92%',
      card: '0 0% 100%',
      cardForeground: '32 32% 10%',
      popover: '0 0% 100%',
      popoverForeground: '32 32% 10%',
      primary: '31 92% 31%',
      primaryForeground: '43 100% 99%',
      secondary: '40 42% 91%',
      secondaryForeground: '31 35% 18%',
      muted: '40 36% 93%',
      mutedForeground: '32 18% 40%',
      accent: '41 79% 92%',
      accentForeground: '29 92% 24%',
      destructive: '0 64% 46%',
      destructiveForeground: '0 0% 99%',
      success: '152 60% 34%',
      warning: '32 90% 42%',
      border: '40 38% 85%',
      input: '40 36% 81%',
      ring: '31 92% 31%',
      sidebar: '41 58% 94%',
      sidebarForeground: '32 32% 12%',
      sidebarBorder: '40 38% 85%',
      navigation: '40 55% 97%',
      overlay: '32 35% 8%',
    },
    dark: {
      background: '33 29% 7%',
      foreground: '37 54% 93%',
      surface: '33 29% 10%',
      surfaceSecondary: '32 29% 13%',
      card: '33 29% 10%',
      cardForeground: '37 54% 93%',
      popover: '33 29% 10%',
      popoverForeground: '37 54% 93%',
      primary: '37 79% 56%',
      primaryForeground: '33 56% 7%',
      secondary: '33 25% 17%',
      secondaryForeground: '37 44% 90%',
      muted: '33 23% 15%',
      mutedForeground: '36 22% 65%',
      accent: '33 44% 16%',
      accentForeground: '39 85% 70%',
      destructive: '4 72% 60%',
      destructiveForeground: '33 56% 7%',
      success: '152 55% 52%',
      warning: '38 88% 58%',
      border: '34 26% 18%',
      input: '34 26% 21%',
      ring: '37 79% 56%',
      sidebar: '34 30% 8%',
      sidebarForeground: '37 54% 92%',
      sidebarBorder: '34 26% 17%',
      navigation: '33 29% 8%',
      overlay: '0 0% 0%',
    },
    preview: {
      light: {
        background: '#FCF8F0',
        surface: '#FFFFFF',
        surfaceSecondary: '#F5EEE0',
        primary: '#9A5006',
        accent: '#FBF1DC',
        border: '#E8DEC9',
        foreground: '#211A11',
        primaryForeground: '#FFFDF8',
      },
      dark: {
        background: '#16120C',
        surface: '#211A12',
        surfaceSecondary: '#2B2217',
        primary: '#E8A438',
        accent: '#3B2B17',
        border: '#3A2F21',
        foreground: '#F7EFE2',
        primaryForeground: '#1C1308',
      },
    },
  },
  'sky-day': {
    id: 'sky-day',
    labelKey: 'settings.palette.skyDay',
    descriptionKey: 'settings.palette.skyDayDesc',
    light: {
      background: '207 79% 97%',
      foreground: '209 51% 12%',
      surface: '0 0% 100%',
      surfaceSecondary: '207 74% 94%',
      card: '0 0% 100%',
      cardForeground: '209 51% 12%',
      popover: '0 0% 100%',
      popoverForeground: '209 51% 12%',
      primary: '201 96% 32%',
      primaryForeground: '0 0% 100%',
      secondary: '206 60% 92%',
      secondaryForeground: '209 45% 20%',
      muted: '207 52% 94%',
      mutedForeground: '209 22% 41%',
      accent: '204 94% 93%',
      accentForeground: '202 90% 25%',
      destructive: '0 64% 46%',
      destructiveForeground: '0 0% 100%',
      success: '158 62% 33%',
      warning: '32 90% 42%',
      border: '207 62% 88%',
      input: '207 58% 84%',
      ring: '201 96% 32%',
      sidebar: '208 77% 96%',
      sidebarForeground: '209 51% 12%',
      sidebarBorder: '207 62% 88%',
      navigation: '207 79% 98%',
      overlay: '210 55% 10%',
    },
    dark: {
      background: '211 49% 8%',
      foreground: '208 65% 95%',
      surface: '212 45% 12%',
      surfaceSecondary: '212 44% 16%',
      card: '212 45% 12%',
      cardForeground: '208 65% 95%',
      popover: '212 45% 12%',
      popoverForeground: '208 65% 95%',
      primary: '199 93% 60%',
      primaryForeground: '207 69% 9%',
      secondary: '211 38% 19%',
      secondaryForeground: '208 55% 92%',
      muted: '212 36% 17%',
      mutedForeground: '209 30% 67%',
      accent: '209 56% 18%',
      accentForeground: '199 95% 75%',
      destructive: '4 74% 63%',
      destructiveForeground: '207 69% 9%',
      success: '156 58% 55%',
      warning: '38 88% 58%',
      border: '211 42% 21%',
      input: '210 42% 25%',
      ring: '199 93% 60%',
      sidebar: '212 46% 10%',
      sidebarForeground: '208 65% 95%',
      sidebarBorder: '211 42% 20%',
      navigation: '211 48% 10%',
      overlay: '214 60% 4%',
    },
    preview: {
      light: {
        background: '#F3F9FE',
        surface: '#FFFFFF',
        surfaceSecondary: '#E6F2FC',
        primary: '#0369A1',
        accent: '#DCF0FE',
        border: '#CEE4F6',
        foreground: '#0F1F2E',
        primaryForeground: '#FFFFFF',
      },
      dark: {
        background: '#0B1520',
        surface: '#111E2D',
        surfaceSecondary: '#18293D',
        primary: '#38BDF8',
        accent: '#142E47',
        border: '#1F364E',
        foreground: '#EAF3FB',
        primaryForeground: '#071826',
      },
    },
  },
  'sky-night': {
    id: 'sky-night',
    labelKey: 'settings.palette.skyNight',
    descriptionKey: 'settings.palette.skyNightDesc',
    light: {
      background: '220 55% 96%',
      foreground: '224 63% 12%',
      surface: '0 0% 100%',
      surfaceSecondary: '220 50% 92%',
      card: '0 0% 100%',
      cardForeground: '224 63% 12%',
      popover: '0 0% 100%',
      popoverForeground: '224 63% 12%',
      primary: '224 64% 33%',
      primaryForeground: '223 100% 99%',
      secondary: '220 42% 91%',
      secondaryForeground: '224 55% 20%',
      muted: '220 38% 93%',
      mutedForeground: '222 25% 42%',
      accent: '214 92% 93%',
      accentForeground: '224 64% 31%',
      destructive: '0 64% 46%',
      destructiveForeground: '0 0% 100%',
      success: '158 62% 33%',
      warning: '32 90% 42%',
      border: '221 44% 87%',
      input: '221 42% 83%',
      ring: '224 64% 33%',
      sidebar: '220 57% 95%',
      sidebarForeground: '224 63% 12%',
      sidebarBorder: '221 44% 87%',
      navigation: '220 55% 97%',
      overlay: '224 65% 8%',
    },
    dark: {
      background: '223 60% 6%',
      foreground: '219 73% 96%',
      surface: '222 54% 11%',
      surfaceSecondary: '221 50% 15%',
      card: '222 54% 11%',
      cardForeground: '219 73% 96%',
      popover: '222 54% 11%',
      popoverForeground: '219 73% 96%',
      primary: '213 94% 68%',
      primaryForeground: '220 73% 9%',
      secondary: '221 42% 18%',
      secondaryForeground: '219 65% 93%',
      muted: '221 42% 16%',
      mutedForeground: '218 32% 68%',
      accent: '220 56% 20%',
      accentForeground: '212 96% 78%',
      destructive: '4 74% 64%',
      destructiveForeground: '220 73% 9%',
      success: '156 58% 55%',
      warning: '38 88% 58%',
      border: '220 46% 20%',
      input: '219 46% 24%',
      ring: '213 94% 68%',
      sidebar: '223 57% 8%',
      sidebarForeground: '219 73% 96%',
      sidebarBorder: '220 46% 19%',
      navigation: '222 58% 8%',
      overlay: '225 70% 3%',
    },
    preview: {
      light: {
        background: '#EFF3FA',
        surface: '#FFFFFF',
        surfaceSecondary: '#E1E8F5',
        primary: '#1E3A8A',
        accent: '#DCEAFE',
        border: '#CFDAED',
        foreground: '#0B1530',
        primaryForeground: '#F8FAFF',
      },
      dark: {
        background: '#060B18',
        surface: '#0D162B',
        surfaceSecondary: '#14213D',
        primary: '#60A5FA',
        accent: '#16294E',
        border: '#1C2C4B',
        foreground: '#EBF1FC',
        primaryForeground: '#061126',
      },
    },
  },
  monochrome: {
    id: 'monochrome',
    labelKey: 'settings.palette.monochrome',
    descriptionKey: 'settings.palette.monochromeDesc',
    light: {
      background: '0 0% 97%',
      foreground: '0 0% 7%',
      surface: '0 0% 100%',
      surfaceSecondary: '0 0% 94%',
      card: '0 0% 100%',
      cardForeground: '0 0% 7%',
      popover: '0 0% 100%',
      popoverForeground: '0 0% 7%',
      primary: '0 0% 9%',
      primaryForeground: '0 0% 98%',
      secondary: '0 0% 92%',
      secondaryForeground: '0 0% 12%',
      muted: '0 0% 94%',
      mutedForeground: '0 0% 41%',
      accent: '0 0% 92%',
      accentForeground: '0 0% 9%',
      destructive: '0 0% 24%',
      destructiveForeground: '0 0% 98%',
      success: '0 0% 22%',
      warning: '0 0% 32%',
      border: '0 0% 86%',
      input: '0 0% 82%',
      ring: '0 0% 9%',
      sidebar: '0 0% 95%',
      sidebarForeground: '0 0% 9%',
      sidebarBorder: '0 0% 86%',
      navigation: '0 0% 98%',
      overlay: '0 0% 4%',
    },
    dark: {
      background: '0 0% 4%',
      foreground: '0 0% 95%',
      surface: '0 0% 8%',
      surfaceSecondary: '0 0% 12%',
      card: '0 0% 8%',
      cardForeground: '0 0% 95%',
      popover: '0 0% 8%',
      popoverForeground: '0 0% 95%',
      primary: '0 0% 96%',
      primaryForeground: '0 0% 5%',
      secondary: '0 0% 15%',
      secondaryForeground: '0 0% 93%',
      muted: '0 0% 13%',
      mutedForeground: '0 0% 63%',
      accent: '0 0% 16%',
      accentForeground: '0 0% 96%',
      destructive: '0 0% 76%',
      destructiveForeground: '0 0% 6%',
      success: '0 0% 80%',
      warning: '0 0% 72%',
      border: '0 0% 18%',
      input: '0 0% 22%',
      ring: '0 0% 90%',
      sidebar: '0 0% 6%',
      sidebarForeground: '0 0% 95%',
      sidebarBorder: '0 0% 17%',
      navigation: '0 0% 6%',
      overlay: '0 0% 0%',
    },
    preview: {
      light: {
        background: '#F7F7F7',
        surface: '#FFFFFF',
        surfaceSecondary: '#EFEFEF',
        primary: '#171717',
        accent: '#EAEAEA',
        border: '#DBDBDB',
        foreground: '#121212',
        primaryForeground: '#FAFAFA',
      },
      dark: {
        background: '#0A0A0A',
        surface: '#141414',
        surfaceSecondary: '#1F1F1F',
        primary: '#F5F5F5',
        accent: '#292929',
        border: '#2E2E2E',
        foreground: '#F2F2F2',
        primaryForeground: '#0D0D0D',
      },
    },
  },
  green: {
    id: 'green',
    labelKey: 'settings.palette.green',
    descriptionKey: 'settings.palette.greenDesc',
    light: {
      background: '40 43% 96%',
      foreground: '24 10% 10%',
      surface: '0 0% 100%',
      surfaceSecondary: '43 32% 93%',
      card: '0 0% 100%',
      cardForeground: '24 10% 10%',
      popover: '0 0% 100%',
      popoverForeground: '24 10% 10%',
      primary: '159 64% 24%',
      primaryForeground: '0 0% 100%',
      secondary: '42 26% 91%',
      secondaryForeground: '158 35% 18%',
      muted: '42 24% 93%',
      mutedForeground: '30 8% 40%',
      accent: '154 44% 93%',
      accentForeground: '158 64% 19%',
      destructive: '0 66% 46%',
      destructiveForeground: '0 0% 100%',
      success: '159 64% 26%',
      warning: '32 90% 42%',
      border: '39 24% 87%',
      input: '38 24% 82%',
      ring: '159 64% 24%',
      sidebar: '42 35% 95%',
      sidebarForeground: '24 10% 10%',
      sidebarBorder: '39 24% 87%',
      navigation: '40 43% 97%',
      overlay: '24 15% 8%',
    },
    dark: {
      background: '156 16% 6%',
      foreground: '44 33% 93%',
      surface: '150 17% 9%',
      surfaceSecondary: '147 17% 13%',
      card: '150 17% 9%',
      cardForeground: '44 33% 93%',
      popover: '150 17% 9%',
      popoverForeground: '44 33% 93%',
      primary: '154 69% 58%',
      primaryForeground: '153 56% 7%',
      secondary: '152 16% 17%',
      secondaryForeground: '150 28% 90%',
      muted: '152 16% 15%',
      mutedForeground: '44 12% 64%',
      accent: '154 38% 16%',
      accentForeground: '154 65% 74%',
      destructive: '4 72% 62%',
      destructiveForeground: '153 56% 7%',
      success: '154 65% 58%',
      warning: '38 88% 58%',
      border: '152 17% 18%',
      input: '150 17% 22%',
      ring: '154 69% 58%',
      sidebar: '154 17% 8%',
      sidebarForeground: '44 33% 93%',
      sidebarBorder: '152 17% 17%',
      navigation: '154 16% 7%',
      overlay: '160 20% 2%',
    },
    preview: {
      light: {
        background: '#FAF7F1',
        surface: '#FFFFFF',
        surfaceSecondary: '#F2EFE7',
        primary: '#166549',
        accent: '#E6F4EE',
        border: '#E7E1D6',
        foreground: '#1C1917',
        primaryForeground: '#FFFFFF',
      },
      dark: {
        background: '#0D1210',
        surface: '#141C18',
        surfaceSecondary: '#1B2620',
        primary: '#4ADE9F',
        accent: '#19382B',
        border: '#26362F',
        foreground: '#F2EFE7',
        primaryForeground: '#081C13',
      },
    },
  },
  red: {
    id: 'red',
    labelKey: 'settings.palette.red',
    descriptionKey: 'settings.palette.redDesc',
    light: {
      background: '10 43% 97%',
      foreground: '0 29% 11%',
      surface: '0 0% 100%',
      surfaceSecondary: '11 33% 94%',
      card: '0 0% 100%',
      cardForeground: '0 29% 11%',
      popover: '0 0% 100%',
      popoverForeground: '0 29% 11%',
      primary: '0 54% 43%',
      primaryForeground: '10 100% 99%',
      secondary: '10 28% 92%',
      secondaryForeground: '0 32% 20%',
      muted: '10 25% 94%',
      mutedForeground: '4 14% 42%',
      accent: '6 64% 94%',
      accentForeground: '0 58% 30%',
      destructive: '0 64% 42%',
      destructiveForeground: '0 0% 100%',
      success: '152 56% 33%',
      warning: '32 88% 42%',
      border: '7 29% 88%',
      input: '8 26% 84%',
      ring: '0 54% 43%',
      sidebar: '11 39% 95%',
      sidebarForeground: '0 29% 11%',
      sidebarBorder: '7 29% 88%',
      navigation: '10 43% 98%',
      overlay: '355 30% 8%',
    },
    dark: {
      background: '353 24% 7%',
      foreground: '10 38% 94%',
      surface: '355 22% 10%',
      surfaceSecondary: '352 22% 14%',
      card: '355 22% 10%',
      cardForeground: '10 38% 94%',
      popover: '355 22% 10%',
      popoverForeground: '10 38% 94%',
      primary: '0 64% 65%',
      primaryForeground: '0 46% 8%',
      secondary: '353 20% 18%',
      secondaryForeground: '10 32% 91%',
      muted: '354 19% 16%',
      mutedForeground: '8 16% 66%',
      accent: '353 30% 18%',
      accentForeground: '0 74% 79%',
      destructive: '2 70% 62%',
      destructiveForeground: '0 46% 8%',
      success: '152 55% 54%',
      warning: '38 88% 58%',
      border: '354 19% 20%',
      input: '355 18% 24%',
      ring: '0 64% 65%',
      sidebar: '354 24% 8%',
      sidebarForeground: '10 38% 94%',
      sidebarBorder: '354 19% 19%',
      navigation: '354 24% 8%',
      overlay: '355 40% 2%',
    },
    preview: {
      light: {
        background: '#FBF6F5',
        surface: '#FFFFFF',
        surfaceSecondary: '#F5ECEA',
        primary: '#A83232',
        accent: '#F9E6E4',
        border: '#EBD9D7',
        foreground: '#241414',
        primaryForeground: '#FFF9F8',
      },
      dark: {
        background: '#160E0F',
        surface: '#211416',
        surfaceSecondary: '#2C1B1E',
        primary: '#DF6B6B',
        accent: '#3C2023',
        border: '#3D292B',
        foreground: '#F6ECEA',
        primaryForeground: '#1E0B0B',
      },
    },
  },
};

export const APP_THEME_LIST: readonly AppThemeDefinition[] = APP_THEME_IDS.map((id) => APP_THEMES[id]);

export function isAppThemeId(value: unknown): value is AppThemeId {
  return typeof value === 'string' && (APP_THEME_IDS as readonly string[]).includes(value);
}

export function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'light' || value === 'dark' || value === 'system';
}

export function resolveThemeScheme(mode: ThemeMode, systemPrefersDark: boolean): ResolvedScheme {
  if (mode === 'light' || mode === 'dark') return mode;
  return systemPrefersDark ? 'dark' : 'light';
}

export function getAppThemeDefinition(themeId?: AppThemeId | string | null): AppThemeDefinition {
  return isAppThemeId(themeId) ? APP_THEMES[themeId] : APP_THEMES[DEFAULT_APP_THEME_ID];
}

export function normalizeAppThemeId(raw: unknown): AppThemeId {
  return isAppThemeId(raw) ? raw : DEFAULT_APP_THEME_ID;
}

export function normalizeThemeMode(raw: unknown): ThemeMode {
  return isThemeMode(raw) ? raw : DEFAULT_THEME_MODE;
}
