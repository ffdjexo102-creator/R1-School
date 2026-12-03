// ─── R1 File System: public surface (Phase 1) ────────────────────────────────
// Cross-application import point. Later phases (assets, charts, media)
// extend this file; the agent and human editor share these same functions.

export * from './types';
export * from './validation';
export * from './chunking';
export * from './search';
export * from './processors';
export * from './image-magic';
