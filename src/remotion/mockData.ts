import type { ViewsChartPoint } from '@/components/r1tube/studio/ViewsChart';

export interface MockLessonRow {
  readonly title: string;
  readonly meta: string;
  readonly pct: number;
}

export interface MockPathMilestone {
  readonly title: string;
  readonly code: string;
}

export interface MockCheckpoint {
  readonly label: string;
  readonly detail: string;
  readonly done: boolean;
}

export const MOCK_LEARNER = {
  firstName: 'Amine',
  fullName: 'Amine K.',
  level: 4,
  xpLabel: '1,376 XP',
  academicYear: 'Academic year 2025–2026',
  domain: 'Biology',
  stageTitle: 'Stage 1 · Level 2',
  unitSubtitle: 'Cell Foundations',
} as const;

export const MOCK_UP_NEXT = {
  kicker: 'Up next',
  title: 'Cellular Processes',
  subtitle: 'Biology · Stage 1 · Level 2',
  initialMasteryPct: 71,
  focusedMasteryPct: 88,
  ctaLabel: 'Continue path',
  domainTag: 'Biology — Stage 1',
} as const;

export const MOCK_RECENT_LESSONS: readonly MockLessonRow[] = [
  { title: 'Cell Structure', meta: 'Biology · Stage 1 · today', pct: 100 },
  { title: 'Cellular Processes', meta: 'Biology · Stage 1 · yesterday', pct: 71 },
  { title: 'Genetics', meta: 'Biology · Stage 2 · 3 days ago', pct: 40 },
  { title: 'Ecology', meta: 'Biology · Stage 3 · last week', pct: 0 },
];

export const MOCK_STANDING_STATS: { v: string; l: string }[] = [
  { v: '4', l: 'Lessons' },
  { v: '2', l: 'Projects' },
  { v: '68%', l: 'Level 4' },
];

export const MOCK_UPCOMING_PATH: readonly MockPathMilestone[] = [
  { title: 'Genetics', code: 'S1·L1' },
  { title: 'Human Physiology', code: 'S2·L2' },
  { title: 'Ecology', code: 'S3·L3' },
];

export const MOCK_FOCUS_CARD = {
  domainBadge: 'Biology · Stage 1',
  statusBadge: 'Active Session',
  title: 'Cellular Processes — ATP & Cellular Respiration',
  description:
    'Respiration releases energy stored in glucose in a controlled enzymatic sequence, capturing useful energy directly into ATP.',
  keyTakeaway: 'ATP is the cell’s immediately usable energy currency — glucose is the storage.',
  metrics: [
    { label: 'Stage Mastery', value: '88%', delta: 12.4 },
    { label: 'Study Streak', value: '14 days', delta: 40.0 },
  ],
  checkpoints: [
    { label: 'Glycolysis', detail: '2 ATP net', done: true },
    { label: 'Krebs Cycle', detail: 'Matrix pathway', done: true },
    { label: 'Electron Transport Chain', detail: '~30 ATP yield', done: true },
  ] satisfies readonly MockCheckpoint[],
  actionLabel: 'Resume Part 4',
  modulesBadge: '3 of 4 modules mastered',
} as const;

export const MOCK_MASTERY_SERIES: ViewsChartPoint[] = [
  { day: '2026-11-01', value: 42 },
  { day: '2026-11-02', value: 47 },
  { day: '2026-11-03', value: 51 },
  { day: '2026-11-04', value: 58 },
  { day: '2026-11-05', value: 63 },
  { day: '2026-11-06', value: 69 },
  { day: '2026-11-07', value: 74 },
  { day: '2026-11-08', value: 81 },
  { day: '2026-11-09', value: 89 },
  { day: '2026-11-10', value: 96 },
];
