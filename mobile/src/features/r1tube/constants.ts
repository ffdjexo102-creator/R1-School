/**
 * R1Tube filter vocabulary.
 *
 * The subject strings are the values stored in `r1tube_videos.subject`, so they
 * are sent verbatim and must stay identical to the web's `SUBJECTS` list. The
 * education-level ids match `src/lib/r1/education.ts` on the web.
 */

import type { SortOrder } from './types';

export const SUBJECTS = [
  'Mathematics',
  'Physics',
  'Chemistry',
  'Biology',
  'Computer Science',
  'English',
  'History',
  'Geography',
  'General Studies',
] as const;

export interface LevelOption {
  value: string;
  label: string;
}

export const EDUCATION_LEVELS: readonly LevelOption[] = [
  { value: 'primary', label: 'Primary' },
  { value: 'middle', label: 'Middle' },
  { value: 'secondary', label: 'Secondary' },
  { value: 'baccalaureate', label: 'Baccalaureate' },
  { value: 'university', label: 'University' },
  { value: 'other', label: 'Other' },
];

export const SORT_ORDER: readonly SortOrder[] = ['newest', 'popular', 'price_asc', 'price_desc'];
