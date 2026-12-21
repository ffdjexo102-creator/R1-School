import type { DesignTokens } from '@r1/contracts';

export const GOLDEN_TOKENS: DesignTokens = {
  palette: {
    primary: '#FAF8F5',
    secondary: '#1C1917',
    accent: '#166549',
    text: '#1C1917',
    mutedText: '#57534E',
    surface: '#FFFFFF',
    border: '#E7E5E4',
  },
  fonts: {
    latin: 'Inter',
    arabic: 'IBM Plex Sans Arabic',
  },
  baseRadiusPx: 12,
};

/** Offline procedural SVG graphic for MediaFrame Golden Deck testing. */
export const HERO_SVG_CONTENT = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 640 480">
  <defs>
    <linearGradient id="bg" x1="0" y1="0" x2="1" y2="1">
      <stop offset="0%" stop-color="#166549"/>
      <stop offset="100%" stop-color="#0F172A"/>
    </linearGradient>
  </defs>
  <rect width="640" height="480" fill="url(#bg)"/>
  <circle cx="480" cy="160" r="110" fill="#4ADE9F" fill-opacity="0.28"/>
  <circle cx="200" cy="340" r="150" fill="#FAF8F5" fill-opacity="0.12"/>
  <rect x="80" y="180" width="220" height="12" rx="6" fill="#FAF8F5" fill-opacity="0.8"/>
  <rect x="80" y="210" width="160" height="10" rx="5" fill="#4ADE9F" fill-opacity="0.7"/>
</svg>`;
