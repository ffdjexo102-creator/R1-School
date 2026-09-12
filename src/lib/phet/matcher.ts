import { SIMULATIONS } from '@/lib/phet/registry';
import type { SimulationDefinition } from '@/lib/phet/types';

function norm(s: string): string {
  return s.toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();
}

// Map R1 subject strings and domain slugs to simulation discipline filter.
const DOMAIN_TO_DISCIPLINE: Record<string, string> = {
  physics: 'physics',
  chemistry: 'chemistry',
  biology: 'biology',
  'astronomy-and-space-science': 'earth-space',
  'environmental-science': 'earth-space',
  geography: 'earth-space',
  'earth-space': 'earth-space',
  mathematics: 'mathematics',
  'data-science-and-statistics': 'mathematics',
  'general-knowledge-and-interdisciplinary-studies': 'interdisciplinary',
};

const SUBJECT_DISCIPLINE_HINTS: Array<{ test: RegExp; discipline: string }> = [
  { test: /physics|mechanics|energy|force|motion|circuit|ohm|newton|pendulum|gravity|wave|optics|collision/i, discipline: 'physics' },
  { test: /chemistry|molecule|reaction|stoichiometry|bond|balancing|acid|titrat/i, discipline: 'chemistry' },
  { test: /biology|cell|genetics|evolution|neuron|dna|natural selection/i, discipline: 'biology' },
  { test: /earth|climate|glacier|greenhouse|astronomy|solar|geography/i, discipline: 'earth-space' },
  { test: /math|algebra|geometry|calculus|probability|statistics|function|vector/i, discipline: 'mathematics' },
];

const SKILL_SIM_MAP: Record<string, string[]> = {
  'phy-ohm-law': ['ohms-law', 'circuit-construction-kit-dc', 'resistance-in-a-wire'],
  'phy-conservation-energy': ['energy-skate-park', 'energy-skate-park-basics'],
  'phy-wave-properties': ['waves-intro', 'wave-interference', 'wave-on-a-string'],
  'phy-forces-basics': ['forces-and-motion-basics', 'forces-1d'],
  'phy-newton-laws': ['forces-and-motion-basics', 'forces-1d'],
  'phy-speed-velocity': ['projectile-motion', 'moving-man'],
  'phy-circuits-basics': ['circuit-construction-kit-dc', 'circuit-construction-kit-dc-virtual-lab'],
  'phy-kinetic-potential': ['energy-skate-park-basics'],
  'phy-sound-light': ['sound', 'bending-light'],
  'che-balancing-equations': ['balancing-chemical-equations'],
  'che-states-matter': ['states-of-matter', 'states-of-matter-basics'],
  'che-mixtures-solutions': ['molarity', 'concentration', 'beers-law-lab'],
  'che-atomic-structure': ['build-an-atom', 'build-a-nucleus'],
  'math-ratios-proportions': ['proportion-playground', 'unit-rates', 'ratio-and-proportion'],
  'math-arithmetic-basics': ['arithmetic', 'build-a-fraction'],
  'math-fractions-decimals': ['build-a-fraction', 'fractions-intro'],
};

function haystack(sim: SimulationDefinition): string {
  return [
    sim.id,
    sim.title,
    sim.category,
    sim.discipline,
    sim.physicsDomain ?? '',
    ...(sim.subjects || []),
    ...(sim.keywords || []),
    sim.description ?? '',
    ...(sim.objectives || []),
    ...(sim.equations?.map((e) => e.description) || []),
  ].join(' ').toLowerCase();
}

export interface MatchOptions {
  r1DomainSlug?: string;
  r1SkillCode?: string;
  topic?: string;
  subject?: string;
  gradeLevel?: string;
  limit?: number;
}

/**
 * Deterministic Quick Lab matcher — no network, no AI.
 * Returns up to `limit` simulations sorted by relevance.
 */
export function matchSimsForTopic(opts: MatchOptions, limit = 3): SimulationDefinition[] {
  // 1) Skill-code explicit map (most reliable)
  if (opts.r1SkillCode && SKILL_SIM_MAP[opts.r1SkillCode]) {
    const ids = SKILL_SIM_MAP[opts.r1SkillCode];
    const mapped = ids.map((id) => SIMULATIONS.find((s) => s.id === id)).filter(Boolean) as SimulationDefinition[];
    if (mapped.length > 0) return mapped.slice(0, limit);
  }

  let candidates = [...SIMULATIONS];

  // 2) Discipline filter via domain slug or subject hint
  let discipline: string | null = null;
  if (opts.r1DomainSlug && DOMAIN_TO_DISCIPLINE[opts.r1DomainSlug]) {
    discipline = DOMAIN_TO_DISCIPLINE[opts.r1DomainSlug];
  } else if (opts.subject) {
    for (const h of SUBJECT_DISCIPLINE_HINTS) {
      if (h.test.test(opts.subject)) { discipline = h.discipline; break; }
    }
  } else if (opts.topic) {
    for (const h of SUBJECT_DISCIPLINE_HINTS) {
      if (h.test.test(opts.topic)) { discipline = h.discipline; break; }
    }
  }
  if (discipline) {
    const filtered = candidates.filter((s) => s.discipline === discipline);
    if (filtered.length > 0) candidates = filtered;
  }

  // 3) Keyword scoring — deterministic fuzzy
  const qRaw = [opts.topic || '', opts.subject || '', opts.r1SkillCode || ''].join(' ');
  const q = norm(qRaw);
  if (q) {
    const terms = q.split(' ').filter((t) => t.length >= 3);
    if (terms.length > 0) {
      const scored = candidates
        .map((s) => {
          const h = haystack(s);
          let score = 0;
          for (const t of terms) {
            if (h.includes(t)) score += 1;
            if (s.id.includes(t.replace(/\s+/g, '-')) || s.title.toLowerCase().includes(t)) score += 2;
            if ((s.subjects || []).some((subj) => subj.toLowerCase().includes(t))) score += 2;
          }
          return { s, score };
        })
        .filter((x) => x.score > 0)
        .sort((a, b) => b.score - a.score || a.s.title.localeCompare(b.s.title));

      if (scored.length > 0) {
        candidates = scored.map((x) => x.s);
      } else {
        return [];
      }
    }
  }

  // 4) Difficulty preference (middle →1, high→2)
  const prefer = opts.gradeLevel?.toLowerCase().includes('middle') ? 1 : 2;
  candidates.sort((a, b) => {
    const da = Math.abs(a.difficulty - prefer);
    const db = Math.abs(b.difficulty - prefer);
    if (da !== db) return da - db;
    return a.title.localeCompare(b.title);
  });

  return candidates.slice(0, limit);
}

export function getQuickLabForLesson(lesson: { title?: string; subject?: string; blueprint?: unknown }, limit = 1): SimulationDefinition[] {
  const topic = (lesson.title || '') as string;
  const subject = (lesson.subject || '') as string;
  return matchSimsForTopic({ topic, subject, limit });
}
