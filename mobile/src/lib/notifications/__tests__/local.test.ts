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

  it('falls back to the notifications inbox when payload is empty or unknown', () => {
    expect(routeForNotificationData(undefined)).toBe(ROUTES.notifications);
    expect(routeForNotificationData(null)).toBe(ROUTES.notifications);
    expect(routeForNotificationData({})).toBe(ROUTES.notifications);
    expect(routeForNotificationData({ room_id: '   ', post_id: '' })).toBe(ROUTES.notifications);
  });
});
