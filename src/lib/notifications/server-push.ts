import { createServiceSupabaseClient } from '@/lib/supabase/server';
import {
  EXPO_PUSH_SEND_URL,
  buildExpoPushMessages,
  categorizePushNotification,
  chunkArray,
  extractInvalidTokensFromTickets,
  extractOkTicketIds,
  isValidExpoPushToken,
  sanitizePushData,
  sanitizePushText,
  shouldDeliverPush,
  type ExpoPushTicket,
} from './expo-push-logic';

export interface ServerNotificationDispatchInput {
  userId: string;
  title: string;
  body: string;
  type: string;
  data?: Record<string, unknown>;
  insertInbox?: boolean;
  fetchImpl?: typeof fetch;
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  supabaseClient?: any;
}

export interface ServerNotificationDispatchResult {
  ok: boolean;
  notificationId: string | null;
  dispatchedCount: number;
  suppressedByPreferences?: boolean;
  invalidTokensRemoved: number;
}

async function postExpoWithRetry(
  fetchImpl: typeof fetch,
  body: unknown,
  attempts = 3,
): Promise<Response> {
  const headers: Record<string, string> = {
    Accept: 'application/json',
    'Accept-Encoding': 'gzip, deflate',
    'Content-Type': 'application/json',
  };
  const accessToken = process.env.EXPO_ACCESS_TOKEN?.trim();
  if (accessToken) {
    headers.Authorization = `Bearer ${accessToken}`;
  }

  let lastErr: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetchImpl(EXPO_PUSH_SEND_URL, {
        method: 'POST',
        headers,
        body: JSON.stringify(body),
      });
      if (res.status !== 429 && res.status < 500) return res;
      lastErr = new Error(`Expo Push API HTTP ${res.status}`);
    } catch (err) {
      lastErr = err;
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 200 * 2 ** i));
    }
  }
  throw lastErr ?? new Error('Expo Push API request failed');
}

/**
 * Persist a notification row in `public.notifications` and dispatch an Expo
 * remote push notification to the recipient's registered devices.
 *
 * Non-fatal: server routes call this in fire-and-forget mode so push/network
 * issues never break core academic API responses.
 */
export async function dispatchServerNotification(
  input: ServerNotificationDispatchInput,
): Promise<ServerNotificationDispatchResult> {
  if (!input.userId?.trim()) {
    return { ok: false, notificationId: null, dispatchedCount: 0, invalidTokensRemoved: 0 };
  }

  const userId = input.userId.trim();
  const title = sanitizePushText(input.title, 120);
  const body = sanitizePushText(input.body, 220);
  const type = sanitizePushText(input.type, 50) || 'info';
  const safeData = sanitizePushData(input.data);
  if (!title) {
    return { ok: false, notificationId: null, dispatchedCount: 0, invalidTokensRemoved: 0 };
  }

  const hasServiceRole = Boolean(process.env.SUPABASE_SERVICE_ROLE_KEY);
  const db = input.supabaseClient ?? (hasServiceRole ? createServiceSupabaseClient() : null);
  if (!db) {
    return { ok: false, notificationId: null, dispatchedCount: 0, invalidTokensRemoved: 0 };
  }

  const fetchImpl = input.fetchImpl ?? fetch;

  let notificationId: string | null = null;
  if (input.insertInbox !== false) {
    const { data: inserted, error: insertError } = await db
      .from('notifications')
      .insert({
        user_id: userId,
        title,
        body,
        type,
        data: safeData,
      })
      .select('id')
      .maybeSingle();

    if (!insertError && inserted?.id) {
      notificationId = String(inserted.id);
    }
  }

  const category = categorizePushNotification(type, safeData);
  const { data: settingsRow } = await db
    .from('settings')
    .select('notification_enabled, preferences')
    .eq('user_id', userId)
    .maybeSingle();

  if (!shouldDeliverPush(settingsRow, category)) {
    return {
      ok: true,
      notificationId,
      dispatchedCount: 0,
      suppressedByPreferences: true,
      invalidTokensRemoved: 0,
    };
  }

  const { data: userDevices, error: devError } = await db
    .from('devices')
    .select('fcm_token')
    .eq('user_id', userId);

  if (devError || !Array.isArray(userDevices) || userDevices.length === 0) {
    return { ok: true, notificationId, dispatchedCount: 0, invalidTokensRemoved: 0 };
  }

  const rawTokens = userDevices.map((d: { fcm_token: string }) => d.fcm_token);
  const malformedTokens = rawTokens.filter(
    (t: unknown) => typeof t === 'string' && !isValidExpoPushToken(t),
  );
  if (malformedTokens.length > 0) {
    await db.from('devices').delete().eq('user_id', userId).in('fcm_token', malformedTokens);
  }

  const messages = buildExpoPushMessages(rawTokens, {
    title,
    body,
    type,
    data: safeData,
    notificationId: notificationId ?? undefined,
  });

  if (messages.length === 0) {
    return {
      ok: true,
      notificationId,
      dispatchedCount: 0,
      invalidTokensRemoved: malformedTokens.length,
    };
  }

  const invalidFromTickets: string[] = [];
  let okCount = 0;

  for (const chunk of chunkArray(messages, 100)) {
    try {
      const res = await postExpoWithRetry(fetchImpl, chunk);
      const parsed = (await res.json().catch(() => ({}))) as { data?: ExpoPushTicket[] };
      if (!res.ok) continue;

      const chunkTokens = chunk.map((m) => m.to);
      invalidFromTickets.push(...extractInvalidTokensFromTickets(chunkTokens, parsed.data));
      okCount += extractOkTicketIds(chunkTokens, parsed.data).length;
    } catch {
      /* remote push errors never propagate to request callers */
    }
  }

  const uniqueInvalid = Array.from(new Set(invalidFromTickets));
  if (uniqueInvalid.length > 0) {
    await db.from('devices').delete().eq('user_id', userId).in('fcm_token', uniqueInvalid);
  }

  return {
    ok: true,
    notificationId,
    dispatchedCount: okCount,
    invalidTokensRemoved: malformedTokens.length + uniqueInvalid.length,
  };
}
