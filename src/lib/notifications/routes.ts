export type NotificationCategory =
  | 'community'
  | 'course'
  | 'message'
  | 'announcement'
  | 'system';

export interface NotificationRouteData {
  post_id?: string;
  comment_id?: string;
  room_id?: string;
  course_id?: string;
  lesson_id?: string;
  presentation_id?: string;
  report_id?: string;
  url?: string;
  status?: string;
  [key: string]: unknown;
}

const CATEGORY_LABELS: Record<NotificationCategory, string> = {
  community: 'Community',
  course: 'Courses',
  message: 'Messages',
  announcement: 'Announcements',
  system: 'System',
};

export function categoryLabel(category: NotificationCategory): string {
  return CATEGORY_LABELS[category];
}

export function categorizeNotification(
  type: string | null | undefined,
  data?: NotificationRouteData | null,
): NotificationCategory {
  const t = (type ?? '').toLowerCase();
  if (data?.room_id || t.includes('message') || t.includes('chat') || t.includes('dm')) {
    return 'message';
  }
  if (
    data?.course_id ||
    data?.lesson_id ||
    t.includes('course') ||
    t.includes('lesson') ||
    t.includes('quiz') ||
    t.includes('assessment')
  ) {
    return 'course';
  }
  if (t.includes('announce') || t.includes('platform') || t.includes('broadcast')) {
    return 'announcement';
  }
  if (
    data?.post_id ||
    data?.comment_id ||
    data?.report_id ||
    t.includes('comment') ||
    t.includes('reply') ||
    t.includes('like') ||
    t.includes('community') ||
    t.includes('report')
  ) {
    return 'community';
  }
  return 'system';
}

/**
 * Resolve a safe internal href for a notification item. Rejects external or
 * protocol-relative URLs to prevent open redirects.
 */
export function resolveNotificationHref(data?: NotificationRouteData | null): string {
  if (!data) return '/community';
  if (typeof data.room_id === 'string' && data.room_id.trim()) {
    return `/chat?room=${encodeURIComponent(data.room_id.trim())}`;
  }
  if (typeof data.post_id === 'string' && data.post_id.trim()) {
    return `/community/${encodeURIComponent(data.post_id.trim())}`;
  }
  if (typeof data.lesson_id === 'string' && data.lesson_id.trim()) {
    return `/lessons/${encodeURIComponent(data.lesson_id.trim())}`;
  }
  if (typeof data.course_id === 'string' && data.course_id.trim()) {
    return '/courses';
  }
  if (typeof data.presentation_id === 'string' && data.presentation_id.trim()) {
    return `/presentations/${encodeURIComponent(data.presentation_id.trim())}`;
  }
  if (typeof data.url === 'string') {
    const clean = data.url.trim();
    if (clean.startsWith('/') && !clean.startsWith('//')) {
      return clean;
    }
  }
  return '/community';
}
