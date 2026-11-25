import { describe, expect, it } from '@jest/globals';

import { ROUTES } from '@/lib/routing/routes';

import { routeForNotificationData } from '../local';

describe('routeForNotificationData', () => {
  it('routes room_id payloads to the chat thread', () => {
    expect(routeForNotificationData({ room_id: 'room-42' })).toBe('/chat/room-42');
    expect(routeForNotificationData({ room_id: '  room-7  ', post_id: 'post-9' })).toBe('/chat/room-7');
  });

  it('routes post_id payloads to the community post thread', () => {
    expect(routeForNotificationData({ post_id: 'post-99' })).toBe('/community/post-99');
  });

  it('routes lesson_id, course_id, and presentation_id payloads cleanly', () => {
    expect(routeForNotificationData({ lesson_id: 'les-1' })).toBe('/lessons/les-1');
    expect(routeForNotificationData({ course_id: 'crs-2' })).toBe(ROUTES.courses);
    expect(routeForNotificationData({ presentation_id: 'pres-3' })).toBe('/presentation/pres-3');
  });

  it('falls back to the notifications inbox when payload is empty or unknown', () => {
    expect(routeForNotificationData(undefined)).toBe(ROUTES.notifications);
    expect(routeForNotificationData(null)).toBe(ROUTES.notifications);
    expect(routeForNotificationData({})).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ room_id: '   ', post_id: '' })).toBe(ROUTES.notifications);
  });
});
