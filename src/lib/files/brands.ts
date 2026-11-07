// ─── R1 File System: brand profiles (Phase 3) ────────────────────────────────
// Reusable brand identity: logos, palettes, fonts, typography, backgrounds.
// Payload is validated + mapped to presentation theme tokens; the agent and
// the human editor share the same mapping.

export interface BrandPayload {
  name: string;
  logos: string[]; // file ids
  primaryColor: string;
  secondaryColor: string;
  palette: string[];
  fonts: { heading?: string; body?: string };
  typography: { headingSize?: number; bodySize?: number };
  background: string;
  guidelines: string;
}

const HEX = /^#(?:[0-9a-fA-F]{3}|[0-9a-fA-F]{6})$/;

export function isColor(value: unknown): value is string {
  return typeof value === 'string' && HEX.test(value.trim());
}

/** Validate + normalize a brand payload. Returns errors (empty = valid). */
export function validateBrandPayload(payload: unknown): { ok: boolean; errors: string[]; value?: BrandPayload } {
  const errors: string[] = [];
  const p = (payload ?? {}) as Record<string, unknown>;

  const name = typeof p.name === 'string' ? p.name.trim() : '';
  if (!name) errors.push('Brand name is required.');
  if (name.length > 120) errors.push('Brand name exceeds 120 characters.');

  const logos = Array.isArray(p.logos)
    ? p.logos.filter((x): x is string => typeof x === 'string' && x.trim().length > 0)
    : [];
  if (p.logos !== undefined && !Array.isArray(p.logos)) errors.push('logos must be an array of file ids.');

  const primaryColor = typeof p.primaryColor === 'string' ? p.primaryColor.trim() : '';
  if (primaryColor && !isColor(primaryColor)) errors.push('primaryColor must be a hex color (#rgb or #rrggbb).');
  const secondaryColor = typeof p.secondaryColor === 'string' ? p.secondaryColor.trim() : '';
  if (secondaryColor && !isColor(secondaryColor)) errors.push('secondaryColor must be a hex color (#rgb or #rrggbb).');

  const palette = Array.isArray(p.palette) ? p.palette.filter(isColor) : [];
  if (palette.length > 12) errors.push('palette is limited to 12 colors.');

  const fontsObj = (p.fonts ?? {}) as Record<string, unknown>;
  const fonts: BrandPayload['fonts'] = {};
  for (const key of ['heading', 'body'] as const) {
    const v = fontsObj[key];
    if (typeof v === 'string' && v.trim()) fonts[key] = v.trim().slice(0, 120);
  }

  const typo = (p.typography ?? {}) as Record<string, unknown>;
  const typography: BrandPayload['typography'] = {};
  for (const key of ['headingSize', 'bodySize'] as const) {
    const v = typo[key];
    if (typeof v === 'number' && v > 0 && v <= 500) typography[key] = v;
  }

  const background = typeof p.background === 'string' ? p.background.trim().slice(0, 500) : '';
  const guidelines = typeof p.guidelines === 'string' ? p.guidelines.trim().slice(0, 2000) : '';

  if (errors.length) return { ok: false, errors };
  return {
    ok: true,
    errors,
    value: { name, logos, primaryColor: primaryColor || '#111111', secondaryColor: secondaryColor || '#666666', palette, fonts, typography, background, guidelines },
  };
}

/** Map a brand payload to presentation theme tokens (existing themes.ts shape). */
export function brandToThemeTokens(brand: BrandPayload): Record<string, string> {
  const tokens: Record<string, string> = {};
  tokens['--r1-brand-primary'] = brand.primaryColor;
  tokens['--r1-brand-secondary'] = brand.secondaryColor;
  brand.palette.forEach((c, i) => {
    tokens[`--r1-brand-color-${i + 1}`] = c;
  });
  if (brand.fonts.heading) tokens['--r1-font-heading'] = brand.fonts.heading;
  if (brand.fonts.body) tokens['--r1-font-body'] = brand.fonts.body;
  if (brand.background) tokens['--r1-bg'] = brand.background;
  return tokens;
}
