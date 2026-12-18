import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1SkyDayTheme = defineTheme({
  name: 'r1-sky-day',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#F3F9FE', '#0B1520'],
    surface: ['#FFFFFF', '#111E2D'],
    card: ['#FFFFFF', '#111E2D'],
    popover: ['#FFFFFF', '#17273A'],
    muted: ['#E6F2FC', '#18293D'],
    accent: ['#0369A1', '#38BDF8'],
    accentMuted: ['#0369A11F', '#38BDF824'],
    onAccent: ['#FFFFFF', '#071826'],
    textPrimary: ['#0F1F2E', '#EAF3FB'],
    textSecondary: ['#4B6780', '#96B0C6'],
    textDisabled: ['#8FA9BF', '#526C83'],
    textAccent: ['#035785', '#67CEFA'],
    iconAccent: ['#0369A1', '#38BDF8'],
    border: ['#CEE4F6', '#1F364E'],
    borderEmphasized: ['#ACD2F0', '#2E4C6C'],
    borderControl: ['#7AA8CB', '#476E96'],
  }),
});
