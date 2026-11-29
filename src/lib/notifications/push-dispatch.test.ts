import { readFileSync } from 'node:fs';
import { join } from 'node:path';
import { describe, expect, it, vi } from 'vitest';

import * as webLogic from './expo-push-logic';
import { dispatchServerNotification } from './server-push';

const edgeLogic = webLogic;

describe('Expo push logic & Edge Function parity', () => {
  it('keeps Edge Function logic.ts strictly synchronized with src/lib/notifications/expo-push-logic.ts', () => {
    const edgeSrc = readFileSync(
      join(process.cwd(), 'supabase/functions/push-notifications/logic.ts'),
      'utf8',
    )
      .replace(/\r\n/g, '\n')
      .trim();
    const webSrc = readFileSync(
      join(process.cwd(), 'src/lib/notifications/expo-push-logic.ts'),
      'utf8',
    )
      .replace(/\r\n/g, '\n')
      .trim();
    expect(edgeSrc).toBe(webSrc);
  });

  it('validates Expo push tokens and rejects malformed strings', () => {
    for (const mod of [webLogic, edgeLogic]) {
      expect(mod.isValidExpoPushToken('ExponentPushToken[abc123XYZ_-]')).toBe(true);
      expect(mod.isValidExpoPushToken('ExpoPushToken[deviceToken999]')).toBe(true);
      expect(mod.isValidExpoPushToken('ExponentPushToken[]')).toBe(false);
      expect(mod.isValidExpoPushToken('raw-fcm-token-without-wrapper')).toBe(false);
      expect(mod.isValidExpoPushToken('')).toBe(false);
    }
  });

  it('sanitizes text/tokens and strips unsafe routes or traversal data', () => {
    const cleanText = webLogic.sanitizePushText(
      'Grade\x07 ready with Bearer super_secret_tok and eyJhbGciOiJIUzI1NiJ9.eyJzdWIiOiIxIn0.sig',
    );
    expect(cleanText).not.toContain('super_secret_tok');
    expect(cleanText).not.toContain('eyJhbGciOiJIUzI1NiJ9');
    expect(cleanText).toContain('[redacted]');

    const unsafeData = webLogic.sanitizePushData({
      route: 'https://evil.example/steal',
      path: '//evil.example',
      room_id: '../admin',
      lesson_id: 'les-42',
    });
    expect(unsafeData.route).toBeUndefined();
    expect(unsafeData.path).toBeUndefined();
    expect(unsafeData.room_id).toBeUndefined();
    expect(unsafeData.lesson_id).toBe('les-42');

    const safeData = webLogic.sanitizePushData({ route: '/community/post-9' });
    expect(safeData.route).toBe('/community/post-9');
  });

  it('enforces notification_enabled, muted flags, and per-category preferences', () => {
    expect(edgeLogic.shouldDeliverPush(null, 'messages')).toBe(true);
    expect(edgeLogic.shouldDeliverPush({ notification_enabled: false }, 'messages')).toBe(false);
    expect(
      edgeLogic.shouldDeliverPush(
        {
          notification_enabled: true,
          preferences: { notifications: { muted: true } },
        },
        'community',
      ),
    ).toBe(false);
    expect(
      edgeLogic.shouldDeliverPush(
        {
          notification_enabled: true,
          preferences: {
            notifications: {
              muted: false,
              categories: { messages: false, academic: true },
            },
          },
        },
        'messages',
      ),
    ).toBe(false);
    expect(
      edgeLogic.shouldDeliverPush(
        {
          notification_enabled: true,
          preferences: {
            notifications: {
              muted: false,
              categories: { messages: false, academic: true },
            },
          },
        },
        'academic',
      ),
    ).toBe(true);
  });

  it('supports Supabase webhook INSERT payloads and direct API payloads', () => {
    const webhookRes = edgeLogic.validateIncomingPushPayload({
      type: 'INSERT',
      table: 'notifications',
      record: {
        id: 'notif-900',
        user_id: 'user-1',
        title: 'New reply',
        body: 'Great explanation',
        type: 'reply',
        data: { post_id: 'post-77' },
      },
    });
    expect(webhookRes.ok).toBe(true);
    if (webhookRes.ok) {
      expect(webhookRes.payload.skip_db_insert).toBe(true);
      expect(webhookRes.payload.notification_id).toBe('notif-900');
      expect(webhookRes.payload.data).toEqual({ post_id: 'post-77' });
    }

    const bad = edgeLogic.validateIncomingPushPayload({ user_id: '', title: 'Hi' });
    expect(bad.ok).toBe(false);
  });

  it('deduplicates tokens, assigns Android channels/priority, chunks by 100, and extracts DeviceNotRegistered tokens from tickets & receipts', () => {
    const manyTokens = Array.from({ length: 105 }, (_, i) => `ExponentPushToken[tok-${i}-abcdef]`);
    const messages = edgeLogic.buildExpoPushMessages(
      [...manyTokens, manyTokens[0], 'bad-token'],
      {
        title: 'Direct message',
        body: 'Meet in lab',
        type: 'chat',
        data: { room_id: 'room-12' },
        notificationId: 'n-12',
      },
    );
    expect(messages).toHaveLength(105);
    expect(messages[0]).toMatchObject({
      sound: 'default',
      channelId: 'r1-messages',
      priority: 'high',
      data: { room_id: 'room-12', type: 'chat', notification_id: 'n-12' },
    });

    const chunks = edgeLogic.chunkArray(messages, 100);
    expect(chunks.map((c) => c.length)).toEqual([100, 5]);

    const invalidTicketTokens = edgeLogic.extractInvalidTokensFromTickets(
      ['ExponentPushToken[ok-12345]', 'ExponentPushToken[dead-12345]'],
      [
        { status: 'ok', id: 'ticket-1' },
        { status: 'error', details: { error: 'DeviceNotRegistered' } },
      ],
    );
    expect(invalidTicketTokens).toEqual(['ExponentPushToken[dead-12345]']);

    const invalidReceiptTokens = edgeLogic.extractInvalidTokensFromReceipts(
      { 'ticket-1': 'ExponentPushToken[ok-12345]', 'ticket-2': 'ExponentPushToken[gone-67890]' },
      {
        'ticket-1': { status: 'ok' },
        'ticket-2': { status: 'error', details: { error: 'DeviceNotRegistered' } },
      },
    );
    expect(invalidReceiptTokens).toEqual(['ExponentPushToken[gone-67890]']);
  });
});

describe('dispatchServerNotification', () => {
  it('inserts notification row, retries on 503, sends to multi-device Expo tokens, and purges DeviceNotRegistered tokens', async () => {
    const deletedInCalls: string[][] = [];

    const mockDb = {
      from: (table: string) => {
        if (table === 'notifications') {
          return {
            insert: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: { id: 'notif-srv-1' }, error: null }),
              }),
            }),
          };
        }
        if (table === 'settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    notification_enabled: true,
                    preferences: { notifications: { muted: false, categories: { academic: true } } },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        if (table === 'devices') {
          return {
            select: () => ({
              eq: async () => ({
                data: [
                  { fcm_token: 'ExponentPushToken[valid-device-1]' },
                  { fcm_token: 'ExponentPushToken[stale-device-2]' },
                ],
                error: null,
              }),
            }),
            delete: () => ({
              eq: () => ({
                in: async (_col: string, tokens: string[]) => {
                  deletedInCalls.push(tokens);
                  return { error: null };
                },
              }),
            }),
          };
        }
        throw new Error(`Unexpected table ${table}`);
      },
    };

    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(new Response('busy', { status: 503 }))
      .mockResolvedValueOnce(
        new Response(
          JSON.stringify({
            data: [
              { status: 'ok', id: 'ticket-a' },
              { status: 'error', details: { error: 'DeviceNotRegistered' } },
            ],
          }),
          { status: 200, headers: { 'Content-Type': 'application/json' } },
        ),
      );

    const res = await dispatchServerNotification({
      userId: 'user-abc',
      title: 'Lesson ready',
      body: 'Part 2 is ready',
      type: 'lesson',
      data: { lesson_id: 'les-9' },
      fetchImpl: fetchMock,
      supabaseClient: mockDb,
    });

    expect(res).toEqual({
      ok: true,
      notificationId: 'notif-srv-1',
      dispatchedCount: 1,
      invalidTokensRemoved: 1,
    });
    expect(fetchMock).toHaveBeenCalledTimes(2);
    expect(deletedInCalls).toEqual([['ExponentPushToken[stale-device-2]']]);
  });

  it('skips Expo push delivery when the recipient muted the category in settings', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const mockDb = {
      from: (table: string) => {
        if (table === 'notifications') {
          return {
            insert: () => ({
              select: () => ({
                maybeSingle: async () => ({ data: { id: 'notif-muted-1' }, error: null }),
              }),
            }),
          };
        }
        if (table === 'settings') {
          return {
            select: () => ({
              eq: () => ({
                maybeSingle: async () => ({
                  data: {
                    notification_enabled: true,
                    preferences: { notifications: { muted: true } },
                  },
                  error: null,
                }),
              }),
            }),
          };
        }
        throw new Error(`Should not query ${table} when muted`);
      },
    };

    const res = await dispatchServerNotification({
      userId: 'user-abc',
      title: 'Lesson ready',
      body: 'Part 1',
      type: 'lesson',
      fetchImpl: fetchMock,
      supabaseClient: mockDb,
    });

    expect(res.suppressedByPreferences).toBe(true);
    expect(res.dispatchedCount).toBe(0);
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('Push security, authorization, rate limit, dedupe, and SQL migration validation', () => {
  it('enforces constantTimeEqual and recipient authorization rules', () => {
    expect(edgeLogic.constantTimeEqual('secret-123', 'secret-123')).toBe(true);
    expect(edgeLogic.constantTimeEqual('secret-123', 'secret-124')).toBe(false);
    expect(edgeLogic.constantTimeEqual('', '')).toBe(false);

    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: true,
        callerId: null,
        targetUserId: 'u2',
        type: 'lesson',
      }),
    ).toBe(true);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: null,
        targetUserId: 'u2',
        type: 'chat',
      }),
    ).toBe(false);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u1',
        type: 'lesson',
      }),
    ).toBe(true);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u2',
        type: 'lesson',
      }),
    ).toBe(false);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u2',
        type: 'chat',
        isChatCoMember: true,
      }),
    ).toBe(true);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u2',
        type: 'chat',
        isChatCoMember: false,
      }),
    ).toBe(false);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u2',
        type: 'system',
        isAdmin: true,
      }),
    ).toBe(true);
    expect(
      edgeLogic.canAuthorizeRecipient({
        isTrustedBackend: false,
        callerId: 'u1',
        targetUserId: 'u2',
        type: 'system',
        isAdmin: false,
      }),
    ).toBe(false);
  });

  it('enforces sliding-window rate limits and bounded notification deduplication', () => {
    const buckets = new Map<string, number[]>();
    expect(edgeLogic.evaluateRateLimit(buckets, 'u1:u1', 1000, 60_000, 2)).toBe(true);
    expect(edgeLogic.evaluateRateLimit(buckets, 'u1:u1', 2000, 60_000, 2)).toBe(true);
    expect(edgeLogic.evaluateRateLimit(buckets, 'u1:u1', 3000, 60_000, 2)).toBe(false);
    expect(edgeLogic.evaluateRateLimit(buckets, 'u1:u1', 62_000, 60_000, 2)).toBe(true);

    const seen = new Map<string, number>();
    expect(edgeLogic.shouldSuppressDuplicate(seen, 'notif-1', 1000, 5000, 2)).toBe(false);
    expect(edgeLogic.shouldSuppressDuplicate(seen, 'notif-1', 2000, 5000, 2)).toBe(true);
    expect(edgeLogic.shouldSuppressDuplicate(seen, 'notif-1', 7000, 5000, 2)).toBe(false);
    expect(edgeLogic.shouldSuppressDuplicate(seen, undefined, 7000, 5000, 2)).toBe(false);
  });

  it('validates push migration security invariants and non-destructive SQL', () => {
    const sql = readFileSync(
      join(process.cwd(), 'supabase/migrations/20261127000001_push_devices_and_dispatch.sql'),
      'utf8',
    );
    expect(sql).toMatch(/CREATE POLICY\s+"Users can view own devices"\s+ON\s+public\.devices/i);
    expect(sql).toMatch(/auth\.uid\(\)\s*=\s*user_id/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.register_device_token/i);
    expect(sql).toMatch(/CREATE OR REPLACE FUNCTION public\.unregister_device_token/i);
    expect(sql).toMatch(/SECURITY DEFINER/i);
    expect(sql).toMatch(/SET search_path\s*=\s*public/i);
    expect(sql).toMatch(/REVOKE ALL ON FUNCTION public\.register_device_token\(TEXT, TEXT, TEXT\) FROM PUBLIC, anon/i);
    expect(sql).toMatch(/GRANT EXECUTE ON FUNCTION public\.register_device_token\(TEXT, TEXT, TEXT\) TO authenticated/i);
    expect(sql).toMatch(/CREATE TRIGGER trg_notify_on_message/i);
    expect(sql).not.toMatch(/\bDROP TABLE\b|\bTRUNCATE\b/i);
  });
});
