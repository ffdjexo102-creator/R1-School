import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1SaffronTheme = defineTheme({
  name: 'r1-saffron',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#FCF8F0', '#16120C'],
    surface: ['#FFFFFF', '#211A12'],
    card: ['#FFFFFF', '#211A12'],
    popover: ['#FFFFFF', '#2A2117'],
    muted: ['#F5EEE0', '#2B2217'],
    accent: ['#9A5006', '#E8A438'],
    accentMuted: ['#9A50061F', '#E8A43826'],
    onAccent: ['#FFFDF8', '#1C1308'],
    textPrimary: ['#211A11', '#F7EFE2'],
    textSecondary: ['#6E5C45', '#B9AA92'],
    textDisabled: ['#A69682', '#6C5E4D'],
    textAccent: ['#884404', '#F0B659'],
    iconAccent: ['#9A5006', '#E8A438'],
    border: ['#E8DEC9', '#3A2F21'],
    borderEmphasized: ['#D4C4A5', '#51412E'],
    borderControl: ['#9C8A6D', '#6D583F'],
  }),
});
