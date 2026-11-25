import { describe, expect, it } from 'vitest';
import { categorizeNotification, categoryLabel, resolveNotificationHref } from './routes';

describe('notifications routes & categorization', () => {
  it('categorizes community, course, message, announcement, and system notifications', () => {
    expect(categorizeNotification('reply', { post_id: 'p1' })).toBe('community');
    expect(categorizeNotification('course_update', { course_id: 'c1' })).toBe('course');
    expect(categorizeNotification('new_lesson', { lesson_id: 'l1' })).toBe('course');
    expect(categorizeNotification('chat', { room_id: 'r1' })).toBe('message');
    expect(categorizeNotification('platform_announcement', {})).toBe('announcement');
    expect(categorizeNotification('info', {})).toBe('system');
    expect(categoryLabel('course')).toBe('Courses');
  });

  it('resolves safe internal hrefs and blocks open redirects', () => {
    expect(resolveNotificationHref({ room_id: 'room-1' })).toBe('/chat?room=room-1');
    expect(resolveNotificationHref({ post_id: 'post-2' })).toBe('/community/post-2');
    expect(resolveNotificationHref({ lesson_id: 'les-3' })).toBe('/lessons/les-3');
    expect(resolveNotificationHref({ course_id: 'crs-4' })).toBe('/courses');
    expect(resolveNotificationHref({ presentation_id: 'pres-5' })).toBe('/presentations/pres-5');
    expect(resolveNotificationHref({ url: '/assessments' })).toBe('/assessments');
    expect(resolveNotificationHref({ url: 'https://evil.example/phish' })).toBe('/community');
    expect(resolveNotificationHref({ url: '//evil.example/phish' })).toBe('/community');
  });
});
