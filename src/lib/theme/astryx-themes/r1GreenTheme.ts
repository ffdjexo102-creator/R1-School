import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1GreenTheme = defineTheme({
  name: 'r1-green',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#FAF7F1', '#0D1210'],
    surface: ['#FFFFFF', '#141C18'],
    card: ['#FFFFFF', '#141C18'],
    popover: ['#FFFFFF', '#19241E'],
    muted: ['#F2EFE7', '#1B2620'],
    accent: ['#166549', '#4ADE9F'],
    accentMuted: ['#1665491F', '#4ADE9F24'],
    onAccent: ['#FFFFFF', '#081C13'],
    textPrimary: ['#1C1917', '#F2EFE7'],
    textSecondary: ['#5D564E', '#A9B2AC'],
    textDisabled: ['#9C948A', '#5E6862'],
    textAccent: ['#14533C', '#6AE7B2'],
    iconAccent: ['#166549', '#4ADE9F'],
    border: ['#E7E1D6', '#26362F'],
    borderEmphasized: ['#D4CCBE', '#354A41'],
    borderControl: ['#9C9283', '#496357'],
  }),
});
