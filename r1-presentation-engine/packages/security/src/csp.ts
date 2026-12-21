/**
 * Locked Zero-Trust Content Security Policy for `@r1/player` (Spec §6.2).
 */
export const PLAYER_CSP_DIRECTIVES: Readonly<Record<string, string>> = Object.freeze({
  'default-src': "'self'",
  'script-src': "'self'",
  'object-src': "'none'",
  'connect-src': "'none'",
  'img-src': "'self' blob: data:",
  'style-src': "'self' 'unsafe-inline'",
  'font-src': "'self' data:",
  'base-uri': "'none'",
  'form-action': "'none'",
  'frame-ancestors': "'self'",
});

export function buildPlayerCspHeader(): string {
  return Object.entries(PLAYER_CSP_DIRECTIVES)
    .map(([directive, value]) => `${directive} ${value}`)
    .join('; ');
}

/**
 * Meta-tag-compatible CSP (omits `frame-ancestors`, which browsers only allow in HTTP headers).
 */
export function buildPlayerMetaCsp(): string {
  return Object.entries(PLAYER_CSP_DIRECTIVES)
    .filter(([directive]) => directive !== 'frame-ancestors')
    .map(([directive, value]) => `${directive} ${value}`)
    .join('; ');
}
