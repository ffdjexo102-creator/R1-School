export const EXPO_PUSH_SEND_URL = "https://exp.host/--/api/v2/push/send";
export const EXPO_PUSH_RECEIPTS_URL = "https://exp.host/--/api/v2/push/getReceipts";

export type PushCategory = "messages" | "community" | "academic" | "system";

export interface IncomingPushPayload {
  user_id: string;
  title: string;
  body: string;
  type: string;
  data: Record<string, unknown>;
  notification_id?: string;
  skip_db_insert?: boolean;
}

export interface SettingsRow {
  notification_enabled?: boolean | null;
  preferences?: Record<string, unknown> | null;
}

export interface ExpoPushMessage {
  to: string;
  title: string;
  body: string;
  data: Record<string, unknown>;
  sound: "default";
  channelId: string;
  priority: "default" | "high";
}

export interface ExpoPushTicket {
  status: "ok" | "error";
  id?: string;
  message?: string;
  details?: { error?: string };
}

export interface ExpoPushReceipt {
  status: "ok" | "error";
  message?: string;
  details?: { error?: string };
}

const EXPO_TOKEN_RE = /^(ExponentPushToken|ExpoPushToken)\[[^\s\]]{6,200}\]$/;

const SAFE_INTERNAL_ROUTE_PREFIXES = [
  "/chat",
  "/community",
  "/lessons",
  "/courses",
  "/assessments",
  "/presentation",
  "/presentations",
  "/notifications",
  "/progress",
  "/plans",
  "/settings",
  "/profile",
  "/r1tube",
  "/lab",
  "/staff",
] as const;

const SAFE_ID_KEYS = new Set([
  "room_id",
  "message_id",
  "post_id",
  "comment_id",
  "lesson_id",
  "presentation_id",
  "video_id",
  "assessment_id",
  "course_id",
  "report_id",
  "notification_id",
]);

export function isValidExpoPushToken(token: unknown): token is string {
  if (typeof token !== "string") return false;
  const trimmed = token.trim();
  return trimmed.length <= 255 && EXPO_TOKEN_RE.test(trimmed);
}

function hasNonEmptyString(
  data: Record<string, unknown> | undefined | null,
  key: string,
): boolean {
  return Boolean(data && typeof data[key] === "string" && String(data[key]).trim().length > 0);
}

export function categorizePushNotification(
  type?: string | null,
  data?: Record<string, unknown> | null,
): PushCategory {
  if (hasNonEmptyString(data, "room_id")) return "messages";
  const normalized = (type ?? "").trim().toLowerCase();
  if (/(chat|message|\bdm\b|direct_message)/.test(normalized)) {
    return "messages";
  }
  if (
    hasNonEmptyString(data, "post_id") ||
    hasNonEmptyString(data, "comment_id") ||
    hasNonEmptyString(data, "report_id") ||
    /(comment|reply|community|post|report|teacher_response)/.test(normalized)
  ) {
    return "community";
  }
  if (
    hasNonEmptyString(data, "assessment_id") ||
    hasNonEmptyString(data, "course_id") ||
    hasNonEmptyString(data, "lesson_id") ||
    hasNonEmptyString(data, "presentation_id") ||
    /(assessment|course|lesson|grade|quiz|exam|presentation|progress|level_up|achievement)/.test(
      normalized,
    )
  ) {
    return "academic";
  }
  return "system";
}

export function channelIdForCategory(category: PushCategory): string {
  switch (category) {
    case "messages":
      return "r1-messages";
    case "community":
      return "r1-community";
    case "academic":
      return "r1-academic";
    case "system":
    default:
      return "r1-updates";
  }
}

export function sanitizePushText(text: unknown, maxLen = 220): string {
  if (typeof text !== "string") return "";
  const cleaned = text
    // eslint-disable-next-line no-control-regex
    .replace(/[\u0000-\u001F\u007F]/g, " ")
    .replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [redacted]")
    .replace(/\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+/g, "[redacted]")
    .replace(/\s+/g, " ")
    .trim();
  if (maxLen <= 0 || cleaned.length <= maxLen) return cleaned;
  if (maxLen <= 3) return cleaned.slice(0, maxLen);
  return `${cleaned.slice(0, maxLen - 1).trimEnd()}\u2026`;
}

function isSafeIdSegment(val: unknown): val is string {
  if (typeof val !== "string") return false;
  const trimmed = val.trim();
  if (!trimmed || trimmed.length > 128) return false;
  return !(
    trimmed.includes("..") ||
    trimmed.includes("/") ||
    trimmed.includes("\\") ||
    trimmed.includes("?") ||
    trimmed.includes("#") ||
    trimmed.includes("://") ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  );
}

function sanitizeInternalRoute(value: unknown): string | null {
  if (typeof value !== "string") return null;
  const trimmed = value.trim();
  if (!trimmed.startsWith("/") || trimmed.startsWith("//") || trimmed.length > 200) return null;
  if (
    trimmed.includes("://") ||
    trimmed.includes("..") ||
    trimmed.includes("\\") ||
    // eslint-disable-next-line no-control-regex
    /[\u0000-\u001F\u007F]/.test(trimmed)
  ) {
    return null;
  }
  const [pathOnly] = trimmed.split(/[?#]/, 1);
  const allowed = SAFE_INTERNAL_ROUTE_PREFIXES.some(
    (prefix) => pathOnly === prefix || pathOnly.startsWith(`${prefix}/`),
  );
  return allowed ? trimmed : null;
}

export function sanitizePushData(raw: unknown): Record<string, unknown> {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) return {};
  const result: Record<string, unknown> = {};
  const entries = Object.entries(raw as Record<string, unknown>).slice(0, 16);
  for (const [key, val] of entries) {
    if (!key || key === "__proto__" || key === "constructor" || key === "prototype") continue;
    if (key === "route" || key === "path") {
      const safeRoute = sanitizeInternalRoute(val);
      if (safeRoute) result[key] = safeRoute;
      continue;
    }
    if (SAFE_ID_KEYS.has(key)) {
      if (isSafeIdSegment(val)) result[key] = val.trim();
      continue;
    }
    if (typeof val === "string") {
      const safe = sanitizePushText(val, 256);
      if (safe) result[key] = safe;
    } else if (typeof val === "number" && Number.isFinite(val)) {
      result[key] = val;
    } else if (typeof val === "boolean") {
      result[key] = val;
    }
  }
  return result;
}

export function shouldDeliverPush(
  settingsRow: SettingsRow | null | undefined,
  category: PushCategory,
): boolean {
  if (!settingsRow) return true;
  if (settingsRow.notification_enabled === false) return false;
  const prefs = settingsRow.preferences;
  if (!prefs || typeof prefs !== "object") return true;
  const notifPrefs = (prefs as Record<string, unknown>).notifications;
  if (!notifPrefs || typeof notifPrefs !== "object") return true;
  const obj = notifPrefs as Record<string, unknown>;
  if (obj.muted === true) return false;
  const categories = obj.categories;
  if (categories && typeof categories === "object") {
    if ((categories as Record<string, unknown>)[category] === false) return false;
  }
  return true;
}

export function validateIncomingPushPayload(
  raw: unknown,
): { ok: true; payload: IncomingPushPayload } | { ok: false; error: string } {
  if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
    return { ok: false, error: "Invalid JSON payload" };
  }
  const obj = raw as Record<string, unknown>;

  // Support Supabase Database Webhook INSERT on public.notifications
  const isDbWebhook =
    obj.type === "INSERT" &&
    obj.table === "notifications" &&
    obj.record &&
    typeof obj.record === "object";

  const source = isDbWebhook ? (obj.record as Record<string, unknown>) : obj;

  const userId = typeof source.user_id === "string" ? source.user_id.trim() : "";
  if (!userId || userId.length > 64) {
    return { ok: false, error: "Missing or invalid user_id" };
  }

  const title = sanitizePushText(source.title, 120);
  if (!title) {
    return { ok: false, error: "Missing notification title" };
  }

  const body = sanitizePushText(source.body, 220);
  const type = sanitizePushText(source.type, 50) || "info";
  const notificationId = isDbWebhook
    ? isSafeIdSegment(source.id)
      ? source.id.trim()
      : undefined
    : isSafeIdSegment(source.notification_id)
      ? source.notification_id.trim()
      : undefined;

  return {
    ok: true,
    payload: {
      user_id: userId,
      title,
      body,
      type,
      data: sanitizePushData(source.data),
      notification_id: notificationId,
      skip_db_insert: isDbWebhook ? true : Boolean(obj.skip_db_insert),
    },
  };
}

export function buildExpoPushMessages(
  tokens: readonly string[],
  input: {
    title: string;
    body: string;
    type: string;
    data?: Record<string, unknown>;
    notificationId?: string;
  },
): ExpoPushMessage[] {
  const uniqueTokens: string[] = [];
  const seen = new Set<string>();
  for (const t of tokens) {
    const trimmed = typeof t === "string" ? t.trim() : "";
    if (!isValidExpoPushToken(trimmed) || seen.has(trimmed)) continue;
    seen.add(trimmed);
    uniqueTokens.push(trimmed);
  }
  if (uniqueTokens.length === 0) return [];

  const safeData = sanitizePushData(input.data);
  const category = categorizePushNotification(input.type, safeData);
  const channelId = channelIdForCategory(category);
  const title = sanitizePushText(input.title, 120) || "R1 University";
  const body = sanitizePushText(input.body, 220);

  const dataPayload: Record<string, unknown> = {
    ...safeData,
    type: sanitizePushText(input.type, 50) || "info",
    ...(input.notificationId ? { notification_id: input.notificationId } : {}),
  };

  return uniqueTokens.map((to) => ({
    to,
    title,
    body,
    data: dataPayload,
    sound: "default",
    channelId,
    priority: category === "messages" ? "high" : "default",
  }));
}

export function chunkArray<T>(items: readonly T[], size = 100): T[][] {
  if (size <= 0) return [items.slice()];
  const out: T[][] = [];
  for (let i = 0; i < items.length; i += size) {
    out.push(items.slice(i, i + size));
  }
  return out;
}

export function extractInvalidTokensFromTickets(
  tokens: readonly string[],
  tickets: readonly ExpoPushTicket[] | undefined | null,
): string[] {
  if (!Array.isArray(tickets)) return [];
  const invalid: string[] = [];
  for (let i = 0; i < Math.min(tokens.length, tickets.length); i++) {
    const ticket = tickets[i];
    if (
      ticket &&
      ticket.status === "error" &&
      ticket.details?.error === "DeviceNotRegistered"
    ) {
      invalid.push(tokens[i]);
    }
  }
  return invalid;
}

export function extractOkTicketIds(
  tokens: readonly string[],
  tickets: readonly ExpoPushTicket[] | undefined | null,
): Array<{ id: string; token: string }> {
  if (!Array.isArray(tickets)) return [];
  const pairs: Array<{ id: string; token: string }> = [];
  for (let i = 0; i < Math.min(tokens.length, tickets.length); i++) {
    const ticket = tickets[i];
    if (ticket && ticket.status === "ok" && typeof ticket.id === "string" && ticket.id) {
      pairs.push({ id: ticket.id, token: tokens[i] });
    }
  }
  return pairs;
}

export function extractInvalidTokensFromReceipts(
  ticketTokenMap: Record<string, string>,
  receipts: Record<string, ExpoPushReceipt> | undefined | null,
): string[] {
  if (!receipts || typeof receipts !== "object") return [];
  const invalid: string[] = [];
  for (const [ticketId, receipt] of Object.entries(receipts)) {
    const token = ticketTokenMap[ticketId];
    if (
      token &&
      receipt &&
      receipt.status === "error" &&
      receipt.details?.error === "DeviceNotRegistered"
    ) {
      invalid.push(token);
    }
  }
  return invalid;
}

export function constantTimeEqual(a: string, b: string): boolean {
  if (!a || !b || a.length !== b.length) return false;
  let diff = 0;
  for (let i = 0; i < a.length; i++) {
    diff |= a.charCodeAt(i) ^ b.charCodeAt(i);
  }
  return diff === 0;
}

export function canAuthorizeRecipient(params: {
  isTrustedBackend: boolean;
  callerId: string | null;
  targetUserId: string;
  type: string;
  isChatCoMember?: boolean;
  isAdmin?: boolean;
}): boolean {
  if (params.isTrustedBackend) return true;
  if (!params.callerId) return false;
  if (params.callerId === params.targetUserId) return true;
  if (params.type === "chat") return Boolean(params.isChatCoMember);
  if (params.type === "system") return Boolean(params.isAdmin);
  return false;
}

export function evaluateRateLimit(
  buckets: Map<string, number[]>,
  key: string,
  nowMs: number,
  windowMs = 60_000,
  maxCount = 30,
): boolean {
  const prev = buckets.get(key) ?? [];
  const fresh = prev.filter((ts) => nowMs - ts < windowMs);
  if (fresh.length >= maxCount) {
    buckets.set(key, fresh);
    return false;
  }
  fresh.push(nowMs);
  buckets.set(key, fresh);
  return true;
}

export function shouldSuppressDuplicate(
  seen: Map<string, number>,
  notificationId: string | undefined,
  nowMs: number,
  ttlMs = 300_000,
  maxSize = 500,
): boolean {
  if (!notificationId) return false;
  const prevTs = seen.get(notificationId);
  if (typeof prevTs === "number" && nowMs - prevTs < ttlMs) {
    return true;
  }
  if (seen.size >= maxSize) {
    const oldestKey = seen.keys().next().value;
    if (typeof oldestKey === "string") seen.delete(oldestKey);
  }
  seen.set(notificationId, nowMs);
  return false;
}
