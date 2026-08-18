import { describe, expect, it } from 'vitest';
import { buildTimelineEvent } from '../timeline';

describe('buildTimelineEvent', () => {
  it('builds a minimal event with defaults', () => {
    const e = buildTimelineEvent({ user_id: 'u1', event_type: 'level_up' });
    expect(e.user_id).toBe('u1');
    expect(e.domain_id).toBeNull();
    expect(e.source_id).toBeNull();
    expect(e.payload).toEqual({});
  });

  it('carries source + payload verbatim', () => {
    const e = buildTimelineEvent({
      user_id: 'u1',
      domain_id: 'd1',
      event_type: 'assessment_completed',
      source_id: 'a1',
      payload: { score: 90, passed: true },
    });
    expect(e).toEqual({
      user_id: 'u1',
      domain_id: 'd1',
      event_type: 'assessment_completed',
      source_id: 'a1',
      payload: { score: 90, passed: true },
    });
  });
});