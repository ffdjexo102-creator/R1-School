import type { R1AssessmentCoverage } from '../types';
import { SEED_PREREQUISITES } from '../seed/index.ts';

/**
 * R1 canonical domain registry — the 40 first-class R1 domains.
 *
 * This is the data-driven source of truth for which domains exist, how they
 * are categorised, and how much assessment infrastructure each one has. The
 * registry is domain-agnostic: the core engine never hardcodes mathematics,
 * physics or any other domain — it consumes `R1DomainSpec` entries.
 *
 * `assessment_coverage` is the spec-declared intent (informational only). The
 * OPERATIONAL coverage — whether a diagnostic can actually run — is always
 * computed from real question/skill records at request time
 * (see `domains/coverage.ts`), never read from this flag:
 *   - 'complete'   → real question bank + skill graph exist (seeded in the DB).
 *   - 'partial'    → some skills exist, assessment coverage incomplete.
 *   - 'incomplete' → the domain is registered but has NO curriculum data yet.
 *   - 'none'       → registered only.
 *
 * A domain whose computed coverage is not available must NOT run a diagnostic:
 * the assessment routes refuse it instead of pretending the domain is
 * implemented.
 */

export interface R1DomainSpec {
  slug: string;
  name: string;
  category: string;
  description: string;
  icon: string;
  color: string;
  assessment_coverage: R1AssessmentCoverage;
  /**
   * Knowledge-graph topics for the domain (informational; the authoritative
   * skill graph for covered domains lives in r1_domain_* tables).
   */
  topics: string[];
  /**
   * Explicit prerequisite map (skill_code → prerequisite skill codes) where a
   * domain has curated data. Optional — the engine falls back to the
   * stage/level graph ordering when a domain provides no map.
   */
  prerequisites?: Record<string, string[]>;
}

export const R1_DOMAIN_REGISTRY: readonly R1DomainSpec[] = [
  {
    slug: 'mathematics',
    name: 'Mathematics',
    category: 'quantitative',
    description: 'Numbers, algebra, geometry and data — the language of exact reasoning.',
    icon: 'Σ',
    color: '#3b82f6',
    assessment_coverage: 'complete',
    topics: ['Arithmetic', 'Algebra', 'Geometry', 'Functions', 'Probability', 'Statistics', 'Calculus', 'Discrete Mathematics'],
    prerequisites: {
      'math-solving-equations': ['math-linear-expressions'],
      'math-inequalities': ['math-solving-equations'],
      'math-functions-basics': ['math-linear-expressions'],
    },
  },
  {
    slug: 'physics',
    name: 'Physics',
    category: 'quantitative',
    description: 'Motion, energy, waves and electricity — how the physical world works.',
    icon: '⚛',
    color: '#8b5cf6',
    assessment_coverage: 'complete',
    topics: ['Mechanics', 'Thermodynamics', 'Waves', 'Optics', 'Electricity', 'Magnetism', 'Modern Physics'],
    prerequisites: {
      'phy-ohm-law': ['phy-circuits-basics'],
      'phy-conservation-energy': ['phy-work-energy', 'phy-kinetic-potential'],
    },
  },
  {
    slug: 'chemistry',
    name: 'Chemistry',
    category: 'quantitative',
    description: 'Matter, atoms and reactions — the science of substances and change.',
    icon: '⚗',
    color: '#10b981',
    assessment_coverage: 'complete',
    topics: ['States of Matter', 'Atomic Structure', 'Bonding', 'Reactions', 'Stoichiometry', 'Periodic Table'],
    prerequisites: {
      'che-balancing-equations': ['che-chemical-formulas'],
      'che-stoichiometry': ['che-balancing-equations', 'che-mole-concepts'],
    },
  },
  {
    slug: 'biology',
    name: 'Biology',
    category: 'sciences',
    description: 'Life, cells, genetics and ecosystems — the science of living systems.',
    icon: '🧬',
    color: '#22c55e',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['biology'],
    topics: ['Cell Biology', 'Genetics', 'Evolution', 'Ecology', 'Anatomy', 'Physiology'],
  },
  {
    slug: 'medicine-and-health-sciences',
    name: 'Medicine & Health Sciences',
    category: 'sciences',
    description: 'Human health, disease and clinical reasoning.',
    icon: '🩺',
    color: '#ef4444',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['medicine-and-health-sciences'],
    topics: ['Anatomy', 'Physiology', 'Pathology', 'Pharmacology', 'Public Health'],
  },
  {
    slug: 'computer-science',
    name: 'Computer Science',
    category: 'quantitative',
    description: 'Computation, algorithms and the theory behind software.',
    icon: '💻',
    color: '#0ea5e9',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['computer-science'],
    topics: ['Algorithms', 'Data Structures', 'Operating Systems', 'Networks', 'Programming Languages'],
  },
  {
    slug: 'software-engineering',
    name: 'Software Engineering',
    category: 'quantitative',
    description: 'Designing, building and maintaining software systems.',
    icon: '⚙',
    color: '#64748b',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['software-engineering'],
    topics: ['Architecture', 'Testing', 'Version Control', 'Deployment', 'Requirements'],
  },
  {
    slug: 'artificial-intelligence-and-machine-learning',
    name: 'Artificial Intelligence & Machine Learning',
    category: 'quantitative',
    description: 'Intelligent systems, learning algorithms and data-driven models.',
    icon: '🤖',
    color: '#a855f7',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['artificial-intelligence-and-machine-learning'],
    topics: ['Supervised Learning', 'Neural Networks', 'NLP', 'Reinforcement Learning', 'Ethics'],
  },
  {
    slug: 'data-science-and-statistics',
    name: 'Data Science & Statistics',
    category: 'quantitative',
    description: 'Extracting knowledge from data through statistics and computation.',
    icon: '📊',
    color: '#06b6d4',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['data-science-and-statistics'],
    topics: ['Probability', 'Inference', 'Regression', 'Visualisation', 'Experimentation'],
  },
  {
    slug: 'cybersecurity',
    name: 'Cybersecurity',
    category: 'quantitative',
    description: 'Protecting systems, networks and data from attack.',
    icon: '🛡',
    color: '#3f6212',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['cybersecurity'],
    topics: ['Cryptography', 'Network Security', 'Threat Modeling', 'Security Operations'],
  },
  {
    slug: 'electronics-and-electrical-engineering',
    name: 'Electronics & Electrical Engineering',
    category: 'quantitative',
    description: 'Circuits, signals and power — the engineering of electricity.',
    icon: '🔌',
    color: '#f59e0b',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['electronics-and-electrical-engineering'],
    topics: ['Circuit Analysis', 'Semiconductors', 'Signals', 'Power Systems'],
  },
  {
    slug: 'mechanical-engineering',
    name: 'Mechanical Engineering',
    category: 'quantitative',
    description: 'Forces, motion, materials and machines.',
    icon: '⚙',
    color: '#78716c',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['mechanical-engineering'],
    topics: ['Statics', 'Dynamics', 'Thermodynamics', 'Materials', 'Machine Design'],
  },
  {
    slug: 'civil-engineering',
    name: 'Civil Engineering',
    category: 'quantitative',
    description: 'Infrastructure, structures and the built environment.',
    icon: '🏗',
    color: '#d97706',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['civil-engineering'],
    topics: ['Structures', 'Geotechnics', 'Hydraulics', 'Construction', 'Transportation'],
  },
  {
    slug: 'architecture',
    name: 'Architecture',
    category: 'creative',
    description: 'Designing spaces that are functional, safe and beautiful.',
    icon: '🏛',
    color: '#b45309',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['architecture'],
    topics: ['Design', 'Structures', 'History', 'Urbanism', 'Sustainable Design'],
  },
  {
    slug: 'astronomy-and-space-science',
    name: 'Astronomy & Space Science',
    category: 'sciences',
    description: 'Stars, planets and the universe beyond Earth.',
    icon: '🪐',
    color: '#4f46e5',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['astronomy-and-space-science'],
    topics: ['Solar System', 'Stellar Evolution', 'Cosmology', 'Space Exploration'],
  },
  {
    slug: 'environmental-science',
    name: 'Environmental Science',
    category: 'sciences',
    description: 'How natural systems work and how humans affect them.',
    icon: '🌍',
    color: '#16a34a',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['environmental-science'],
    topics: ['Ecology', 'Climate', 'Resources', 'Pollution', 'Conservation'],
  },
  {
    slug: 'geography',
    name: 'Geography',
    category: 'sciences',
    description: 'The physical and human geography of Earth.',
    icon: '🗺',
    color: '#65a30d',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['geography'],
    topics: ['Physical Geography', 'Human Geography', 'Cartography', 'Geopolitics'],
  },
  {
    slug: 'history',
    name: 'History',
    category: 'humanities',
    description: 'Understanding the past through evidence and interpretation.',
    icon: '📜',
    color: '#92400e',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['history'],
    topics: ['Ancient History', 'Medieval', 'Modern History', 'Historiography'],
  },
  {
    slug: 'political-science-and-civics',
    name: 'Political Science & Civics',
    category: 'humanities',
    description: 'Power, governance, citizenship and political systems.',
    icon: '🏛',
    color: '#1d4ed8',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['political-science-and-civics'],
    topics: ['Government', 'Political Theory', 'Comparative Politics', 'International Relations'],
  },
  {
    slug: 'economics',
    name: 'Economics',
    category: 'quantitative',
    description: 'How individuals and societies allocate scarce resources.',
    icon: '📈',
    color: '#059669',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['economics'],
    topics: ['Microeconomics', 'Macroeconomics', 'Game Theory', 'Public Policy'],
  },
  {
    slug: 'finance-and-accounting',
    name: 'Finance & Accounting',
    category: 'quantitative',
    description: 'Money, markets, financial statements and valuation.',
    icon: '💰',
    color: '#ca8a04',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['finance-and-accounting'],
    topics: ['Financial Statements', 'Valuation', 'Markets', 'Risk', 'Corporate Finance'],
  },
  {
    slug: 'business-and-entrepreneurship',
    name: 'Business & Entrepreneurship',
    category: 'practical',
    description: 'Building and running organisations that create value.',
    icon: '🚀',
    color: '#7c3aed',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['business-and-entrepreneurship'],
    topics: ['Strategy', 'Marketing', 'Operations', 'Leadership', 'Venture'],
  },
  {
    slug: 'law',
    name: 'Law',
    category: 'humanities',
    description: 'Rules, rights and the institutions that enforce them.',
    icon: '⚖',
    color: '#475569',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['law'],
    topics: ['Contract Law', 'Criminal Law', 'Constitutional Law', 'Legal Reasoning'],
  },
  {
    slug: 'psychology',
    name: 'Psychology',
    category: 'sciences',
    description: 'The science of mind, behaviour and experience.',
    icon: '🧠',
    color: '#db2777',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['psychology'],
    topics: ['Cognition', 'Development', 'Social Psychology', 'Abnormal', 'Neuroscience'],
  },
  {
    slug: 'philosophy',
    name: 'Philosophy',
    category: 'humanities',
    description: 'Reasoning about knowledge, ethics, reality and meaning.',
    icon: '💭',
    color: '#9333ea',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['philosophy'],
    topics: ['Logic', 'Ethics', 'Metaphysics', 'Epistemology', 'History of Philosophy'],
  },
  {
    slug: 'sociology',
    name: 'Sociology',
    category: 'humanities',
    description: 'The systematic study of human society and interaction.',
    icon: '👥',
    color: '#e11d48',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['sociology'],
    topics: ['Social Theory', 'Inequality', 'Institutions', 'Culture', 'Methods'],
  },
  {
    slug: 'languages-and-linguistics',
    name: 'Languages & Linguistics',
    category: 'languages',
    description: 'Structure, meaning and use of human language.',
    icon: '🗣',
    color: '#0284c7',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['languages-and-linguistics'],
    topics: ['Phonetics', 'Syntax', 'Semantics', 'Language Acquisition', 'Sociolinguistics'],
  },
  {
    slug: 'literature-and-writing',
    name: 'Literature & Writing',
    category: 'languages',
    description: 'Reading deeply and writing clearly and persuasively.',
    icon: '✍',
    color: '#be185d',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['literature-and-writing'],
    topics: ['Poetry', 'Prose', 'Drama', 'Composition', 'Rhetoric'],
  },
  {
    slug: 'visual-arts-and-design',
    name: 'Visual Arts & Design',
    category: 'creative',
    description: 'Seeing, composing and creating visual works.',
    icon: '🎨',
    color: '#ea580c',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['visual-arts-and-design'],
    topics: ['Drawing', 'Painting', 'Sculpture', 'Graphic Design', 'Art History'],
  },
  {
    slug: 'music',
    name: 'Music',
    category: 'creative',
    description: 'Theory, history and practice of organised sound.',
    icon: '🎵',
    color: '#7e22ce',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['music'],
    topics: ['Theory', 'Harmony', 'Rhythm', 'History', 'Performance'],
  },
  {
    slug: 'media-and-communication',
    name: 'Media & Communication',
    category: 'creative',
    description: 'Producing and analysing media in a connected world.',
    icon: '📡',
    color: '#0f766e',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['media-and-communication'],
    topics: ['Journalism', 'Media Theory', 'Public Relations', 'Digital Media'],
  },
  {
    slug: 'marketing',
    name: 'Marketing',
    category: 'creative',
    description: 'Understanding audiences and creating demand.',
    icon: '📣',
    color: '#c026d3',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['marketing'],
    topics: ['Strategy', 'Branding', 'Research', 'Digital Marketing', 'Analytics'],
  },
  {
    slug: 'education-and-teaching',
    name: 'Education & Teaching',
    category: 'practical',
    description: 'How people learn and how to teach them well.',
    icon: '🎓',
    color: '#2563eb',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['education-and-teaching'],
    topics: ['Learning Theory', 'Instructional Design', 'Assessment', 'Classroom Practice'],
  },
  {
    slug: 'agriculture',
    name: 'Agriculture',
    category: 'practical',
    description: 'Growing food, raising livestock and managing land.',
    icon: '🌾',
    color: '#4d7c0f',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['agriculture'],
    topics: ['Crop Science', 'Soil Science', 'Animal Science', 'Agri-Economics'],
  },
  {
    slug: 'skilled-trades-and-craftsmanship',
    name: 'Skilled Trades & Craftsmanship',
    category: 'practical',
    description: 'Hands-on mastery of practical crafts and trades.',
    icon: '🔨',
    color: '#a16207',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['skilled-trades-and-craftsmanship'],
    topics: ['Carpentry', 'Electrical Work', 'Plumbing', 'Welding', 'Masonry'],
  },
  {
    slug: 'manufacturing-and-industrial-technology',
    name: 'Manufacturing & Industrial Technology',
    category: 'practical',
    description: 'Turning materials into products at scale.',
    icon: '🏭',
    color: '#57534e',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['manufacturing-and-industrial-technology'],
    topics: ['Processes', 'Quality Control', 'Supply Chain', 'Industrial Systems'],
  },
  {
    slug: 'robotics-and-automation',
    name: 'Robotics & Automation',
    category: 'quantitative',
    description: 'Machines that sense, decide and act.',
    icon: '🦾',
    color: '#0891b2',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['robotics-and-automation'],
    topics: ['Kinematics', 'Control', 'Sensing', 'Programming', 'Automation'],
  },
  {
    slug: 'culinary-arts-and-food-science',
    name: 'Culinary Arts & Food Science',
    category: 'practical',
    description: 'Cooking, flavour and the science of food.',
    icon: '🍳',
    color: '#f97316',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['culinary-arts-and-food-science'],
    topics: ['Techniques', 'Baking', 'Food Science', 'Nutrition', 'Menu Design'],
  },
  {
    slug: 'sports-science-and-physical-performance',
    name: 'Sports Science & Physical Performance',
    category: 'practical',
    description: 'How the body trains, performs and recovers.',
    icon: '🏃',
    color: '#dc2626',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['sports-science-and-physical-performance'],
    topics: ['Exercise Physiology', 'Biomechanics', 'Training Theory', 'Sports Psychology'],
  },
  {
    slug: 'general-knowledge-and-interdisciplinary-studies',
    name: 'General Knowledge & Interdisciplinary Studies',
    category: 'humanities',
    description: 'Connecting ideas across many fields of knowledge.',
    icon: '🌟',
    color: '#6366f1',
    assessment_coverage: 'incomplete',
    prerequisites: SEED_PREREQUISITES['general-knowledge-and-interdisciplinary-studies'],
    topics: ['Current Affairs', 'Culture', 'Interdisciplinary Thinking', 'Critical Thinking'],
  },
] as const;

export const R1_DOMAIN_REGISTRY_COUNT = R1_DOMAIN_REGISTRY.length;

const bySlug = new Map(R1_DOMAIN_REGISTRY.map((d) => [d.slug, d]));

export function getDomainSpec(slug: string): R1DomainSpec | null {
  return bySlug.get(slug) ?? null;
}

export function getDomainPrerequisites(slug: string): Record<string, string[]> {
  return getDomainSpec(slug)?.prerequisites ?? {};
}

export function domainCoverageIsAvailable(coverage: R1AssessmentCoverage | undefined): boolean {
  return coverage === 'complete' || coverage === 'partial';
}