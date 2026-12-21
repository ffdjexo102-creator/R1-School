export interface BundledFontFace {
  family: string;
  weight: 400 | 600 | 700;
  subset: 'arabic' | 'latin';
  relativePath: string;
  unicodeRange: string;
  license: 'SIL OFL 1.1';
}

const ARABIC_RANGE =
  'U+0600-06FF, U+0750-077F, U+0870-088E, U+0890-0891, U+0898-08E1, U+08E3-08FF, U+FB50-FDFF, U+FE70-FEFF';
const LATIN_RANGE =
  'U+0000-00FF, U+0131, U+0152-0153, U+02BB-02BC, U+02C6, U+02DA, U+02DC, U+2000-206F, U+20AC, U+2122, U+2191, U+2193, U+2212, U+2215, U+FEFF, U+FFFD';

export const BUNDLED_FONTS: readonly BundledFontFace[] = Object.freeze([
  {
    family: 'IBM Plex Sans Arabic',
    weight: 400,
    subset: 'arabic',
    relativePath: 'ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-400-normal.woff2',
    unicodeRange: ARABIC_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'IBM Plex Sans Arabic',
    weight: 600,
    subset: 'arabic',
    relativePath: 'ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-600-normal.woff2',
    unicodeRange: ARABIC_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'IBM Plex Sans Arabic',
    weight: 700,
    subset: 'arabic',
    relativePath: 'ibm-plex-sans-arabic/ibm-plex-sans-arabic-arabic-700-normal.woff2',
    unicodeRange: ARABIC_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'IBM Plex Sans Arabic',
    weight: 400,
    subset: 'latin',
    relativePath: 'ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-400-normal.woff2',
    unicodeRange: LATIN_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'IBM Plex Sans Arabic',
    weight: 700,
    subset: 'latin',
    relativePath: 'ibm-plex-sans-arabic/ibm-plex-sans-arabic-latin-700-normal.woff2',
    unicodeRange: LATIN_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'Inter',
    weight: 400,
    subset: 'latin',
    relativePath: 'inter/inter-latin-400-normal.woff2',
    unicodeRange: LATIN_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'Inter',
    weight: 600,
    subset: 'latin',
    relativePath: 'inter/inter-latin-600-normal.woff2',
    unicodeRange: LATIN_RANGE,
    license: 'SIL OFL 1.1',
  },
  {
    family: 'Inter',
    weight: 700,
    subset: 'latin',
    relativePath: 'inter/inter-latin-700-normal.woff2',
    unicodeRange: LATIN_RANGE,
    license: 'SIL OFL 1.1',
  },
]);

/**
 * Emits `@font-face` rules for the bundled offline WOFF2 font packs.
 * Accepts a local/same-origin base URL (e.g. `"/fonts"` or `"./fonts"`).
 */
export function buildFontFaceCss(baseUrl = '/fonts'): string {
  const cleanBase = baseUrl.replace(/\/+$/, '');
  return BUNDLED_FONTS.map(
    (font) => `@font-face {
  font-family: "${font.family}";
  font-style: normal;
  font-weight: ${font.weight};
  font-display: swap;
  src: url("${cleanBase}/${font.relativePath}") format("woff2");
  unicode-range: ${font.unicodeRange};
}`,
  ).join('\n');
}
