// ─── R1 Presentation Studio: vector icons & procedural visual assets ─────────
// Self-contained inline SVG icon repertoire + procedural subject illustration
// generator. Works completely offline, satisfies the custom-code sanitizer
// allowlist (svg/g/path/circle/rect/line/polyline/polygon/text), and exports
// deterministically to standalone HTML and Present Mode.

export type R1IconName =
  | 'chart'
  | 'trend-up'
  | 'shield'
  | 'zap'
  | 'cpu'
  | 'globe'
  | 'users'
  | 'check'
  | 'alert'
  | 'clock'
  | 'layers'
  | 'target'
  | 'sparkles'
  | 'database'
  | 'heart-pulse'
  | 'rocket'
  | 'lock'
  | 'code'
  | 'compass'
  | 'award'
  | 'building'
  | 'microscope'
  | 'atom'
  | 'leaf'
  | 'landmark'
  | 'scale'
  | 'git-branch'
  | 'activity'
  | 'flame'
  | 'droplets'
  | 'mountain'
  | 'book-open';

/**
 * Clean 24x24 stroke-based icon geometry (Lucide-compatible vector paths).
 * Every fragment uses only allowlisted SVG geometry primitives.
 */
export const R1_ICON_PATHS: Record<R1IconName, string> = {
  chart:
    '<path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16V5"/>',
  'trend-up':
    '<polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>',
  shield:
    '<path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>',
  zap:
    '<polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>',
  cpu:
    '<rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/><path d="M9 1v3"/><path d="M15 1v3"/><path d="M9 20v3"/><path d="M15 20v3"/><path d="M20 9h3"/><path d="M20 14h3"/><path d="M1 9h3"/><path d="M1 14h3"/>',
  globe:
    '<circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>',
  users:
    '<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.87"/><path d="M16 3.13a4 4 0 0 1 0 7.75"/>',
  check:
    '<circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/>',
  alert:
    '<path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>',
  clock:
    '<circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>',
  layers:
    '<polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>',
  target:
    '<circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>',
  sparkles:
    '<path d="M12 3l1.9 5.1L19 10l-5.1 1.9L12 17l-1.9-5.1L5 10l5.1-1.9L12 3z"/><path d="M19 3v4"/><path d="M21 5h-4"/>',
  database:
    '<ellipse cx="12" cy="5" rx="9" ry="3"/><path d="M21 12c0 1.66-4 3-9 3s-9-1.34-9-3"/><path d="M3 5v14c0 1.66 4 3 9 3s9-1.34 9-3V5"/>',
  'heart-pulse':
    '<path d="M19.5 12.572l-7.5 7.428-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572"/><path d="M3 12h4l2-3 3 6 2-3h7"/>',
  rocket:
    '<path d="M4.5 16.5c-1.5 1.26-2 5-2 5s3.74-.5 5-2c.71-.84.7-2.13-.09-2.91a2.18 2.18 0 0 0-2.91-.09z"/><path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/><path d="M9 12H4s.55-3.03 2-4c1.62-1.08 5 0 5 0"/><path d="M12 15v5s3.03-.55 4-2c1.08-1.62 0-5 0-5"/>',
  lock:
    '<rect x="3" y="11" width="18" height="11" rx="2" ry="2"/><path d="M7 11V7a5 5 0 0 1 10 0v4"/>',
  code:
    '<polyline points="16 18 22 12 16 6"/><polyline points="8 6 2 12 8 18"/>',
  compass:
    '<circle cx="12" cy="12" r="10"/><polygon points="16.24 7.76 14.12 14.12 7.76 16.24 9.88 9.88 16.24 7.76"/>',
  award:
    '<circle cx="12" cy="8" r="7"/><polyline points="8.21 13.89 7 23 12 20 17 23 15.79 13.88"/>',
  building:
    '<rect x="4" y="2" width="16" height="20" rx="2"/><path d="M9 22v-4h6v4"/><path d="M8 6h.01"/><path d="M16 6h.01"/><path d="M12 6h.01"/><path d="M12 10h.01"/><path d="M12 14h.01"/><path d="M16 10h.01"/><path d="M16 14h.01"/><path d="M8 10h.01"/><path d="M8 14h.01"/>',
  microscope:
    '<path d="M6 18h8"/><path d="M3 22h18"/><path d="M14 22a7 7 0 1 0 0-14h-1"/><path d="M9 14h2"/><path d="M9 12a2 2 0 0 1-2-2V6h6v4a2 2 0 0 1-2 2Z"/><path d="M12 6V3a1 1 0 0 0-1-1H9a1 1 0 0 0-1 1v3"/>',
  atom:
    '<circle cx="12" cy="12" r="1"/><path d="M20.2 20.2c2.04-2.03.02-7.36-4.5-11.9-4.54-4.52-9.87-6.54-11.9-4.5-2.04 2.03-.02 7.36 4.5 11.9 4.54 4.52 9.87 6.54 11.9 4.5Z"/><path d="M15.7 15.7c4.52-4.54 6.54-9.87 4.5-11.9-2.03-2.04-7.36-.02-11.9 4.5-4.52 4.54-6.54 9.87-4.5 11.9 2.03 2.04 7.36.02 11.9-4.5Z"/>',
  leaf:
    '<path d="M11 20A7 7 0 0 1 9.8 6.1C15.5 5 17 4.48 19 2c1 2 2 4.18 2 8 0 5.5-4.78 10-10 10Z"/><path d="M2 21c0-3 1.85-5.36 5.08-6C9.5 14.52 12 13 13 12"/>',
  landmark:
    '<line x1="3" y1="22" x2="21" y2="22"/><line x1="6" y1="18" x2="6" y2="11"/><line x1="10" y1="18" x2="10" y2="11"/><line x1="14" y1="18" x2="14" y2="11"/><line x1="18" y1="18" x2="18" y2="11"/><polygon points="12 2 20 7 4 7"/>',
  scale:
    '<path d="m16 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="m2 16 3-8 3 8c-.87.65-1.92 1-3 1s-2.13-.35-3-1Z"/><path d="M7 21h10"/><path d="M12 3v18"/><path d="M3 7h2c2 0 5-1 7-2 2 1 5 2 7 2h2"/>',
  'git-branch':
    '<line x1="6" y1="3" x2="6" y2="15"/><circle cx="18" cy="6" r="3"/><circle cx="6" cy="18" r="3"/><path d="M18 9a9 9 0 0 1-9 9"/>',
  activity:
    '<polyline points="22 12 18 12 15 21 9 3 6 12 2 12"/>',
  flame:
    '<path d="M8.5 14.5A2.5 2.5 0 0 0 11 12c0-1.38-.5-2-1-3-1.072-2.143-.224-4.054 2-6 .5 2.5 2 4.9 4 6.5 2 1.6 3 3.5 3 5.5a7 7 0 1 1-14 0c0-1.153.433-2.294 1-3a2.5 2.5 0 0 0 2.5 2.5z"/>',
  droplets:
    '<path d="M7 16.3c2.2 0 4-1.83 4-4.05 0-1.16-.57-2.26-1.71-3.19S7.29 6.75 7 5.3c-.29 1.45-1.14 2.84-2.29 3.76S3 11.1 3 12.25c0 2.22 1.8 4.05 4 4.05z"/><path d="M12.56 6.6A10.97 10.97 0 0 0 14 3.02c.5 2.5 2 4.9 4 6.5s3 3.5 3 5.5a6.98 6.98 0 0 1-11.91 4.97"/>',
  mountain:
    '<path d="m8 3 4 8 5-5 5 15H2L8 3z"/>',
  'book-open':
    '<path d="M2 3h6a4 4 0 0 1 4 4v14a3 3 0 0 0-3-3H2z"/><path d="M22 3h-6a4 4 0 0 0-4 4v14a3 3 0 0 1 3-3h7z"/>',
};

export const R1_ICON_NAMES = Object.keys(R1_ICON_PATHS) as R1IconName[];

function esc(value: string): string {
  return String(value ?? '')
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;')
    .replace(/'/g, '&#39;');
}

/**
 * Render a crisp inline SVG icon from the R1 catalog. Safe for JSX
 * dangerouslySetInnerHTML, HTML export, and authored slide.source HTML.
 */
export function renderR1IconSvg(
  name: string,
  options: { size?: number; color?: string; strokeWidth?: number; className?: string } = {},
): string {
  const key = (name in R1_ICON_PATHS ? name : 'sparkles') as R1IconName;
  const size = Math.max(12, Math.min(128, Math.round(options.size ?? 22)));
  const color = esc(options.color ?? 'currentColor');
  const sw = options.strokeWidth ?? 2;
  const cls = options.className ? ` class="${esc(options.className)}"` : '';
  return `<svg${cls} width="${size}" height="${size}" viewBox="0 0 24 24" fill="none" stroke="${color}" stroke-width="${sw}" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">${R1_ICON_PATHS[key]}</svg>`;
}

const KEYWORD_ICON_RULES: Array<[RegExp, R1IconName]> = [
  [/\b(health|medical|clinic|hospital|patient|diagnos|biotech|care)\b/i, 'heart-pulse'],
  [/\b(ai|neural|model|compute|chip|gpu|algorithm|agent|ml)\b/i, 'cpu'],
  [/\b(growth|revenue|market|cagr|tam|sam|scale|roi|forecast|arr)\b/i, 'trend-up'],
  [/\b(chart|metric|stat|data|analytics|score|percent|rate|completion)\b/i, 'chart'],
  [/\b(security|hipaa|gdpr|compliance|privacy|trust|protect|audit)\b/i, 'shield'],
  [/\b(risks?|warning|issue|problem|gap|alert|threat)\b/i, 'alert'],
  [/\b(lock|auth|encrypt|zero[- ]trust|access)\b/i, 'lock'],
  [/\b(speed|fast|latency|real[- ]time|instant|energy|power)\b/i, 'zap'],
  [/\b(users?|teams?|students?|doctors?|clinicians?|customers?|people|cohort)\b/i, 'users'],
  [/\b(global|world|country|region|scale|network|cloud)\b/i, 'globe'],
  [/\b(time|timeline|roadmap|q[1-4]|phase|month|year|schedule)\b/i, 'clock'],
  [/\b(stack|layer|platform|architecture|system|infra|module|courses?|curriculum)\b/i, 'layers'],
  [/\b(goal|target|milestone|mission|objective|accuracy|precision)\b/i, 'target'],
  [/\b(launch|deploy|go[- ]to[- ]market|ship|pilot|rollout)\b/i, 'rocket'],
  [/\b(api|code|sdk|pipeline|integrate|engineering)\b/i, 'code'],
  [/\b(lab|research|science|trial|experiment|discovery)\b/i, 'microscope'],
  [/\b(storage|record|ehr|warehouse|dataset|corpus)\b/i, 'database'],
  [/\b(enterprise|school|university|institution|org|company)\b/i, 'building'],
  [/\b(winner|leader|best|award|verified|quality)\b/i, 'award'],
  [/\b(quantum|physics|photon|atom|electron|wave|relativit|particle|electrodynamic)\b/i, 'atom'],
  [/\b(carbon|forest|ecology|biosphere|boreal|climate|green|sustainable|plant)\b/i, 'leaf'],
  [/\b(ancient|bronze|civilization|rome|greece|empire|history|heritage|temple|dynasty)\b/i, 'landmark'],
  [/\b(compare|versus|balance|equity|trade-?off|law|policy|governance)\b/i, 'scale'],
  [/\b(branch|workflow|topology|reasoning|agentic|routing)\b/i, 'git-branch'],
  [/\b(ocean|thermohaline|water|marine|circulation|river|hydrology)\b/i, 'droplets'],
  [/\b(thermodynamic|heat|thermal|warming|combustion|tipping|energy)\b/i, 'flame'],
  [/\b(terrain|elevation|lithosphere|tectonic|alpine)\b/i, 'mountain'],
  [/\b(literature|philosophy|curriculum|archive|manuscript|chapter)\b/i, 'book-open'],
];

/** Deterministically pick the most fitting icon name for a label or heading. */
export function inferIconForText(text: string): R1IconName {
  const s = String(text ?? '');
  for (const [re, icon] of KEYWORD_ICON_RULES) {
    if (re.test(s)) return icon;
  }
  return 'sparkles';
}

/**
 * Art-directed procedural editorial SVG illustration for unfilled `image-slot`
 * containers. Instead of a bare gray dashed box, renders a layered architectural
 * visual with grid lines, an abstract focal composition, a topic icon, and a
 * subject badge — immediately readable in Editor, Present, and standalone HTML.
 */
export function renderSubjectIllustrationSvg(
  subject: string,
  options: { accent?: string; surface?: string; text?: string; muted?: string; line?: string } = {},
): string {
  const accent = esc(options.accent ?? '#047857');
  const surface = esc(options.surface ?? '#f8fafc');
  const text = esc(options.text ?? '#0f172a');
  const muted = esc(options.muted ?? '#64748b');
  const line = esc(options.line ?? '#e2e8f0');
  const cleanSubject = String(subject ?? 'Visual illustration').trim() || 'Visual illustration';
  const icon = inferIconForText(cleanSubject);
  const shortLabel = cleanSubject.length > 48 ? `${cleanSubject.slice(0, 45)}…` : cleanSubject;

  const gridLines: string[] = [];
  for (let x = 80; x < 640; x += 80) {
    gridLines.push(`<line x1="${x}" y1="0" x2="${x}" y2="360" stroke="${line}" stroke-width="1" stroke-opacity="0.55"/>`);
  }
  for (let y = 60; y < 360; y += 60) {
    gridLines.push(`<line x1="0" y1="${y}" x2="640" y2="${y}" stroke="${line}" stroke-width="1" stroke-opacity="0.55"/>`);
  }

  return (
    `<svg width="100%" height="100%" viewBox="0 0 640 360" preserveAspectRatio="xMidYMid slice" role="img" aria-label="${esc(cleanSubject)}">` +
    `<rect x="0" y="0" width="640" height="360" rx="14" fill="${surface}"/>` +
    `${gridLines.join('')}` +
    `<circle cx="490" cy="96" r="118" fill="${accent}" fill-opacity="0.08"/>` +
    `<circle cx="490" cy="96" r="76" fill="${accent}" fill-opacity="0.12"/>` +
    `<circle cx="150" cy="260" r="88" fill="${accent}" fill-opacity="0.07"/>` +
    `<path d="M96 250 C180 180, 260 220, 340 150 S480 120, 560 88" fill="none" stroke="${accent}" stroke-width="3" stroke-opacity="0.45" stroke-dasharray="6 6"/>` +
    `<rect x="190" y="76" width="260" height="148" rx="18" fill="#ffffff" fill-opacity="0.92" stroke="${line}" stroke-width="1.5"/>` +
    `<circle cx="320" cy="134" r="28" fill="${accent}" fill-opacity="0.14"/>` +
    `<g transform="translate(306 120) scale(1.16)" fill="none" stroke="${accent}" stroke-width="2" stroke-linecap="round" stroke-linejoin="round">${R1_ICON_PATHS[icon]}</g>` +
    `<text x="320" y="194" font-size="13" font-weight="600" text-anchor="middle" fill="${text}">${esc(shortLabel)}</text>` +
    `<rect x="156" y="254" width="328" height="32" rx="16" fill="#ffffff" fill-opacity="0.92" stroke="${line}" stroke-width="1"/>` +
    `<text x="320" y="274" font-size="12" font-weight="600" text-anchor="middle" fill="${muted}">VISUAL CONCEPT · DROP IMAGE TO REPLACE</text>` +
    `</svg>`
  );
}

/**
 * Compact reference injected into AI system prompts so the model emits crisp
 * inline SVG icons rather than emojis or empty squares.
 */
export const AGENT_ICON_CATALOG_PROMPT = `INLINE SVG ICON SYSTEM (zero emojis — use these crisp 24x24 stroke icons in authored HTML scenes):
Every icon uses <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true">…</svg>.
Available motifs you may embed inline:
- chart: <path d="M3 3v18h18"/><path d="M7 16v-4"/><path d="M12 16V8"/><path d="M17 16V5"/>
- trend-up: <polyline points="22 7 13.5 15.5 8.5 10.5 2 17"/><polyline points="16 7 22 7 22 13"/>
- shield: <path d="M12 22s8-4 8-10V5l-8-3-8 3v7c0 6 8 10 8 10z"/><path d="M9 12l2 2 4-4"/>
- zap: <polygon points="13 2 3 14 12 14 11 22 21 10 12 10 13 2"/>
- cpu: <rect x="4" y="4" width="16" height="16" rx="2"/><rect x="9" y="9" width="6" height="6"/>
- globe: <circle cx="12" cy="12" r="10"/><line x1="2" y1="12" x2="22" y2="12"/><path d="M12 2a15.3 15.3 0 0 1 4 10 15.3 15.3 0 0 1-4 10 15.3 15.3 0 0 1-4-10 15.3 15.3 0 0 1 4-10z"/>
- users: <path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/>
- check: <circle cx="12" cy="12" r="10"/><path d="M9 12l2 2 4-4"/>
- alert: <path d="M10.29 3.86L1.82 18a2 2 0 0 0 1.71 3h16.94a2 2 0 0 0 1.71-3L13.71 3.86a2 2 0 0 0-3.42 0z"/><line x1="12" y1="9" x2="12" y2="13"/><line x1="12" y1="17" x2="12.01" y2="17"/>
- clock: <circle cx="12" cy="12" r="10"/><polyline points="12 6 12 12 16 14"/>
- layers: <polygon points="12 2 2 7 12 12 22 7 12 2"/><polyline points="2 17 12 22 22 17"/><polyline points="2 12 12 17 22 12"/>
- target: <circle cx="12" cy="12" r="10"/><circle cx="12" cy="12" r="6"/><circle cx="12" cy="12" r="2"/>
- heart-pulse: <path d="M19.5 12.572l-7.5 7.428-7.5-7.428A5 5 0 1 1 12 6.006a5 5 0 1 1 7.5 6.572"/><path d="M3 12h4l2-3 3 6 2-3h7"/>
- rocket: <path d="M12 15l-3-3a22 22 0 0 1 2-3.95A12.88 12.88 0 0 1 22 2c0 2.72-.78 7.5-6 11a22.35 22.35 0 0 1-4 2z"/>`;
