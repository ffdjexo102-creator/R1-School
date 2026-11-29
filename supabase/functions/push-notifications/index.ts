import { serve } from "https://deno.land/std@0.168.0/http/server.ts";
import { createClient } from "https://esm.sh/@supabase/supabase-js@2.38.4";
import {
  EXPO_PUSH_RECEIPTS_URL,
  EXPO_PUSH_SEND_URL,
  buildExpoPushMessages,
  canAuthorizeRecipient,
  categorizePushNotification,
  chunkArray,
  constantTimeEqual,
  evaluateRateLimit,
  extractInvalidTokensFromReceipts,
  extractInvalidTokensFromTickets,
  extractOkTicketIds,
  isValidExpoPushToken,
  shouldDeliverPush,
  shouldSuppressDuplicate,
  validateIncomingPushPayload,
  type ExpoPushMessage,
  type ExpoPushReceipt,
  type ExpoPushTicket,
} from "./logic.ts";

const corsHeaders = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Headers":
    "authorization, x-client-info, apikey, content-type, x-push-webhook-secret",
};

const RATE_WINDOW_MS = 60_000;
const RATE_LIMIT_MAX = 30;
const rateBuckets = new Map<string, number[]>();

const DEDUPE_TTL_MS = 5 * 60_000;
const MAX_DEDUPE = 500;
const recentNotificationIds = new Map<string, number>();

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { ...corsHeaders, "Content-Type": "application/json" },
  });
}

function checkRateLimit(key: string): boolean {
  return evaluateRateLimit(rateBuckets, key, Date.now(), RATE_WINDOW_MS, RATE_LIMIT_MAX);
}

function checkAndMarkDedupe(notificationId: string | undefined): boolean {
  return !shouldSuppressDuplicate(
    recentNotificationIds,
    notificationId,
    Date.now(),
    DEDUPE_TTL_MS,
    MAX_DEDUPE,
  );
}

async function fetchWithRetry(
  url: string,
  init: RequestInit,
  attempts = 3,
): Promise<Response> {
  let lastError: unknown = null;
  for (let i = 0; i < attempts; i++) {
    try {
      const res = await fetch(url, init);
      if (res.status !== 429 && res.status < 500) {
        return res;
      }
      lastError = new Error(`HTTP ${res.status}`);
    } catch (err) {
      lastError = err;
    }
    if (i < attempts - 1) {
      await new Promise((r) => setTimeout(r, 250 * 2 ** i));
    }
  }
  throw lastError ?? new Error("Expo Push API request failed");
}

function expoHeaders(): Record<string, string> {
  const headers: Record<string, string> = {
    Accept: "application/json",
    "Accept-Encoding": "gzip, deflate",
    "Content-Type": "application/json",
  };
  const accessToken = Deno.env.get("EXPO_ACCESS_TOKEN")?.trim();
  if (accessToken) {
    headers["Authorization"] = `Bearer ${accessToken}`;
  }
  return headers;
}

async function removeInvalidTokens(
  db: any,
  userId: string | null,
  tokens: string[],
): Promise<number> {
  if (tokens.length === 0) return 0;
  const unique = Array.from(new Set(tokens));
  let query = db.from("devices").delete().in("fcm_token", unique);
  if (userId) query = query.eq("user_id", userId);
  const { error } = await query;
  if (error) {
    console.warn("[push-notifications] failed deleting invalid device tokens", {
      code: error.code,
      count: unique.length,
    });
    return 0;
  }
  return unique.length;
}

async function authorizeRecipientForUser(
  db: any,
  callerId: string,
  targetUserId: string,
  type: string,
  data: Record<string, unknown>,
): Promise<boolean> {
  if (callerId === targetUserId) return true;

  if (type === "chat" && typeof data.room_id === "string" && data.room_id) {
    const { data: rows, error } = await db
      .from("chat_participants")
      .select("user_id")
      .eq("room_id", data.room_id)
      .in("user_id", [callerId, targetUserId]);
    if (error || !Array.isArray(rows)) return false;
    const ids = new Set(rows.map((r: { user_id: string }) => r.user_id));
    return canAuthorizeRecipient({
      isTrustedBackend: false,
      callerId,
      targetUserId,
      type,
      isChatCoMember: ids.has(callerId) && ids.has(targetUserId),
    });
  }

  if (type === "system") {
    const { data: adminRoles, error } = await db
      .from("user_roles")
      .select("roles!inner(name)")
      .eq("user_id", callerId);
    if (error || !Array.isArray(adminRoles)) return false;
    const isAdmin = adminRoles.some((row: any) =>
      row?.roles?.name === "admin" || row?.roles?.name === "super_admin"
    );
    return canAuthorizeRecipient({
      isTrustedBackend: false,
      callerId,
      targetUserId,
      type,
      isAdmin,
    });
  }

  return canAuthorizeRecipient({
    isTrustedBackend: false,
    callerId,
    targetUserId,
    type,
  });
}

serve(async (req: Request) => {
  if (req.method === "OPTIONS") {
    return new Response("ok", { headers: corsHeaders });
  }
  if (req.method !== "POST") {
    return jsonResponse({ error: "Method not allowed" }, 405);
  }

  try {
    const supabaseUrl = Deno.env.get("SUPABASE_URL") ?? "";
    const supabaseAnonKey = Deno.env.get("SUPABASE_ANON_KEY") ?? "";
    const supabaseServiceKey = Deno.env.get("SUPABASE_SERVICE_ROLE_KEY") ?? "";
    const webhookSecret = Deno.env.get("PUSH_WEBHOOK_SECRET") ?? "";

    const authHeader = req.headers.get("authorization") ?? "";
    const jwt = authHeader.startsWith("Bearer ") ? authHeader.slice("Bearer ".length).trim() : "";
    const providedWebhookSecret = (req.headers.get("x-push-webhook-secret") ?? "").trim();

    const isWebhookAuth = Boolean(
      webhookSecret && providedWebhookSecret && constantTimeEqual(providedWebhookSecret, webhookSecret),
    );
    const isServiceRoleAuth = Boolean(
      supabaseServiceKey && jwt && constantTimeEqual(jwt, supabaseServiceKey),
    );
    const isTrustedBackend = isWebhookAuth || isServiceRoleAuth;

    const serviceDb = createClient(
      supabaseUrl,
      supabaseServiceKey || supabaseAnonKey,
      { auth: { persistSession: false, autoRefreshToken: false } },
    );

    let callerUserId: string | null = null;
    if (!isTrustedBackend) {
      if (!jwt) {
        return jsonResponse({ error: "Missing bearer token" }, 401);
      }
      const authClient = createClient(supabaseUrl, supabaseAnonKey, {
        auth: { persistSession: false, autoRefreshToken: false },
      });
      const {
        data: { user },
        error: authError,
      } = await authClient.auth.getUser(jwt);
      if (authError || !user) {
        return jsonResponse({ error: "Unauthorized" }, 401);
      }
      callerUserId = user.id;
    }

    const rawBody = await req.json().catch(() => null);
    if (!rawBody || typeof rawBody !== "object") {
      return jsonResponse({ error: "Invalid JSON body" }, 400);
    }

    // Internal-only action: poll Expo Push receipts and purge DeviceNotRegistered tokens
    if ((rawBody as Record<string, unknown>).action === "check_receipts") {
      if (!isTrustedBackend) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
      const rawTickets = Array.isArray((rawBody as Record<string, unknown>).tickets)
        ? ((rawBody as Record<string, unknown>).tickets as Array<{ id?: unknown; token?: unknown }>)
        : [];
      const ticketTokenMap: Record<string, string> = {};
      for (const item of rawTickets) {
        if (typeof item?.id === "string" && item.id && isValidExpoPushToken(item?.token)) {
          ticketTokenMap[item.id] = item.token.trim();
        }
      }
      const ids = Object.keys(ticketTokenMap);
      if (ids.length === 0) {
        return jsonResponse({ status: "no_receipts", invalid_tokens_removed: 0 });
      }
      let removed = 0;
      for (const idChunk of chunkArray(ids, 100)) {
        const res = await fetchWithRetry(EXPO_PUSH_RECEIPTS_URL, {
          method: "POST",
          headers: expoHeaders(),
          body: JSON.stringify({ ids: idChunk }),
        });
        const receiptJson = (await res.json().catch(() => ({}))) as {
          data?: Record<string, ExpoPushReceipt>;
        };
        const stale = extractInvalidTokensFromReceipts(ticketTokenMap, receiptJson.data);
        removed += await removeInvalidTokens(serviceDb, null, stale);
      }
      return jsonResponse({ status: "ok", checked: ids.length, invalid_tokens_removed: removed });
    }

    const validated = validateIncomingPushPayload(rawBody);
    if (!validated.ok) {
      return jsonResponse({ error: validated.error }, 400);
    }
    const payload = validated.payload;

    if (!isTrustedBackend && callerUserId) {
      const allowed = await authorizeRecipientForUser(
        serviceDb,
        callerUserId,
        payload.user_id,
        payload.type,
        payload.data,
      );
      if (!allowed) {
        return jsonResponse({ error: "Forbidden" }, 403);
      }
    }

    if (!checkRateLimit(`${callerUserId ?? "backend"}:${payload.user_id}`)) {
      return jsonResponse({ error: "Rate limit exceeded" }, 429);
    }

    if (!checkAndMarkDedupe(payload.notification_id)) {
      return jsonResponse({ status: "duplicate_suppressed", notification_id: payload.notification_id });
    }

    let notificationId = payload.notification_id;
    if (!payload.skip_db_insert) {
      const { data: inserted, error: insertError } = await serviceDb
        .from("notifications")
        .insert({
          user_id: payload.user_id,
          title: payload.title,
          body: payload.body,
          type: payload.type,
          data: payload.data,
        })
        .select("id")
        .maybeSingle();
      if (insertError) {
        console.warn("[push-notifications] failed inserting notification row", {
          code: insertError.code,
        });
      } else if (inserted?.id) {
        notificationId = String(inserted.id);
      }
    }

    // Respect recipient notification preferences from public.settings
    const category = categorizePushNotification(payload.type, payload.data);
    const { data: settingsRow } = await serviceDb
      .from("settings")
      .select("notification_enabled, preferences")
      .eq("user_id", payload.user_id)
      .maybeSingle();

    if (!shouldDeliverPush(settingsRow, category)) {
      return jsonResponse({
        status: "suppressed_by_user_preferences",
        notification_id: notificationId ?? null,
        dispatched_count: 0,
      });
    }

    const { data: userDevices, error: devicesError } = await serviceDb
      .from("devices")
      .select("fcm_token")
      .eq("user_id", payload.user_id);

    if (devicesError) {
      console.warn("[push-notifications] failed loading devices", { code: devicesError.code });
      return jsonResponse({ error: "Failed loading devices" }, 500);
    }

    const rawTokens = Array.isArray(userDevices)
      ? userDevices.map((d: { fcm_token: string }) => d.fcm_token)
      : [];

    const malformedTokens = rawTokens.filter((tok) => typeof tok === "string" && !isValidExpoPushToken(tok));
    if (malformedTokens.length > 0) {
      await removeInvalidTokens(serviceDb, payload.user_id, malformedTokens);
    }

    const messages: ExpoPushMessage[] = buildExpoPushMessages(rawTokens, {
      title: payload.title,
      body: payload.body,
      type: payload.type,
      data: payload.data,
      notificationId,
    });

    if (messages.length === 0) {
      return jsonResponse({
        status: "stored_in_db_no_device_token",
        notification_id: notificationId ?? null,
        dispatched_count: 0,
      });
    }

    const ticketIds: Array<{ id: string; token: string }> = [];
    const invalidTokens: string[] = [];

    for (const chunk of chunkArray(messages, 100)) {
      const response = await fetchWithRetry(EXPO_PUSH_SEND_URL, {
        method: "POST",
        headers: expoHeaders(),
        body: JSON.stringify(chunk),
      });

      const responseJson = (await response.json().catch(() => ({}))) as {
        data?: ExpoPushTicket[];
        errors?: unknown[];
      };

      if (!response.ok) {
        console.warn("[push-notifications] Expo Push API returned non-OK status", {
          status: response.status,
          category,
        });
        continue;
      }

      const chunkTokens = chunk.map((m) => m.to);
      invalidTokens.push(...extractInvalidTokensFromTickets(chunkTokens, responseJson.data));
      ticketIds.push(...extractOkTicketIds(chunkTokens, responseJson.data));
    }

    const removedCount = await removeInvalidTokens(serviceDb, payload.user_id, invalidTokens);

    return jsonResponse({
      status: "success",
      notification_id: notificationId ?? null,
      dispatched_count: messages.length - invalidTokens.length,
      ticket_ids: ticketIds.map((t) => t.id),
      invalid_tokens_removed: removedCount,
    });
  } catch (err) {
    console.error("[push-notifications] unhandled dispatch error", {
      message: err instanceof Error ? err.message : "unknown_error",
    });
    return jsonResponse({ error: "Internal push dispatch failure" }, 500);
  }
});
