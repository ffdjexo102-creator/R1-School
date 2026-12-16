/**
 * R1 Presentation Design Engine — Bespoke Design System (Typography & Color Engine).
 *
 * Replaces static preset lock-in with subject-authentic Art Direction, optical typography
 * stacks, multi-stop canvas gradients, semantic chart palettes, and mathematical WCAG
 * contrast verification/normalization via `contrast-guard.ts`.
 */

import {
  contrastRatio,
  isLightRgb,
  parseCssColorValue,
  relativeLuminance,
  type RgbColor,
} from '../contrast-guard';
import { findTheme, type ThemeDef } from '../themes';

export type VisualMotifKind =
  | 'neural-lattice'
  | 'archival-meridian'
  | 'field-vectors'
  | 'swiss-grid'
  | 'biosphere-contours'
  | 'architectural-axonometric'
  | 'clinical-waveform'
  | 'editorial-monolith';

export interface DesignTokens {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  accent: string;
  accentSecondary: string;
  line: string;
  positive: string;
  warning: string;
  canvasGradient: string;
}

export interface FontPairSpec {
  display: string;
  body: string;
  mono: string;
}

export interface TypeScaleSpec {
  coverTitlePx: number;
  slideTitlePx: number;
  leadPx: number;
  bodyPx: number;
  captionPx: number;
  measureCh: number;
  titleTracking: string;
}

export interface ArtDirectedDesignSystem {
  artDirectionId: string;
  artDirectionName: string;
  domain: string;
  baseThemeName: ThemeDef['name'];
  variant: ThemeDef['variant'];
  isDark: boolean;
  visualMotif: VisualMotifKind;
  tokens: DesignTokens;
  chartPalette: [string, string, string, string, string];
  fontPair: FontPairSpec;
  typeScale: TypeScaleSpec;
  shapeVocabulary: string[];
  tone: string;
  rationale: string;
}

type RawTokenSeed = {
  bg: string;
  surface: string;
  surfaceAlt: string;
  text: string;
  muted: string;
  accent: string;
  accentSecondary: string;
  line: string;
  positive: string;
  warning: string;
  gradientAngle?: number;
  gradientGlow?: string;
};

interface PresetArtDirection {
  id: string;
  name: string;
  domain: string;
  baseThemeName: ThemeDef['name'];
  variant: ThemeDef['variant'];
  visualMotif: VisualMotifKind;
  tokens: RawTokenSeed;
  chartPalette: [string, string, string, string, string];
  fontPair: FontPairSpec;
  typeScale: TypeScaleSpec;
  shapeVocabulary: string[];
  toneLabel: string;
  rationale: string;
}

const FONT_STACKS = {
  techDisplay: "'Space Grotesk', 'Inter', system-ui, 'IBM Plex Sans Arabic', sans-serif",
  techBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  classicalDisplay: "'Fraunces', 'Book Antiqua', Georgia, serif",
  classicalBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  physicsDisplay: "'Playfair Display', Georgia, 'Times New Roman', serif",
  physicsBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  swissDisplay: "'DM Sans', 'Inter', system-ui, 'IBM Plex Sans Arabic', sans-serif",
  swissBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  earthDisplay: "'Merriweather', Georgia, serif",
  earthBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  archDisplay: "'Plus Jakarta Sans', 'Inter', Arial, 'IBM Plex Sans Arabic', sans-serif",
  archBody: "'Inter', system-ui, -apple-system, 'IBM Plex Sans Arabic', sans-serif",
  arabicDisplay: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Inter', system-ui, sans-serif",
  arabicBody: "'IBM Plex Sans Arabic', 'Noto Sans Arabic', 'Inter', system-ui, sans-serif",
  monoCode: "'JetBrains Mono', ui-monospace, 'Cascadia Mono', monospace",
  monoClassic: "'JetBrains Mono', ui-monospace, 'Courier New', monospace",
} as const;

const ART_DIRECTIONS: Record<string, PresetArtDirection> = {
  ai_computational: {
    id: 'ai-computational',
    name: 'Computational Midnight Lattice',
    domain: 'artificial-intelligence',
    baseThemeName: 'R1 Midnight Executive',
    variant: 'hero',
    visualMotif: 'neural-lattice',
    tokens: {
      bg: '#090E1A',
      surface: '#11192C',
      surfaceAlt: '#17223B',
      text: '#F4F7FB',
      muted: '#A9B8D0',
      accent: '#38BDF8',
      accentSecondary: '#A78BFA',
      line: '#233252',
      positive: '#34D399',
      warning: '#FBBF24',
      gradientAngle: 142,
      gradientGlow: '#17284A',
    },
    chartPalette: ['#38BDF8', '#A78BFA', '#34D399', '#FBBF24', '#F472B6'],
    fontPair: {
      display: FONT_STACKS.techDisplay,
      body: FONT_STACKS.techBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'neural attention arcs',
      'precision tensor gridlines',
      'chamfered glass telemetry panels',
      'luminance node markers',
    ],
    toneLabel: 'analytical, precise, computational',
    rationale: 'Deep midnight observatory canvas evokes latent vector space, pairing razor-sharp geometric grotesk headings with electric cyan and spectral violet telemetry accents.',
  },

  ancient_archival: {
    id: 'ancient-archival',
    name: 'Archival Terracotta & Vellum',
    domain: 'ancient-history',
    baseThemeName: 'R1 Parchment',
    variant: 'editorial',
    visualMotif: 'archival-meridian',
    tokens: {
      bg: '#F6EFE2',
      surface: '#FFFDF8',
      surfaceAlt: '#EFE3CE',
      text: '#221912',
      muted: '#614E40',
      accent: '#B54022',
      accentSecondary: '#8A5A19',
      line: '#DDD0BA',
      positive: '#2F6F4E',
      warning: '#B45309',
      gradientAngle: 150,
      gradientGlow: '#ECE0CA',
    },
    chartPalette: ['#B54022', '#8A5A19', '#2F6F4E', '#365573', '#7C3F58'],
    fontPair: {
      display: FONT_STACKS.classicalDisplay,
      body: FONT_STACKS.classicalBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 60,
      titleTracking: '-0.015em',
    },
    shapeVocabulary: [
      'cartographic meridian arcs',
      'fluted double-hairline museum rules',
      'terracotta tablet borders',
      'stratigraphic era bands',
    ],
    toneLabel: 'scholarly, archival, narrative',
    rationale: 'Warm museum vellum and fired terracotta pigments paired with classical Palatino display typography evoke archival inscriptions, trade maps, and stratigraphic timelines.',
  },

  physics_cosmos: {
    id: 'physics-cosmos',
    name: 'Relativistic Cosmos & Amber',
    domain: 'physics',
    baseThemeName: 'R1 Obsidian Keynote',
    variant: 'hero',
    visualMotif: 'field-vectors',
    tokens: {
      bg: '#0B0D18',
      surface: '#14182B',
      surfaceAlt: '#1B213B',
      text: '#F5F7FF',
      muted: '#B0B8D4',
      accent: '#F59E0B',
      accentSecondary: '#22D3EE',
      line: '#283052',
      positive: '#2DD4BF',
      warning: '#FB7185',
      gradientAngle: 135,
      gradientGlow: '#1C1E3C',
    },
    chartPalette: ['#F59E0B', '#22D3EE', '#A78BFA', '#2DD4BF', '#FB7185'],
    fontPair: {
      display: FONT_STACKS.physicsDisplay,
      body: FONT_STACKS.physicsBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 56,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'harmonic wave interference contours',
      'phase-space coordinate ticks',
      'Feynman-inspired vector vertices',
      'synchrotron hairline orbits',
    ],
    toneLabel: 'rigorous, luminous, scientific',
    rationale: 'Chamber-dark cosmos contrasts radiant synchrotron amber and Cherenkov cyan phase trajectories against crisp academic serif headings.',
  },

  business_swiss: {
    id: 'business-swiss',
    name: 'Neo-Swiss Strategic Cobalt',
    domain: 'business-strategy',
    baseThemeName: 'R1 Minimal',
    variant: 'data',
    visualMotif: 'swiss-grid',
    tokens: {
      bg: '#F4F6FA',
      surface: '#FFFFFF',
      surfaceAlt: '#E9EEF7',
      text: '#0D1526',
      muted: '#4A5873',
      accent: '#1D4ED8',
      accentSecondary: '#0F766E',
      line: '#D4DCEB',
      positive: '#047857',
      warning: '#B45309',
      gradientAngle: 155,
      gradientGlow: '#E6ECF8',
    },
    chartPalette: ['#1D4ED8', '#0F766E', '#D97706', '#4338CA', '#DC2626'],
    fontPair: {
      display: FONT_STACKS.swissDisplay,
      body: FONT_STACKS.swissBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 44,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'Modular Swiss index bars',
      'structural coordinate hairlines',
      'asymmetric decision matrices',
      'kinetic flywheel rings',
    ],
    toneLabel: 'crisp, executive, decisive',
    rationale: 'International Typographic Style clarity: cool gallery white and signal cobalt command boardroom attention while keeping quantitative comparison effortless.',
  },

  env_biosphere: {
    id: 'env-biosphere',
    name: 'Biosphere Canopy & Ochre',
    domain: 'environmental-science',
    baseThemeName: 'R1 Ink',
    variant: 'editorial',
    visualMotif: 'biosphere-contours',
    tokens: {
      bg: '#0C1A16',
      surface: '#132721',
      surfaceAlt: '#19332B',
      text: '#F0F7F4',
      muted: '#A7C4B8',
      accent: '#34D399',
      accentSecondary: '#FBBF24',
      line: '#234439',
      positive: '#34D399',
      warning: '#F59E0B',
      gradientAngle: 145,
      gradientGlow: '#14332A',
    },
    chartPalette: ['#34D399', '#38BDF8', '#FBBF24', '#FB7185', '#A3E635'],
    fontPair: {
      display: FONT_STACKS.earthDisplay,
      body: FONT_STACKS.earthBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'topographic biome contours',
      'oceanic circulation streamlines',
      'organic equilibrium rings',
      'carbon flux vector arrows',
    ],
    toneLabel: 'urgent, grounded, ecological',
    rationale: 'Abyssal canopy green paired with bioluminescent chlorophyll mint and solar ochre visualizes planetary carbon sinks, ocean currents, and ecological tipping thresholds.',
  },

  architecture_tectonic: {
    id: 'architecture-tectonic',
    name: 'Tectonic Drafting Concrete',
    domain: 'architecture',
    baseThemeName: 'R1 Data',
    variant: 'minimal',
    visualMotif: 'architectural-axonometric',
    tokens: {
      bg: '#ECEAE4',
      surface: '#FAF8F4',
      surfaceAlt: '#E2DFD7',
      text: '#171717',
      muted: '#525252',
      accent: '#C94112',
      accentSecondary: '#1D4ED8',
      line: '#D1CEC5',
      positive: '#15803D',
      warning: '#B45309',
      gradientAngle: 150,
      gradientGlow: '#E2DFD6',
    },
    chartPalette: ['#C94112', '#1D4ED8', '#15803D', '#78350F', '#404040'],
    fontPair: {
      display: FONT_STACKS.archDisplay,
      body: FONT_STACKS.archBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 64,
      slideTitlePx: 45,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 56,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'isometric structural planes',
      'dimension-line tick marks',
      'drafting coordinate crosses',
      'cantilever callout bands',
    ],
    toneLabel: 'structural, tectonic, disciplined',
    rationale: 'Architectural drafting board aesthetic using warm concrete paper, precision CAD ink rules, and cadmium vermilion focal accents.',
  },

  medical_clinical: {
    id: 'medical-clinical',
    name: 'Clinical Precision Porcelain',
    domain: 'biomedicine',
    baseThemeName: 'R1 Data',
    variant: 'data',
    visualMotif: 'clinical-waveform',
    tokens: {
      bg: '#F4F9FA',
      surface: '#FFFFFF',
      surfaceAlt: '#E6F1F4',
      text: '#0F172A',
      muted: '#475569',
      accent: '#0F766E',
      accentSecondary: '#BE123C',
      line: '#CEE0E5',
      positive: '#047857',
      warning: '#B45309',
      gradientAngle: 155,
      gradientGlow: '#E3F0F4',
    },
    chartPalette: ['#0F766E', '#0284C7', '#BE123C', '#6D28D9', '#D97706'],
    fontPair: {
      display: FONT_STACKS.techDisplay,
      body: FONT_STACKS.techBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 44,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'telemetry signal waveforms',
      'precision diagnostic panels',
      'clinical cohort matrices',
      'clean sterile dividers',
    ],
    toneLabel: 'clinical, objective, evidence-led',
    rationale: 'High-clarity clinical porcelain surface pairs diagnostic teal with crimson signal highlights for medical evidence, triage workflows, and biological pathways.',
  },

  editorial_oxblood: {
    id: 'editorial-oxblood',
    name: 'Avant-Garde Editorial Ink',
    domain: 'humanities',
    baseThemeName: 'R1 Obsidian Keynote',
    variant: 'quote',
    visualMotif: 'editorial-monolith',
    tokens: {
      bg: '#161015',
      surface: '#221920',
      surfaceAlt: '#2C2029',
      text: '#FBF6F0',
      muted: '#C8B8B0',
      accent: '#FB7185',
      accentSecondary: '#F59E0B',
      line: '#3B2C36',
      positive: '#34D399',
      warning: '#FBBF24',
      gradientAngle: 145,
      gradientGlow: '#291722',
    },
    chartPalette: ['#FB7185', '#F59E0B', '#38BDF8', '#A78BFA', '#34D399'],
    fontPair: {
      display: FONT_STACKS.classicalDisplay,
      body: FONT_STACKS.techBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 44,
      leadPx: 21,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'dramatic editorial monolith slabs',
      'luminous hairline frames',
      'typographic pull-quote brackets',
      'balanced asymmetrical margins',
    ],
    toneLabel: 'editorial, authoritative, reflective',
    rationale: 'Magazine-editorial oxblood dark stage creates literary gravitas with high-contrast serif display type and warm rose-gold focal punctuation.',
  },

  obsidian_cinema: {
    id: 'obsidian-cinema',
    name: 'Obsidian Cinema & Amber Brass',
    domain: 'executive-storytelling',
    baseThemeName: 'R1 Obsidian Keynote',
    variant: 'hero',
    visualMotif: 'editorial-monolith',
    tokens: {
      bg: '#0B0B0D',
      surface: '#16161B',
      surfaceAlt: '#212129',
      text: '#F8FAFC',
      muted: '#A1A1AA',
      accent: '#F59E0B',
      accentSecondary: '#38BDF8',
      line: '#2E2E38',
      positive: '#34D399',
      warning: '#FB923C',
      gradientAngle: 145,
      gradientGlow: '#1C1810',
    },
    chartPalette: ['#F59E0B', '#38BDF8', '#34D399', '#A78BFA', '#F472B6'],
    fontPair: {
      display: FONT_STACKS.classicalDisplay,
      body: FONT_STACKS.swissBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 64,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 56,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'cinematic widescreen letterbox bands',
      'brass hairline dividers',
      'obsidian matte cards',
      'spotlight rim highlights',
    ],
    toneLabel: 'cinematic, decisive, keynote',
    rationale: 'Deep obsidian keynote stage with burnished amber brass headlines and dramatic contrast.',
  },

  nordic_paper: {
    id: 'nordic-paper',
    name: 'Nordic Mist & Royal Cobalt',
    domain: 'education-research',
    baseThemeName: 'R1 Minimal',
    variant: 'minimal',
    visualMotif: 'swiss-grid',
    tokens: {
      bg: '#F3F6F9',
      surface: '#FFFFFF',
      surfaceAlt: '#E6ECF2',
      text: '#0F172A',
      muted: '#475569',
      accent: '#1D4ED8',
      accentSecondary: '#0D9488',
      line: '#CBD5E1',
      positive: '#059669',
      warning: '#D97706',
      gradientAngle: 155,
      gradientGlow: '#E8EFF7',
    },
    chartPalette: ['#1D4ED8', '#0D9488', '#4F46E5', '#D97706', '#DC2626'],
    fontPair: {
      display: FONT_STACKS.swissDisplay,
      body: FONT_STACKS.swissBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 42,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 60,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'orthographic modular frames',
      'hairline index gutters',
      'crisp tabular rhythm',
      'quiet cool negative space',
    ],
    toneLabel: 'lucid, academic, structured',
    rationale: 'Crisp Nordic paper luminosity paired with deep royal cobalt hierarchy for academic and analytical clarity.',
  },

  terracotta_atelier: {
    id: 'terracotta-atelier',
    name: 'Terracotta Atelier & Sage',
    domain: 'heritage-culture',
    baseThemeName: 'R1 Parchment',
    variant: 'editorial',
    visualMotif: 'archival-meridian',
    tokens: {
      bg: '#FAF3ED',
      surface: '#FFFFFF',
      surfaceAlt: '#F2E5D9',
      text: '#231710',
      muted: '#665144',
      accent: '#C2410C',
      accentSecondary: '#0F766E',
      line: '#E2CFC0',
      positive: '#0F766E',
      warning: '#B45309',
      gradientAngle: 148,
      gradientGlow: '#F1DFD0',
    },
    chartPalette: ['#C2410C', '#0F766E', '#B45309', '#4338CA', '#7C2D12'],
    fontPair: {
      display: FONT_STACKS.classicalDisplay,
      body: FONT_STACKS.classicalBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 56,
      titleTracking: '-0.015em',
    },
    shapeVocabulary: [
      'terracotta gallery plaques',
      'arched folio captions',
      'warm clay divider rules',
      'curated exhibition spacing',
    ],
    toneLabel: 'tactile, cultural, refined',
    rationale: 'Warm atelier clay ivory balanced by burnt terracotta accents and deep teal counterpoint.',
  },

  midnight_aerospace: {
    id: 'midnight-aerospace',
    name: 'Aerospace Graphite & Teal',
    domain: 'systems-engineering',
    baseThemeName: 'R1 Midnight Executive',
    variant: 'data',
    visualMotif: 'field-vectors',
    tokens: {
      bg: '#08121E',
      surface: '#102033',
      surfaceAlt: '#172C45',
      text: '#F1F5F9',
      muted: '#94A3B8',
      accent: '#2DD4BF',
      accentSecondary: '#FB923C',
      line: '#233D5B',
      positive: '#34D399',
      warning: '#FBBF24',
      gradientAngle: 138,
      gradientGlow: '#122940',
    },
    chartPalette: ['#2DD4BF', '#FB923C', '#60A5FA', '#34D399', '#F472B6'],
    fontPair: {
      display: FONT_STACKS.techDisplay,
      body: FONT_STACKS.techBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 42,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 12.5,
      measureCh: 58,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'telemetry vector callouts',
      'instrument hairline ticks',
      'chamfered technical blocks',
      'caliper rail dividers',
    ],
    toneLabel: 'technical, resilient, precision',
    rationale: 'Deep naval aerospace dark theme pairing bioluminescent teal vectors with high-legibility tabular telemetry.',
  },

  botanical_conservatory: {
    id: 'botanical-conservatory',
    name: 'Botanical Forest & Cream',
    domain: 'life-earth-sciences',
    baseThemeName: 'R1 Editorial',
    variant: 'two-column',
    visualMotif: 'biosphere-contours',
    tokens: {
      bg: '#F2F7F4',
      surface: '#FFFFFF',
      surfaceAlt: '#E2ECE6',
      text: '#10241B',
      muted: '#426052',
      accent: '#065F46',
      accentSecondary: '#B45309',
      line: '#C7DBD0',
      positive: '#059669',
      warning: '#D97706',
      gradientAngle: 144,
      gradientGlow: '#E0ECE5',
    },
    chartPalette: ['#065F46', '#B45309', '#0284C7', '#0D9488', '#65A30D'],
    fontPair: {
      display: FONT_STACKS.earthDisplay,
      body: FONT_STACKS.earthBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 42,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 58,
      titleTracking: '-0.015em',
    },
    shapeVocabulary: [
      'topographic leaf contours',
      'botanical specimen captions',
      'soft rounded field cards',
      'deep forest hairline borders',
    ],
    toneLabel: 'organic, lucid, grounded',
    rationale: 'Herbarium-inspired pale sage canvas anchored by forest emerald headings and warm ochre warmth.',
  },

  cobalt_systems: {
    id: 'cobalt-systems',
    name: 'Cobalt Alabaster & Indigo',
    domain: 'software-architecture',
    baseThemeName: 'R1 Data',
    variant: 'data',
    visualMotif: 'architectural-axonometric',
    tokens: {
      bg: '#F8FAFC',
      surface: '#FFFFFF',
      surfaceAlt: '#EEF2FF',
      text: '#0F172A',
      muted: '#475569',
      accent: '#2563EB',
      accentSecondary: '#7C3AED',
      line: '#CBD5E1',
      positive: '#059669',
      warning: '#EA580C',
      gradientAngle: 140,
      gradientGlow: '#E7EEFE',
    },
    chartPalette: ['#2563EB', '#7C3AED', '#059669', '#EA580C', '#0891B2'],
    fontPair: {
      display: FONT_STACKS.archDisplay,
      body: FONT_STACKS.archBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 42,
      leadPx: 19,
      bodyPx: 16,
      captionPx: 12.5,
      measureCh: 60,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'axonometric system planes',
      'modular pipeline badges',
      'crisp 1px indigo dividers',
      'structured benchmark panels',
    ],
    toneLabel: 'systematic, crisp, modern',
    rationale: 'Clean architectural alabaster background punctuated by electric cobalt and indigo structural layers.',
  },

  japanese_washi: {
    id: 'japanese-washi',
    name: 'Washi Paper & Vermilion',
    domain: 'philosophy-arts',
    baseThemeName: 'R1 Editorial',
    variant: 'editorial',
    visualMotif: 'editorial-monolith',
    tokens: {
      bg: '#F7F4EE',
      surface: '#FFFEFA',
      surfaceAlt: '#ECE6DA',
      text: '#1C1917',
      muted: '#57534E',
      accent: '#B91C1C',
      accentSecondary: '#374151',
      line: '#DCD5C8',
      positive: '#15803D',
      warning: '#B45309',
      gradientAngle: 160,
      gradientGlow: '#EDE7DB',
    },
    chartPalette: ['#B91C1C', '#374151', '#15803D', '#B45309', '#1D4ED8'],
    fontPair: {
      display: FONT_STACKS.classicalDisplay,
      body: FONT_STACKS.classicalBody,
      mono: FONT_STACKS.monoClassic,
    },
    typeScale: {
      coverTitlePx: 62,
      slideTitlePx: 44,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 13,
      measureCh: 54,
      titleTracking: '-0.02em',
    },
    shapeVocabulary: [
      'generous asymmetrical negative space',
      'vermilion seal stamps',
      'razor-thin sumi borders',
      'galleria vertical alignment',
    ],
    toneLabel: 'quiet, striking, editorial',
    rationale: 'Minimalist warm washi paper contrast with sparse sumi black ink and deliberate vermilion seal accents.',
  },

  fintech_emerald: {
    id: 'fintech-emerald',
    name: 'Deep Spruce Fintech Ledger',
    domain: 'finance-analytics',
    baseThemeName: 'R1 Ink',
    variant: 'data',
    visualMotif: 'swiss-grid',
    tokens: {
      bg: '#071713',
      surface: '#0E241E',
      surfaceAlt: '#15342B',
      text: '#F0FDF9',
      muted: '#94B8AE',
      accent: '#34D399',
      accentSecondary: '#FBBF24',
      line: '#1E463A',
      positive: '#10B981',
      warning: '#F59E0B',
      gradientAngle: 145,
      gradientGlow: '#0F2E25',
    },
    chartPalette: ['#34D399', '#FBBF24', '#38BDF8', '#A78BFA', '#F472B6'],
    fontPair: {
      display: FONT_STACKS.swissDisplay,
      body: FONT_STACKS.swissBody,
      mono: FONT_STACKS.monoCode,
    },
    typeScale: {
      coverTitlePx: 60,
      slideTitlePx: 42,
      leadPx: 20,
      bodyPx: 16,
      captionPx: 12.5,
      measureCh: 58,
      titleTracking: '-0.025em',
    },
    shapeVocabulary: [
      'tabular numeric KPI ledgers',
      'precision spruce deckled cards',
      'high-contrast emerald sparklines',
      'baseline-aligned callout stripes',
    ],
    toneLabel: 'quantitative, executive, sharp',
    rationale: 'High-contrast deep spruce canvas showcasing emerald metrics and crisp financial ledger hierarchies.',
  },
};

const ROTATING_FALLBACK_ORDER = [
  'business_swiss',
  'ai_computational',
  'ancient_archival',
  'physics_cosmos',
  'env_biosphere',
  'architecture_tectonic',
  'medical_clinical',
  'editorial_oxblood',
  'obsidian_cinema',
  'nordic_paper',
  'terracotta_atelier',
  'midnight_aerospace',
  'botanical_conservatory',
  'cobalt_systems',
  'japanese_washi',
  'fintech_emerald',
] as const;

// ─── Color Math & Contrast Normalization ─────────────────────────────────────

function clampByte(n: number): number {
  return Math.max(0, Math.min(255, Math.round(n)));
}

function toHex(rgb: Pick<RgbColor, 'r' | 'g' | 'b'>): string {
  const h = (n: number) => clampByte(n).toString(16).padStart(2, '0').toUpperCase();
  return `#${h(rgb.r)}${h(rgb.g)}${h(rgb.b)}`;
}

function mixRgb(a: RgbColor, b: RgbColor, t: number): RgbColor {
  const u = Math.max(0, Math.min(1, t));
  return {
    r: clampByte(a.r * (1 - u) + b.r * u),
    g: clampByte(a.g * (1 - u) + b.g * u),
    b: clampByte(a.b * (1 - u) + b.b * u),
    a: 1,
  };
}

function ensureContrastColor(
  fgHex: string,
  bgHex: string,
  minRatio: number,
  preferLight: boolean,
): string {
  const fg = parseCssColorValue(fgHex);
  const bg = parseCssColorValue(bgHex);
  if (!fg || !bg) return fgHex;
  if (contrastRatio(fg, bg) >= minRatio) return toHex(fg);

  const target: RgbColor = preferLight
    ? { r: 248, g: 250, b: 252, a: 1 }
    : { r: 15, g: 23, b: 42, a: 1 };

  for (let step = 1; step <= 24; step += 1) {
    const candidate = mixRgb(fg, target, step / 24);
    if (contrastRatio(candidate, bg) >= minRatio) {
      return toHex(candidate);
    }
  }
  return toHex(target);
}

function normalizeColorTokens(raw: RawTokenSeed): DesignTokens {
  const bgRgb = parseCssColorValue(raw.bg) ?? { r: 15, g: 23, b: 42, a: 1 };
  const dark = !isLightRgb(bgRgb);
  const bg = toHex(bgRgb);

  const surfaceRgb = parseCssColorValue(raw.surface) ??
    mixRgb(bgRgb, dark ? { r: 255, g: 255, b: 255, a: 1 } : { r: 255, g: 255, b: 255, a: 1 }, dark ? 0.06 : 0.8);
  const surface = toHex(surfaceRgb);

  const surfaceAltRgb = parseCssColorValue(raw.surfaceAlt) ??
    mixRgb(surfaceRgb, dark ? { r: 255, g: 255, b: 255, a: 1 } : bgRgb, 0.08);
  const surfaceAlt = toHex(surfaceAltRgb);

  const textOverBg = ensureContrastColor(raw.text, bg, 7.0, dark);
  const textOverSurface = ensureContrastColor(textOverBg, surface, 6.2, dark);
  const text = ensureContrastColor(textOverSurface, surfaceAlt, 5.5, dark);
  const mutedOverBg = ensureContrastColor(raw.muted, bg, 4.6, dark);
  const mutedOverSurface = ensureContrastColor(mutedOverBg, surface, 4.5, dark);
  const muted = ensureContrastColor(mutedOverSurface, surfaceAlt, 4.5, dark);
  const accentOverBg = ensureContrastColor(raw.accent, bg, 4.7, dark);
  const accentOverSurface = ensureContrastColor(accentOverBg, surface, 4.65, dark);
  const accent = ensureContrastColor(accentOverSurface, surfaceAlt, 4.6, dark);
  const accentSecOverBg = ensureContrastColor(raw.accentSecondary, bg, 4.65, dark);
  const accentSecOverSurface = ensureContrastColor(accentSecOverBg, surface, 4.6, dark);
  const accentSecondary = ensureContrastColor(accentSecOverSurface, surfaceAlt, 4.55, dark);

  const glowRgb = parseCssColorValue(raw.gradientGlow ?? '') ??
    mixRgb(bgRgb, parseCssColorValue(accent) ?? bgRgb, dark ? 0.14 : 0.08);
  const angle = raw.gradientAngle ?? 142;
  const canvasGradient = `linear-gradient(${angle}deg, ${bg} 0%, ${toHex(glowRgb)} 58%, ${bg} 100%)`;

  const positiveOverBg = ensureContrastColor(raw.positive, bg, 4.55, dark);
  const warningOverBg = ensureContrastColor(raw.warning, bg, 4.55, dark);

  return {
    bg,
    surface,
    surfaceAlt,
    text,
    muted,
    accent,
    accentSecondary,
    line: raw.line,
    positive: ensureContrastColor(positiveOverBg, surface, 4.55, dark),
    warning: ensureContrastColor(warningOverBg, surface, 4.55, dark),
    canvasGradient,
  };
}

// ─── Domain Classification & Synthesis ───────────────────────────────────────

function stableHash(input: string): number {
  let h = 2166136261;
  for (let i = 0; i < input.length; i += 1) {
    h ^= input.charCodeAt(i);
    h = Math.imul(h, 16777619) >>> 0;
  }
  return h;
}

export function classifySubjectPreset(
  intent: string,
  tone?: string,
  variationSeed?: string,
): PresetArtDirection {
  const hay = `${intent} ${tone ?? ''}`.toLowerCase();
  const seedHash = variationSeed
    ? stableHash(`${hay || 'r1'}|${variationSeed}`)
    : stableHash(hay || 'r1');
  const pick = (pool: readonly (keyof typeof ART_DIRECTIONS)[]): PresetArtDirection =>
    variationSeed ? ART_DIRECTIONS[pool[seedHash % pool.length]] : ART_DIRECTIONS[pool[0]];

  if (/\b(ancient|civilization|bronze age|mesopotamia|egypt|rome|greek|greece|archaeolog|antiquity|medieval|renaissance|dynasty|empire|ottoman|history|historical|archive|artifact)\b|تاريخ|حضار|امبراطور|عثمان/i.test(hay)) {
    return pick(['ancient_archival', 'terracotta_atelier', 'japanese_washi']);
  }
  if (/\b(quantum|physics|relativity|electrodynamic|photonics|astrophys|thermodynamic|mechanics|optics|particle|wave|cosmos|gravity|fusion|laser|atom)\b|فيزياء|كم|فلك/i.test(hay)) {
    return pick(['physics_cosmos', 'midnight_aerospace']);
  }
  if (/\b(environment|climate|carbon|ocean|thermohaline|biome|boreal|ecolog|sustainability|biosphere|renewable|forest|watershed|biodiversity|emissions|earth science)\b|بيئة|مناخ|طاقة/i.test(hay)) {
    return pick(['env_biosphere', 'botanical_conservatory']);
  }
  if (/\b(ai\b|artificial intelligence|neural|transformer|llm|machine learning|deep learning|agentic|algorithm|compute|gpu|software|cloud|distributed system|cyber|robotics)\b|ذكاء|برمجة|خوارزم/i.test(hay)) {
    return pick(['ai_computational', 'obsidian_cinema']);
  }
  if (/\b(saas|strategy|strategic|revenue|nrr|cac|enterprise|market|gtm|finance|portfolio|pricing|growth|board|q[1-4]|business|monetization|moat)\b|استراتيج|اقتصاد|أعمال|تمويل/i.test(hay)) {
    return pick(['business_swiss', 'nordic_paper', 'fintech_emerald']);
  }
  if (/\b(architect|urban|building|spatial|civil engineering|structural|industrial design|manufacturing|material|blueprint|bridge|city)\b|هندس|عمار/i.test(hay)) {
    return pick(['architecture_tectonic', 'cobalt_systems']);
  }
  if (/\b(medic|clinical|hospital|patient|biotech|health|genomic|pharma|biology|cellular|diagnosis|immunology|cardio|neuro)\b|طب|صحة|أحياء/i.test(hay)) {
    return pick(['medical_clinical', 'cobalt_systems']);
  }
  if (/\b(philosophy|ethics|literature|art history|cinema|music|law|jurisprudence|policy|sociology|essay|manifesto|culture)\b|فلسف|أدب|فن|قانون/i.test(hay)) {
    return pick(['editorial_oxblood', 'japanese_washi', 'terracotta_atelier']);
  }

  const key = ROTATING_FALLBACK_ORDER[seedHash % ROTATING_FALLBACK_ORDER.length];
  return ART_DIRECTIONS[key];
}

function cleanColorFromHint(hint: string): string | null {
  const m = /#(?:[0-9a-f]{3,8})\b/i.exec(hint);
  return m ? m[0] : null;
}

export interface SynthesizeDesignSystemArgs {
  intent: string;
  audience?: string;
  tone?: string;
  deckSeed?: string;
  requestedThemeName?: string;
  presetTokens?: Record<string, string>;
  artDirectionName?: string;
  llmPalette?: string[];
  llmTypePairing?: { display?: string; body?: string };
  llmVisualMotif?: string;
}

function rgbChroma(hex: string): number {
  const rgb = parseCssColorValue(hex);
  if (!rgb) return 0;
  return Math.max(rgb.r, rgb.g, rgb.b) - Math.min(rgb.r, rgb.g, rgb.b);
}

/**
 * Synthesize a subject-authentic, WCAG-verified Design System.
 * Honors explicit R1 theme requests while empowering custom color palettes,
 * curated typography pairings, and visual motifs per topic.
 */
export function synthesizeDesignSystem(args: SynthesizeDesignSystemArgs): ArtDirectedDesignSystem {
  const preset = classifySubjectPreset(args.intent, args.tone, args.deckSeed);
  const explicitTheme = args.requestedThemeName ? findTheme(args.requestedThemeName) : null;

  // Light vs dark explicit user override inside prompt text
  const wantsLight = /\b(light theme|light background|white canvas|cream background|printable|ivory)\b/i.test(args.intent);
  const wantsDark = /\b(dark theme|dark mode|obsidian|midnight|black canvas|neon)\b/i.test(args.intent);

  let base = preset;
  if (wantsLight && relativeLuminance(parseCssColorValue(preset.tokens.bg)!) < 0.35) {
    base = preset.domain === 'environmental-science' ? ART_DIRECTIONS.medical_clinical : ART_DIRECTIONS.nordic_paper;
  } else if (wantsDark && relativeLuminance(parseCssColorValue(preset.tokens.bg)!) > 0.45) {
    base = preset.domain === 'business-strategy' ? ART_DIRECTIONS.fintech_emerald : ART_DIRECTIONS.obsidian_cinema;
  }

  let rawTokens: RawTokenSeed = {
    ...base.tokens,
  };
  let fontPair: FontPairSpec = { ...base.fontPair };
  let baseThemeName = base.baseThemeName;
  let variant = base.variant;
  let artDirectionName = base.name;

  if (explicitTheme) {
    const t = explicitTheme.tokens;
    const isExpDark = !isLightRgb(parseCssColorValue(t.bg ?? '#FFFFFF') ?? { r: 255, g: 255, b: 255 });
    baseThemeName = explicitTheme.name;
    variant = explicitTheme.variant;
    artDirectionName = explicitTheme.name;
    rawTokens = {
      ...rawTokens,
      bg: t.bg ?? rawTokens.bg,
      surface: t.surface ?? rawTokens.surface,
      surfaceAlt: isExpDark ? rawTokens.surfaceAlt : (t.line ?? rawTokens.surfaceAlt),
      text: t.text ?? rawTokens.text,
      muted: t.muted ?? rawTokens.muted,
      accent: t.accent ?? rawTokens.accent,
      line: t.line ?? rawTokens.line,
      gradientGlow: undefined,
    };
    if (explicitTheme.fontPair) {
      fontPair = {
        display: explicitTheme.fontPair.display || fontPair.display,
        body: explicitTheme.fontPair.body || fontPair.body,
        mono: fontPair.mono,
      };
    }
  } else if (args.presetTokens && Object.keys(args.presetTokens).length >= 4) {
    const pt = args.presetTokens;
    const pickHex = (key: keyof RawTokenSeed): string | undefined => {
      const val = pt[key];
      return typeof val === 'string' && parseCssColorValue(val) ? val : undefined;
    };
    rawTokens = {
      ...rawTokens,
      bg: pickHex('bg') ?? rawTokens.bg,
      surface: pickHex('surface') ?? rawTokens.surface,
      surfaceAlt: pickHex('surfaceAlt') ?? rawTokens.surfaceAlt,
      text: pickHex('text') ?? rawTokens.text,
      muted: pickHex('muted') ?? rawTokens.muted,
      accent: pickHex('accent') ?? rawTokens.accent,
      accentSecondary: pickHex('accentSecondary') ?? rawTokens.accentSecondary,
      line: pickHex('line') ?? rawTokens.line,
      positive: pickHex('positive') ?? rawTokens.positive,
      warning: pickHex('warning') ?? rawTokens.warning,
      gradientGlow: undefined,
    };
    if (args.artDirectionName && args.artDirectionName.trim().length > 0) {
      artDirectionName = args.artDirectionName.trim().slice(0, 100);
    }
  } else if (Array.isArray(args.llmPalette) && args.llmPalette.length >= 2) {
    // Adopt valid hex colors supplied by the Creative Director LLM (bg/surface/text/accent)
    const hexes = args.llmPalette
      .map(cleanColorFromHint)
      .filter((c): c is string => Boolean(c && parseCssColorValue(c)));
    if (hexes.length >= 2) {
      const parsed = hexes.map((h) => ({ hex: h, lum: relativeLuminance(parseCssColorValue(h)!), chroma: rgbChroma(h) }));
      // Identify chromatic accent vs extreme background/foreground anchors
      const sortedByLum = [...parsed].sort((a, b) => a.lum - b.lum);
      // Respect explicit polarity or the LLM's own leading canvas hex luminance instead of locking to base preset.
      const llmBgLum = parsed[0]?.lum;
      const darkPref = wantsDark
        ? true
        : wantsLight
          ? false
          : typeof llmBgLum === 'number' && (llmBgLum < 0.32 || llmBgLum > 0.62)
            ? llmBgLum < 0.32
            : base.baseThemeName.includes('Midnight') ||
              base.baseThemeName.includes('Ink') ||
              base.baseThemeName.includes('Obsidian') ||
              base.baseThemeName.includes('Swiss Neon');
      if (parsed.length >= 3) {
        const bgCand = darkPref ? sortedByLum[0] : sortedByLum[sortedByLum.length - 1];
        const fgCand = darkPref ? sortedByLum[sortedByLum.length - 1] : sortedByLum[0];
        const midCands = [...sortedByLum.slice(1, -1)].sort((a, b) => b.chroma - a.chroma);
        const accentCand = midCands[0] ?? sortedByLum[1];
        if (Math.abs(fgCand.lum - bgCand.lum) >= 0.35) {
          rawTokens.bg = bgCand.hex;
          rawTokens.text = fgCand.hex;
          rawTokens.accent = accentCand.hex;
          if (midCands[1] && midCands[1].hex !== accentCand.hex) {
            rawTokens.accentSecondary = midCands[1].hex;
          }
          const bgRgb = parseCssColorValue(bgCand.hex)!;
          const surfRgb = mixRgb(bgRgb, parseCssColorValue(fgCand.hex)!, 0.08);
          rawTokens.surface = isLightRgb(bgRgb) ? '#FFFFFF' : toHex(surfRgb);
          rawTokens.gradientGlow = undefined;
        }
      }
    }
  }

  if (!explicitTheme && /[\u0600-\u06FF]/.test(args.intent)) {
    fontPair = {
      display: FONT_STACKS.arabicDisplay,
      body: FONT_STACKS.arabicBody,
      mono: fontPair.mono,
    };
  }

  if (!explicitTheme && args.llmTypePairing) {
    const cleanFont = (s?: string) =>
      typeof s === 'string' && s.trim().length > 2 && !/[;{}$]|url\(/i.test(s) ? s.trim().slice(0, 100) : '';
    const d = cleanFont(args.llmTypePairing.display);
    const b = cleanFont(args.llmTypePairing.body);
    if (d) fontPair.display = d;
    if (b) fontPair.body = b;
  }

  const tokens = normalizeColorTokens(rawTokens);
  const bgRgb = parseCssColorValue(tokens.bg) ?? { r: 255, g: 255, b: 255, a: 1 };
  const isDark = !isLightRgb(bgRgb);

  const chartPalette: [string, string, string, string, string] = [
    tokens.accent,
    tokens.accentSecondary,
    tokens.positive,
    tokens.warning,
    base.chartPalette[4],
  ];

  return {
    artDirectionId: base.id,
    artDirectionName,
    domain: base.domain,
    baseThemeName,
    variant,
    isDark,
    visualMotif: base.visualMotif,
    tokens,
    chartPalette,
    fontPair,
    typeScale: { ...base.typeScale },
    shapeVocabulary: [...base.shapeVocabulary],
    tone: base.toneLabel,
    rationale: base.rationale,
  };
}

/**
 * Resolve a custom Art Direction display name or id back to its R1 base theme
 * so `apply_theme` works gracefully even when an LLM passes the art direction name.
 */
export function findArtDirectionByName(
  name?: string | null,
): { artDirectionName: string; baseThemeName: ThemeDef['name'] } | null {
  if (!name) return null;
  const key = name.trim().toLowerCase();
  if (!key) return null;
  for (const preset of Object.values(ART_DIRECTIONS)) {
    if (
      preset.name.toLowerCase() === key ||
      preset.id.toLowerCase() === key ||
      key.includes(preset.name.toLowerCase())
    ) {
      return {
        artDirectionName: preset.name,
        baseThemeName: preset.baseThemeName,
      };
    }
  }
  return null;
}

/**
 * Emit CSS custom properties scoped onto a scene root so both standard `.r1-*`
 * UI kit classes and custom composition classes inherit the bespoke design system.
 */
export function designSystemCssVars(ds: ArtDirectedDesignSystem): string {
  const t = ds.tokens;
  return [
    `--r1-bg: ${t.bg};`,
    `--r1-surface: ${t.surface};`,
    `--r1-surface-alt: ${t.surfaceAlt};`,
    `--r1-text: ${t.text};`,
    `--r1-stage-ink: ${t.text};`,
    `--r1-muted: ${t.muted};`,
    `--r1-accent: ${t.accent};`,
    `--r1-accent-2: ${t.accentSecondary};`,
    `--r1-line: ${t.line};`,
    `--r1-color-bg: ${t.bg};`,
    `--r1-color-surface: ${t.surface};`,
    `--r1-color-surface-alt: ${t.surfaceAlt};`,
    `--r1-color-text: ${t.text};`,
    `--r1-color-muted: ${t.muted};`,
    `--r1-color-accent: ${t.accent};`,
    `--r1-color-accent-2: ${t.accentSecondary};`,
    `--r1-color-line: ${t.line};`,
    `--r1-font-display: ${ds.fontPair.display};`,
    `--r1-font-body: ${ds.fontPair.body};`,
    `--r1-font-mono: ${ds.fontPair.mono};`,
    `--slide-bg: ${t.bg};`,
    `--slide-surface: ${t.surface};`,
    `--slide-surface-alt: ${t.surfaceAlt};`,
    `--slide-text: ${t.text};`,
    `--slide-muted: ${t.muted};`,
    `--slide-accent: ${t.accent};`,
    `--slide-accent-2: ${t.accentSecondary};`,
    `--slide-line: ${t.line};`,
    `--slide-gradient: ${t.canvasGradient};`,
  ].join(' ');
}
