import type { SupabaseClient } from '@supabase/supabase-js';

/**
 * Progression timeline — the chronological, explainable history of a
 * learner's R1 journey (diagnostic, assessments, XP awards, level/stage
 * changes, declared-stage updates, project evaluations).
 *
 * Pure builder + guarded persistence: the DB write is wrapped so a missing
 * table (migration pending) never breaks the calling flow.
 */

export type TimelineEventType =
  | 'diagnostic_completed'
  | 'assessment_completed'
  | 'level_up'
  | 'stage_up'
  | 'xp_awarded'
  | 'project_evaluated'
  | 'declared_stage_set';

export interface TimelineEvent {
  user_id: string;
  domain_id: string | null;
  event_type: TimelineEventType;
  source_id?: string | null;
  payload: Record<string, unknown>;
}

export function buildTimelineEvent(input: {
  user_id: string;
  domain_id?: string | null;
  event_type: TimelineEventType;
  source_id?: string | null;
  payload?: Record<string, unknown>;
}): TimelineEvent {
  return {
    user_id: input.user_id,
    domain_id: input.domain_id ?? null,
    event_type: input.event_type,
    source_id: input.source_id ?? null,
    payload: input.payload ?? {},
  };
}

/** Guarded insert — never throws; returns the error message or null. */
export async function recordTimelineEvent(
  supabase: SupabaseClient,
  event: TimelineEvent
): Promise<string | null> {
  try {
    const { error } = await supabase.from('r1_progression_timeline').insert(event);
    if (error && error.code === 'PGRST202') return null;
    return error?.message ?? null;
  } catch {
    return null;
  }
}

/** Guarded read of the latest N timeline events for a user. */
export async function fetchTimeline(
  supabase: SupabaseClient,
  userId: string,
  limit = 20
): Promise<TimelineEvent[]> {
  try {
    const { data } = await supabase
      .from('r1_progression_timeline')
      .select('*')
      .eq('user_id', userId)
      .order('created_at', { ascending: false })
      .limit(limit);
    return (data ?? []) as TimelineEvent[];
  } catch {
    return [];
  }
}