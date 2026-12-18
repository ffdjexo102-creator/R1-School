import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1RedTheme = defineTheme({
  name: 'r1-red',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#FBF6F5', '#160E0F'],
    surface: ['#FFFFFF', '#211416'],
    card: ['#FFFFFF', '#211416'],
    popover: ['#FFFFFF', '#2A1A1D'],
    muted: ['#F5ECEA', '#2C1B1E'],
    accent: ['#A83232', '#DF6B6B'],
    accentMuted: ['#A832321F', '#DF6B6B26'],
    onAccent: ['#FFF9F8', '#1E0B0B'],
    textPrimary: ['#241414', '#F6ECEA'],
    textSecondary: ['#715353', '#BC9F9F'],
    textDisabled: ['#AD8F8F', '#6E5555'],
    textAccent: ['#8C2626', '#EC8D8D'],
    iconAccent: ['#A83232', '#DF6B6B'],
    border: ['#EBD9D7', '#3D292B'],
    borderEmphasized: ['#DAB9B6', '#56393C'],
    borderControl: ['#AA7E7A', '#754F53'],
  }),
});
