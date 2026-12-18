import { defineTheme } from '@astryxdesign/core/theme';
import { neutralTheme } from '@astryxdesign/theme-neutral';
import { R1_MOTION, R1_RADIUS, R1_TYPOGRAPHY, r1ThemeTokens } from './createR1Theme';

export const r1MonochromeTheme = defineTheme({
  name: 'r1-monochrome',
  extends: neutralTheme,
  typography: R1_TYPOGRAPHY,
  radius: R1_RADIUS,
  motion: R1_MOTION,
  tokens: r1ThemeTokens({
    body: ['#F7F7F7', '#0A0A0A'],
    surface: ['#FFFFFF', '#141414'],
    card: ['#FFFFFF', '#141414'],
    popover: ['#FFFFFF', '#1C1C1C'],
    muted: ['#EFEFEF', '#1F1F1F'],
    accent: ['#171717', '#F5F5F5'],
    accentMuted: ['#17171718', '#F5F5F524'],
    onAccent: ['#FAFAFA', '#0D0D0D'],
    textPrimary: ['#121212', '#F2F2F2'],
    textSecondary: ['#595959', '#A3A3A3'],
    textDisabled: ['#9E9E9E', '#595959'],
    textAccent: ['#171717', '#F5F5F5'],
    iconAccent: ['#171717', '#F5F5F5'],
    border: ['#DBDBDB', '#262626'],
    borderEmphasized: ['#C2C2C2', '#3D3D3D'],
    borderControl: ['#8A8A8A', '#595959'],
  }),
});
