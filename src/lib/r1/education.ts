// ─── R1 Welcome Education Taxonomy ───────────────────────────────────────
// Reuses the existing R1 curriculum/domain model where possible.
// Education levels map to the conceptual progression:
// Primary → Middle/Lower Secondary → Upper Secondary/Baccalaureate → University → Other
// They align with profiles.declared_stage (1..6) and domain stages (1..4) but are
// stored as explicit strings for clarity and forward-compatibility.

import { R1_DOMAIN_REGISTRY } from '@/lib/r1/domains/registry';

export type EducationLevelId =
  | 'primary'
  | 'middle'
  | 'secondary'
  | 'baccalaureate'
  | 'university'
  | 'other';

export interface EducationLevel {
  id: EducationLevelId;
  label: string;
  shortLabel: string;
  description: string;
  // Maps to legacy declared_stage for backwards compatibility
  declaredStageHint: number | null;
  // Whether university/specialization details should be collected
  isHigherEducation: boolean;
}

export const EDUCATION_LEVELS: readonly EducationLevel[] = [
  {
    id: 'primary',
    label: 'Primary School',
    shortLabel: 'Primary',
    description: 'Elementary / Primary education',
    declaredStageHint: 1,
    isHigherEducation: false,
  },
  {
    id: 'middle',
    label: 'Middle School',
    shortLabel: 'Middle',
    description: 'Middle / Lower Secondary',
    declaredStageHint: 1,
    isHigherEducation: false,
  },
  {
    id: 'secondary',
    label: 'Secondary School',
    shortLabel: 'Secondary',
    description: 'Upper Secondary',
    declaredStageHint: 2,
    isHigherEducation: false,
  },
  {
    id: 'baccalaureate',
    label: 'Baccalaureate',
    shortLabel: 'Baccalaureate',
    description: 'Baccalaureate / Senior Secondary / High School final year',
    declaredStageHint: 2,
    isHigherEducation: false,
  },
  {
    id: 'university',
    label: 'University',
    shortLabel: 'University',
    description: 'University / Higher Education',
    declaredStageHint: 3,
    isHigherEducation: true,
  },
  {
    id: 'other',
    label: 'Other / Post-secondary',
    shortLabel: 'Other',
    description: 'Other post-secondary or professional education',
    declaredStageHint: null,
    isHigherEducation: true,
  },
] as const;

export function getEducationLevel(id: string): EducationLevel | null {
  return EDUCATION_LEVELS.find((l) => l.id === id) ?? null;
}

export function requiresUniversityDetails(level: EducationLevelId): boolean {
  const found = getEducationLevel(level);
  return found?.isHigherEducation ?? false;
}

// ─── Specialization / Branch ───────────────────────────────────────────
// Reuses the canonical R1 domain registry as the specialization taxonomy.
// Do NOT invent a random list — every specialization maps to a real R1 domain.
export interface Specialization {
  slug: string;
  name: string;
  icon: string;
  color: string;
  category: string;
  description: string;
}

export const SPECIALIZATIONS: readonly Specialization[] = R1_DOMAIN_REGISTRY.map((d) => ({
  slug: d.slug,
  name: d.name,
  icon: d.icon,
  color: d.color,
  category: d.category,
  description: d.description,
}));

// Curated shortlist for the welcome selector (most common choices first),
// but the full list is available via search. Keeps the UI focused, not overwhelming.
export const FEATURED_SPECIALIZATIONS: readonly string[] = [
  'computer-science',
  'software-engineering',
  'artificial-intelligence-and-machine-learning',
  'mechanical-engineering',
  'electronics-and-electrical-engineering',
  'civil-engineering',
  'medicine-and-health-sciences',
  'biology',
  'mathematics',
  'physics',
  'chemistry',
  'economics',
  'business-and-entrepreneurship',
  'finance-and-accounting',
  'law',
  'literature-and-writing',
  'psychology',
  'architecture',
];

export function getFeaturedSpecializations(): Specialization[] {
  const bySlug = new Map(SPECIALIZATIONS.map((s) => [s.slug, s]));
  return FEATURED_SPECIALIZATIONS.map((slug) => bySlug.get(slug)!).filter(Boolean);
}

export function getSpecialization(slug: string): Specialization | null {
  return SPECIALIZATIONS.find((s) => s.slug === slug) ?? null;
}

// ─── University Year / Stage ───────────────────────────────────────────
export interface AcademicYear {
  id: string;
  label: string;
  shortLabel: string;
}

export const UNIVERSITY_YEARS: readonly AcademicYear[] = [
  { id: '1', label: 'First year', shortLabel: 'Year 1' },
  { id: '2', label: 'Second year', shortLabel: 'Year 2' },
  { id: '3', label: 'Third year', shortLabel: 'Year 3' },
  { id: '4', label: 'Fourth year', shortLabel: 'Year 4' },
  { id: '5', label: 'Fifth year', shortLabel: 'Year 5' },
  { id: '6', label: 'Sixth year & beyond', shortLabel: 'Year 6+' },
  { id: 'master', label: "Master's", shortLabel: 'Master' },
  { id: 'phd', label: 'PhD / Doctorate', shortLabel: 'PhD' },
] as const;

export function getAcademicYear(id: string): AcademicYear | null {
  return UNIVERSITY_YEARS.find((y) => y.id === id) ?? null;
}

// ─── Welcome Assessment Types ───────────────────────────────────────────

export type WelcomeQuestionType = 'multiple_choice' | 'passage' | 'ordering' | 'matching';

export interface WelcomeQuestionBase {
  id: string;
  subject: string;
  topic: string;
  difficulty: number; // 1..5
  question_type: WelcomeQuestionType;
  prompt: string;
  explanation: string;
}

export interface WelcomeMCQuestion extends WelcomeQuestionBase {
  question_type: 'multiple_choice' | 'passage';
  options: string[]; // 4 options
  correct_answer: number; // 0..3
  passage?: string;
}

export interface WelcomeOrderingQuestion extends WelcomeQuestionBase {
  question_type: 'ordering';
  items: { id: string; text: string }[]; // 3..6 shuffled
  correct_order: string[]; // ids in correct sequence
}

export interface WelcomeMatchingQuestion extends WelcomeQuestionBase {
  question_type: 'matching';
  left_items: { id: string; text: string }[]; // 3..5
  right_items: { id: string; text: string }[]; // same length, shuffled
  correct_pairs: { leftId: string; rightId: string }[]; // one per left
}

export type WelcomeQuestion = WelcomeMCQuestion | WelcomeOrderingQuestion | WelcomeMatchingQuestion;

export interface WelcomeGenerationContext {
  firstName: string;
  lastName: string;
  educationLevel: EducationLevelId;
  specialization?: string | null;
  academicYear?: string | null;
}

// Validation helpers

export function isValidEducationLevel(v: unknown): v is EducationLevelId {
  return typeof v === 'string' && EDUCATION_LEVELS.some((l) => l.id === v);
}

export function isValidSpecialization(v: unknown): boolean {
  return typeof v === 'string' && SPECIALIZATIONS.some((s) => s.slug === v);
}

export function isValidAcademicYear(v: unknown): boolean {
  return typeof v === 'string' && UNIVERSITY_YEARS.some((y) => y.id === v);
}
