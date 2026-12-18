import type { DefinedTheme } from '@astryxdesign/core/theme';
import type { AppThemeId } from '../themes';

import { r1GreenTheme } from './r1-green';
import { r1MonochromeTheme } from './r1-monochrome';
import { r1SaffronTheme } from './r1-saffron';
import { r1SkyDayTheme } from './r1-sky-day';
import { r1SkyNightTheme } from './r1-sky-night';
import { r1RedTheme } from './r1-red';

export const R1_ASTRYX_THEMES: Record<AppThemeId, DefinedTheme> = {
  green: r1GreenTheme as unknown as DefinedTheme,
  monochrome: r1MonochromeTheme as unknown as DefinedTheme,
  saffron: r1SaffronTheme as unknown as DefinedTheme,
  'sky-day': r1SkyDayTheme as unknown as DefinedTheme,
  'sky-night': r1SkyNightTheme as unknown as DefinedTheme,
  red: r1RedTheme as unknown as DefinedTheme,
};

export function getAstryxTheme(themeId: AppThemeId): DefinedTheme {
  return R1_ASTRYX_THEMES[themeId] ?? R1_ASTRYX_THEMES.green;
}
