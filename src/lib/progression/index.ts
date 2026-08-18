/**
 * R1 Progression Integration — unified exports.
 *
 * One coherent progression ecosystem:
 *  - config.ts      — every threshold in one place (tunable)
 *  - xp.ts          — deterministic evaluation→XP mapping + whitelist
 *  - assessments.ts — weekly/monthly/yearly cycle builder + scoring
 *  - engine.ts      — explainable level/stage advancement decisions
 *  - timeline.ts    — chronological progression history
 */
export * from './config';
export * from './xp';
export * from './assessments';
export * from './engine';
export * from './timeline';