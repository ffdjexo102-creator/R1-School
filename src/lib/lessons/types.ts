// ─── AI-generated progressive lessons: shared types ─────────────────────────

import type { VisualBlock } from './visual-objects/types';

export type LessonPartStatus = 'planned' | 'ready' | 'failed';

export interface LessonBlueprintEntry {
  title: string;
  summary: string;
}

/** Row in ai_lessons */
export interface AiLesson {
  id: string;
  creator_id: string;
  title: string;
  subject: string;
  stage: string;
  level: number;
  language: string;
  /** null until the blueprint has been planned (planning happens on open) */
  blueprint: LessonBlueprintEntry[] | null;
  /** 'planning' = no blueprint yet • 'new' = blueprint ready, no parts • 'ready' = parts exist */
  status: 'planning' | 'new' | 'ready';
  created_at: string;
  updated_at: string;
}

/** Structured educational section rendered by controlled components */
export type LessonSection =
  | { type: 'explanation'; title: string; content: string }
  | { type: 'definition'; title?: string; content: string }
  | { type: 'example'; title: string; content: string; solution?: string }
  | { type: 'formula'; title?: string; content: string }
  | { type: 'note'; title?: string; content: string }
  | { type: 'warning'; title?: string; content: string }
  | { type: 'practice'; title?: string; content: string; solutions?: string }
  | { type: 'summary'; title?: string; content: string };

/** Structured LLM output for one lesson part */
export interface GeneratedLessonPart {
  partNumber: number;
  partTitle: string;
  summary: string;
  sections: LessonSection[];
  /**
   * First-class visual blocks (Timeline | Graph | Diagram), rendered by R1's
   * own predefined templates. Structured educational data only — never markup.
   * Absent (or empty) when no visualization is genuinely useful for the part.
   */
  visuals?: VisualBlock[];
}

/** Row in ai_lesson_parts */
export interface AiLessonPart {
  id: string;
  lesson_id: string;
  part_number: number;
  title: string;
  summary: string;
  content: GeneratedLessonPart;
  status: LessonPartStatus;
  created_at: string;
  updated_at: string;
}

/** Blueprint LLM output */
export interface GeneratedBlueprint {
  title: string;
  subject: string;
  parts: { title: string; summary: string }[];
}

export interface LessonGenerationError {
  message: string;
  retriable: boolean;
}

export interface GenerateLessonPartResult {
  part: AiLessonPart;
  cached: boolean;
}