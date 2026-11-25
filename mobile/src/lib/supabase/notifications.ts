/**
 * Notifications data layer — reads/updates `public.notifications` under RLS.
 * Mirrors `src/lib/community/api.ts` lines 464–510 on the web.
 */

import { getSupabaseClient } from '@/lib/supabase/client';

export interface NotificationDataPayload {
  post_id?: string;
  comment_id?: string;
  room_id?: string;
  report_id?: string;
  status?: string;
  [key: string]: unknown;
}

export interface AppNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  data: NotificationDataPayload;
  is_read: boolean;
  created_at: string;
}

export async function getMyNotifications(userId: string, limit = 40): Promise<AppNotification[]> {
  const { data, error } = await getSupabaseClient()
    .from('notifications')
    .select('id, title, body, type, data, is_read, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;

  return ((data ?? []) as Record<string, unknown>[]).map((row) => ({
    id: String(row.id ?? ''),
    title: String(row.title ?? ''),
    body: String(row.body ?? ''),
    type: String(row.type ?? 'info'),
    data: (row.data as NotificationDataPayload | null) ?? {},
    is_read: Boolean(row.is_read),
    created_at: String(row.created_at ?? ''),
  }));
}

export async function getUnreadNotificationsCount(userId: string): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('notifications')
    .select('id', { count: 'exact', head: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
  return count ?? 0;
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('notifications')
    .update({ is_read: true })
    .eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export function subscribeToMyNotifications(
  userId: string,
  onChange: (inserted?: AppNotification) => void,
) {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return getSupabaseClient()
    .channel(`my-notifications-${userId}-${suffix}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      (payload) => {
        if (payload.eventType === 'INSERT' && payload.new) {
          const row = payload.new as Record<string, unknown>;
          onChange({
            id: String(row.id ?? ''),
            title: String(row.title ?? ''),
            body: String(row.body ?? ''),
            type: String(row.type ?? 'info'),
            data: (row.data as NotificationDataPayload | null) ?? {},
            is_read: Boolean(row.is_read),
            created_at: String(row.created_at ?? ''),
          });
        } else {
          onChange();
        }
      },
    )
    .subscribe();
}
