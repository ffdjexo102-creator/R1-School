import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1SkyNightTheme = defineTheme({
  name: 'r1-sky-night',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#EFF3FA', '#060B18'],
    surface: ['#FFFFFF', '#0D162B'],
    card: ['#FFFFFF', '#0D162B'],
    popover: ['#FFFFFF', '#121E3A'],
    muted: ['#E1E8F5', '#14213D'],
    accent: ['#1E3A8A', '#60A5FA'],
    accentMuted: ['#1E3A8A1F', '#60A5FA24'],
    onAccent: ['#F8FAFF', '#061126'],
    textPrimary: ['#0B1530', '#EBF1FC'],
    textSecondary: ['#4E5E82', '#95A6C9'],
    textDisabled: ['#8D9BBE', '#4E5D82'],
    textAccent: ['#1E3A8A', '#85BAFC'],
    iconAccent: ['#1E3A8A', '#60A5FA'],
    border: ['#CFDAED', '#1C2C4B'],
    borderEmphasized: ['#AEC0E2', '#2B406B'],
    borderControl: ['#7C93C1', '#425D94'],
  }),
});
