/**
 * Social data layer — direct Supabase access with the user's own JWT.
 *
 * Mirrors the web functions in `src/lib/supabase/social.ts` and
 * `src/lib/community/api.ts`: same tables, same columns, same RPCs, so native
 * and web read/write identical truth behind identical RLS policies.
 */

import { getSupabaseClient } from '@/lib/supabase/client';

// ─── Community ────────────────────────────────────────────────────────────────

export type CommunityPostType =
  | 'discussion'
  | 'question'
  | 'project'
  | 'paper'
  | 'tutorial'
  | 'study_note'
  | 'announcement';

/** Types a regular student may publish (announcements are staff-only by RLS). */
export const STUDENT_POST_TYPES: CommunityPostType[] = [
  'discussion',
  'question',
  'project',
  'tutorial',
  'study_note',
];

export interface CommunityPost {
  id: string;
  author_id: string;
  content: string;
  media_urls: string[] | null;
  post_type: CommunityPostType;
  title: string | null;
  subject: string | null;
  likes_count: number;
  helpful_count: number;
  comments_count: number;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  liked_by_me: boolean;
  saved_by_me: boolean;
}

export interface CommunityComment {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  parent_id: string | null;
  likes_count: number;
  created_at: string;
  author_name: string;
  author_avatar: string | null;
  liked_by_me: boolean;
}

interface RawAuthor {
  display_name?: string | null;
  avatar_url?: string | null;
}

interface RawReaction {
  user_id?: string | null;
  kind?: string | null;
}

interface RawPost {
  id: string;
  author_id: string;
  content: string;
  media_urls: string[] | null;
  post_type: CommunityPostType;
  title: string | null;
  subject: string | null;
  likes_count: number | null;
  helpful_count: number | null;
  comments_count: number | null;
  created_at: string;
  author: RawAuthor | null;
  reactions: RawReaction[] | null;
}

const POST_SELECT = `
  id, author_id, content, media_urls, post_type, title, subject,
  likes_count, helpful_count, comments_count, created_at,
  author:profiles(display_name, avatar_url),
  reactions:likes(user_id, kind)
`;

const COMMUNITY_IMAGE_BUCKET = 'community-images';
const IMAGE_BUCKET = 'chat-images';
const AUDIO_BUCKET = 'chat-audio';
export const IMG_MEDIA_PREFIX = 'img:';
const MAX_UPLOAD_BYTES = 10 * 1024 * 1024;

function extensionForMime(mimeType: string, fallbackUri = ''): string {
  const lower = mimeType.toLowerCase();
  if (lower.includes('png')) return 'png';
  if (lower.includes('webp')) return 'webp';
  if (lower.includes('gif')) return 'gif';
  const match = fallbackUri.split('?')[0]?.match(/\.([a-z0-9]+)$/i);
  if (match && ['png', 'jpg', 'jpeg', 'webp', 'gif'].includes(match[1].toLowerCase())) {
    return match[1].toLowerCase();
  }
  return 'jpg';
}

async function readBinaryUri(fileUri: string): Promise<ArrayBuffer> {
  const response = await fetch(fileUri);
  const bytes = await response.arrayBuffer();
  if (!bytes || bytes.byteLength === 0) throw new Error('Selected file is empty.');
  if (bytes.byteLength > MAX_UPLOAD_BYTES) throw new Error('Image exceeds 10 MB limit.');
  return bytes;
}

function mapPost(row: RawPost, viewerId: string, savedIds: Set<string>): CommunityPost {
  const reactions = row.reactions ?? [];
  return {
    id: row.id,
    author_id: row.author_id,
    content: row.content,
    media_urls: Array.isArray(row.media_urls) ? row.media_urls : null,
    post_type: row.post_type,
    title: row.title,
    subject: row.subject,
    likes_count: row.likes_count ?? 0,
    helpful_count: row.helpful_count ?? 0,
    comments_count: row.comments_count ?? 0,
    created_at: row.created_at,
    author_name: row.author?.display_name || 'Unknown',
    author_avatar: row.author?.avatar_url || null,
    liked_by_me: reactions.some((r) => r.user_id === viewerId && r.kind === 'like'),
    saved_by_me: savedIds.has(row.id),
  };
}

export async function getMySavedPostIds(userId: string): Promise<Set<string>> {
  if (!userId) return new Set();
  const { data, error } = await getSupabaseClient()
    .from('bookmarks')
    .select('target_id')
    .eq('user_id', userId)
    .eq('target_type', 'post');
  if (error) throw error;
  return new Set(((data ?? []) as { target_id: string }[]).map((row) => row.target_id));
}

export async function toggleSavedPost(userId: string, postId: string): Promise<boolean> {
  const sb = getSupabaseClient();
  const { data: existing, error: readErr } = await sb
    .from('bookmarks')
    .select('id')
    .eq('user_id', userId)
    .eq('target_type', 'post')
    .eq('target_id', postId)
    .maybeSingle();
  if (readErr) throw readErr;
  if (existing) {
    const { error } = await sb.from('bookmarks').delete().eq('id', (existing as { id: string }).id);
    if (error) throw error;
    return false;
  }
  const { error } = await sb
    .from('bookmarks')
    .insert({ user_id: userId, target_type: 'post', target_id: postId });
  if (error) throw error;
  return true;
}

export interface FeedOptions {
  postType?: CommunityPostType | 'all';
  query?: string;
  savedOnly?: boolean;
  limit?: number;
  offset?: number;
}

/** Paginated academic feed — pinned first, newest first, never engagement-ranked. */
export async function getCommunityFeed(
  viewerId: string,
  options: FeedOptions = {},
): Promise<CommunityPost[]> {
  const limit = Math.min(Math.max(options.limit ?? 20, 1), 50);
  const offset = Math.max(options.offset ?? 0, 0);

  const savedIds = await getMySavedPostIds(viewerId).catch(() => new Set<string>());

  let request = getSupabaseClient()
    .from('community_posts')
    .select(POST_SELECT)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (options.postType && options.postType !== 'all') {
    request = request.eq('post_type', options.postType);
  }
  if (options.savedOnly) {
    const ids = Array.from(savedIds).slice(0, 200);
    if (ids.length === 0) return [];
    request = request.in('id', ids);
  }
  const safeQ = (options.query ?? '').replace(/[%_,()]/g, ' ').trim();
  if (safeQ.length >= 2) {
    request = request.or(`title.ilike.%${safeQ}%,content.ilike.%${safeQ}%`);
  }

  const { data, error } = await request;
  if (error) throw error;
  return ((data ?? []) as unknown as RawPost[]).map((row) => mapPost(row, viewerId, savedIds));
}

export async function getPostById(postId: string, viewerId: string): Promise<CommunityPost | null> {
  const [res, savedIds] = await Promise.all([
    getSupabaseClient()
      .from('community_posts')
      .select(POST_SELECT)
      .eq('id', postId)
      .maybeSingle(),
    getMySavedPostIds(viewerId).catch(() => new Set<string>()),
  ]);
  if (res.error) throw res.error;
  if (!res.data) return null;
  return mapPost(res.data as unknown as RawPost, viewerId, savedIds);
}

/** Publish a post (with optional uploaded media paths). */
export async function createCommunityPost(
  authorId: string,
  input: {
    postType: CommunityPostType;
    content: string;
    title?: string;
    subject?: string;
    mediaUrls?: string[];
  },
): Promise<string> {
  const { data, error } = await getSupabaseClient()
    .from('community_posts')
    .insert({
      author_id: authorId,
      content: input.content.trim(),
      post_type: input.postType,
      title: input.title?.trim() || null,
      subject: input.subject?.trim() || null,
      media_urls: input.mediaUrls && input.mediaUrls.length > 0 ? input.mediaUrls : null,
    })
    .select('id')
    .single();
  if (error) throw error;
  return (data as { id: string }).id;
}

export async function uploadCommunityImage(
  authorId: string,
  fileUri: string,
  mimeType = 'image/jpeg',
): Promise<string> {
  const bytes = await readBinaryUri(fileUri);
  const ext = extensionForMime(mimeType, fileUri);
  const path = `${authorId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await getSupabaseClient()
    .storage
    .from(COMMUNITY_IMAGE_BUCKET)
    .upload(path, bytes, { contentType: mimeType || 'image/jpeg' });
  if (error) throw error;
  return path;
}

export async function getCommunityImageUrl(path: string): Promise<string> {
  const { data, error } = await getSupabaseClient()
    .storage
    .from(COMMUNITY_IMAGE_BUCKET)
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error || new Error('No signed URL');
  return data.signedUrl;
}

export async function deleteCommunityPost(postId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('community_posts').delete().eq('id', postId);
  if (error) throw error;
}

export async function deleteCommunityComment(commentId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('comments').delete().eq('id', commentId);
  if (error) throw error;
}

export async function reportCommunityTarget(
  reporterId: string,
  targetType: 'post' | 'comment',
  targetId: string,
  reason: string,
): Promise<void> {
  const { error } = await getSupabaseClient().from('reports').insert({
    reporter_id: reporterId,
    target_type: targetType,
    target_id: targetId,
    reason: reason.trim() || 'Inappropriate content',
  });
  if (error) throw error;
}

/** Toggle a like on a post; returns the new reaction state. */
export async function togglePostReaction(postId: string, kind: 'like' | 'helpful' = 'like'): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc('toggle_like_post', {
    p_post_id: postId,
    p_kind: kind,
  });
  if (error) throw error;
  return Boolean(data);
}

/** Toggle a like on a comment; returns the new reaction state. */
export async function toggleCommentReaction(
  commentId: string,
  kind: 'like' | 'helpful' = 'like',
): Promise<boolean> {
  const { data, error } = await getSupabaseClient().rpc('toggle_like_comment', {
    p_comment_id: commentId,
    p_kind: kind,
  });
  if (error) throw error;
  return Boolean(data);
}

interface RawComment {
  id: string;
  post_id: string;
  author_id: string;
  content: string;
  parent_id: string | null;
  likes_count: number | null;
  created_at: string;
  author: RawAuthor | null;
  user_reactions: RawReaction[] | null;
}

const COMMENT_SELECT = `
  id, post_id, author_id, content, parent_id, likes_count, created_at,
  author:profiles(display_name, avatar_url),
  user_reactions:likes(user_id, kind)
`;

export async function getPostComments(postId: string, viewerId: string): Promise<CommunityComment[]> {
  const { data, error } = await getSupabaseClient()
    .from('comments')
    .select(COMMENT_SELECT)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw error;

  return ((data ?? []) as unknown as RawComment[]).map((row) => ({
    id: row.id,
    post_id: row.post_id,
    author_id: row.author_id,
    content: row.content,
    parent_id: row.parent_id,
    likes_count: row.likes_count ?? 0,
    created_at: row.created_at,
    author_name: row.author?.display_name || 'Unknown',
    author_avatar: row.author?.avatar_url || null,
    liked_by_me: (row.user_reactions ?? []).some(
      (r) => r.user_id === viewerId && r.kind === 'like',
    ),
  }));
}

export async function addComment(
  authorId: string,
  postId: string,
  content: string,
  parentId?: string | null,
): Promise<void> {
  const { error } = await getSupabaseClient().from('comments').insert({
    author_id: authorId,
    post_id: postId,
    content: content.trim(),
    parent_id: parentId || null,
  });
  if (error) throw error;
}

function uniqueChannelName(base: string): string {
  const suffix = `${Date.now().toString(36)}-${Math.random().toString(36).slice(2, 6)}`;
  return `${base}-${suffix}`;
}

export function subscribeToCommunityFeed(onEvent: () => void) {
  return getSupabaseClient()
    .channel(uniqueChannelName('community-feed'))
    .on('postgres_changes', { event: '*', schema: 'public', table: 'community_posts' }, () => onEvent())
    .on('postgres_changes', { event: '*', schema: 'public', table: 'comments' }, () => onEvent())
    .subscribe();
}

// ─── Progress: XP activity and leaderboard ────────────────────────────────────

export interface XpActivity {
  id: string;
  amount: number;
  source_type: string;
  source_id: string | null;
  description: string | null;
  created_at: string;
}

export interface LeaderboardEntry {
  user_id: string;
  display_name: string;
  username: string;
  avatar_url: string;
  xp_total: number;
  current_level: number;
  global_rank: number;
}

export async function getMyXpActivity(userId: string, limit = 12): Promise<XpActivity[]> {
  const { data, error } = await getSupabaseClient()
    .from('xp_transactions')
    .select('id, amount, source_type, source_id, description, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as XpActivity[];
}

const LEADERBOARD_SELECT =
  'user_id, display_name, username, avatar_url, xp_total, current_level, global_rank';

/** Visible student leaderboard (the view excludes teachers and admins). */
export async function getGlobalLeaderboard(limit = 5): Promise<LeaderboardEntry[]> {
  const { data, error } = await getSupabaseClient()
    .from('view_global_leaderboard')
    .select(LEADERBOARD_SELECT)
    .order('global_rank')
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as LeaderboardEntry[];
}

export async function getMyLeaderboardEntry(userId: string): Promise<LeaderboardEntry | null> {
  const { data, error } = await getSupabaseClient()
    .from('view_global_leaderboard')
    .select(LEADERBOARD_SELECT)
    .eq('user_id', userId)
    .maybeSingle();
  if (error) throw error;
  return (data as LeaderboardEntry | null) ?? null;
}

export async function getLeaderboardCount(): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('view_global_leaderboard')
    .select('user_id', { count: 'exact', head: true });
  if (error) throw error;
  return count ?? 0;
}

// ─── Profiles & Friends (chat directory + requests) ───────────────────────────

export interface SocialProfileRow {
  id: string;
  display_name: string;
  username: string;
  avatar_url: string;
  current_level: number;
  xp_total: number;
}

export interface SocialFriendRequest {
  id: string;
  sender_id: string;
  receiver_id: string;
  status: 'pending' | 'accepted' | 'rejected' | 'blocked';
  created_at: string;
}

export async function getProfilesByIds(ids: string[]): Promise<SocialProfileRow[]> {
  const unique = Array.from(new Set(ids.filter(Boolean)));
  if (unique.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from('profiles')
    .select('id, display_name, username, avatar_url, current_level, xp_total')
    .in('id', unique);
  if (error) throw error;
  return (data ?? []) as SocialProfileRow[];
}

export async function searchProfiles(query: string, excludeUserId: string): Promise<SocialProfileRow[]> {
  const clean = query.replace(/[%_,()]/g, ' ').trim();
  let req = getSupabaseClient()
    .from('profiles')
    .select('id, display_name, username, avatar_url, current_level, xp_total')
    .neq('id', excludeUserId)
    .order('display_name')
    .limit(30);

  if (clean.length >= 1) {
    req = req.or(`display_name.ilike.%${clean}%,username.ilike.%${clean}%`);
  }
  const { data, error } = await req;
  if (error) throw error;
  return (data ?? []) as SocialProfileRow[];
}

export async function getFriendRequestsForUser(userId: string): Promise<SocialFriendRequest[]> {
  const { data, error } = await getSupabaseClient()
    .from('friend_requests')
    .select('id, sender_id, receiver_id, status, created_at')
    .or(`sender_id.eq.${userId},receiver_id.eq.${userId}`)
    .order('created_at', { ascending: false });
  if (error) throw error;
  return (data ?? []) as SocialFriendRequest[];
}

export async function sendFriendRequest(senderId: string, receiverId: string): Promise<void> {
  const sb = getSupabaseClient();
  await sb
    .from('friend_requests')
    .delete()
    .eq('sender_id', senderId)
    .eq('receiver_id', receiverId);

  const { error } = await sb.from('friend_requests').insert({
    sender_id: senderId,
    receiver_id: receiverId,
    status: 'pending',
  });
  if (error) throw error;
}

export async function respondToFriendRequest(
  requestId: string,
  status: 'accepted' | 'rejected',
): Promise<void> {
  const { error } = await getSupabaseClient().rpc('respond_to_friend_request', {
    p_request_id: requestId,
    p_status: status,
  });
  if (error) throw error;
}

export async function getFriendsProfiles(userId: string): Promise<SocialProfileRow[]> {
  const { data: rows, error } = await getSupabaseClient()
    .from('friends')
    .select('user_id, friend_id')
    .or(`user_id.eq.${userId},friend_id.eq.${userId}`);
  if (error) throw error;

  const ids = new Set<string>();
  ((rows ?? []) as { user_id: string; friend_id: string }[]).forEach((row) => {
    const other = row.user_id === userId ? row.friend_id : row.user_id;
    if (other && other !== userId) ids.add(other);
  });
  if (ids.size === 0) return [];
  return getProfilesByIds(Array.from(ids));
}

// ─── Chat: rooms and messages ─────────────────────────────────────────────────

export interface SocialRoom {
  id: string;
  is_group: boolean;
  name: string | null;
  creator_id?: string | null;
  created_at: string;
}

export interface SocialParticipant {
  room_id: string;
  user_id: string;
}

export interface SocialMessage {
  id: string;
  room_id: string;
  sender_id: string;
  message_text: string;
  media_url: string | null;
  is_read: boolean;
  created_at: string;
}

function extractRoomId(data: unknown): string | null {
  if (typeof data === 'string') return data;
  if (Array.isArray(data) && data.length > 0) {
    const first = data[0] as unknown;
    if (typeof first === 'string') return first;
    if (first && typeof first === 'object') {
      const r = first as Record<string, unknown>;
      return typeof r.id === 'string' ? r.id : typeof r.room_id === 'string' ? r.room_id : null;
    }
  }
  if (data && typeof data === 'object') {
    const r = data as Record<string, unknown>;
    return typeof r.id === 'string' ? r.id : typeof r.room_id === 'string' ? r.room_id : null;
  }
  return null;
}

export async function getOrCreateDirectRoom(targetUserId: string): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('get_or_create_direct_room', {
    p_target_user_id: targetUserId,
  });
  if (error) throw error;
  const roomId = extractRoomId(data);
  if (!roomId) throw new Error('Could not obtain direct chat room id.');
  return roomId;
}

export async function createGroupRoom(name: string, memberIds: string[]): Promise<string> {
  const { data, error } = await getSupabaseClient().rpc('create_group_room', {
    p_name: name.trim(),
    p_member_ids: memberIds,
  });
  if (error) throw error;
  const roomId = extractRoomId(data);
  if (!roomId) throw new Error('Could not obtain group chat room id.');
  return roomId;
}

export async function getMyRooms(userId: string): Promise<SocialRoom[]> {
  const { data, error } = await getSupabaseClient()
    .from('chat_participants')
    .select('room_id')
    .eq('user_id', userId);
  if (error) throw error;

  const roomIds = ((data ?? []) as { room_id: string }[]).map((row) => row.room_id);
  if (roomIds.length === 0) return [];

  const { data: rooms, error: roomError } = await getSupabaseClient()
    .from('chat_rooms')
    .select('id, is_group, name, creator_id, created_at')
    .in('id', roomIds)
    .order('created_at');
  if (roomError) throw roomError;
  return (rooms ?? []) as SocialRoom[];
}

export async function getRoomParticipants(roomIds: string[]): Promise<SocialParticipant[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from('chat_participants')
    .select('room_id, user_id')
    .in('room_id', roomIds);
  if (error) throw error;
  return (data ?? []) as SocialParticipant[];
}

export async function getRoomById(roomId: string): Promise<SocialRoom | null> {
  const { data, error } = await getSupabaseClient()
    .from('chat_rooms')
    .select('id, is_group, name, creator_id, created_at')
    .eq('id', roomId)
    .maybeSingle();
  if (error) throw error;
  return (data as SocialRoom | null) ?? null;
}

/** Newest messages across many rooms — enough to preview each room's last line. */
export async function getRecentMessagesForRooms(
  roomIds: string[],
  limit = 300,
): Promise<SocialMessage[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from('messages')
    .select('id, room_id, sender_id, message_text, media_url, is_read, created_at')
    .in('room_id', roomIds)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return (data ?? []) as SocialMessage[];
}

export async function getMessagesForRooms(roomIds: string[]): Promise<SocialMessage[]> {
  if (roomIds.length === 0) return [];
  const { data, error } = await getSupabaseClient()
    .from('messages')
    .select('id, room_id, sender_id, message_text, media_url, is_read, created_at')
    .in('room_id', roomIds)
    .order('created_at');
  if (error) throw error;
  return (data ?? []) as SocialMessage[];
}

export async function getRoomMessages(roomId: string): Promise<SocialMessage[]> {
  const { data, error } = await getSupabaseClient()
    .from('messages')
    .select('id, room_id, sender_id, message_text, media_url, is_read, created_at')
    .eq('room_id', roomId)
    .order('created_at')
    .limit(500);
  if (error) throw error;
  return (data ?? []) as SocialMessage[];
}

export async function sendMessage(
  roomId: string,
  senderId: string,
  text: string,
  mediaUrl?: string | null,
): Promise<SocialMessage> {
  const { data, error } = await getSupabaseClient()
    .from('messages')
    .insert({
      room_id: roomId,
      sender_id: senderId,
      message_text: text.trim(),
      media_url: mediaUrl || null,
      is_read: false,
    })
    .select()
    .single();
  if (error) throw error;
  return data as SocialMessage;
}

export async function deleteChatMessage(messageId: string): Promise<void> {
  const { error } = await getSupabaseClient().from('messages').delete().eq('id', messageId);
  if (error) throw error;
}

export function isChatImageMedia(mediaUrl?: string | null): boolean {
  return Boolean(mediaUrl && mediaUrl.startsWith(IMG_MEDIA_PREFIX));
}

export function stripImageMediaPrefix(mediaUrl: string): string {
  return mediaUrl.startsWith(IMG_MEDIA_PREFIX)
    ? mediaUrl.slice(IMG_MEDIA_PREFIX.length)
    : mediaUrl;
}

export async function uploadChatImage(
  roomId: string,
  fileUri: string,
  mimeType = 'image/jpeg',
): Promise<string> {
  const bytes = await readBinaryUri(fileUri);
  const ext = extensionForMime(mimeType, fileUri);
  const path = `${roomId}/${Date.now()}_${Math.random().toString(36).slice(2, 10)}.${ext}`;
  const { error } = await getSupabaseClient()
    .storage
    .from(IMAGE_BUCKET)
    .upload(path, bytes, { contentType: mimeType || 'image/jpeg' });
  if (error) throw error;
  return `${IMG_MEDIA_PREFIX}${path}`;
}

export async function getChatImageUrl(mediaUrl: string): Promise<string> {
  const { data, error } = await getSupabaseClient()
    .storage
    .from(IMAGE_BUCKET)
    .createSignedUrl(stripImageMediaPrefix(mediaUrl), 3600);
  if (error || !data?.signedUrl) throw error || new Error('No signed URL');
  return data.signedUrl;
}

export async function getChatAudioUrl(path: string): Promise<string> {
  const { data, error } = await getSupabaseClient()
    .storage
    .from(AUDIO_BUCKET)
    .createSignedUrl(path, 3600);
  if (error || !data?.signedUrl) throw error || new Error('No signed URL');
  return data.signedUrl;
}

export async function markRoomRead(roomId: string, userId: string): Promise<void> {
  const { error } = await getSupabaseClient()
    .from('messages')
    .update({ is_read: true })
    .eq('room_id', roomId)
    .neq('sender_id', userId);
  if (error) throw error;
}

/** Live inserts for one room. Returns the channel (call `.unsubscribe()`). */
export function subscribeToRoomMessages(roomId: string, onInsert: (message: SocialMessage) => void) {
  return getSupabaseClient()
    .channel(uniqueChannelName(`room-${roomId}`))
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages', filter: `room_id=eq.${roomId}` },
      (payload) => onInsert(payload.new as SocialMessage),
    )
    .subscribe();
}

export function subscribeToMessages(onInsert: (message: SocialMessage) => void) {
  return getSupabaseClient()
    .channel(uniqueChannelName('chat-messages-feed'))
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'messages' },
      (payload) => onInsert(payload.new as SocialMessage),
    )
    .subscribe();
}

export function subscribeToMyChatRooms(userId: string, onEvent: () => void) {
  return getSupabaseClient()
    .channel(uniqueChannelName(`my-rooms-${userId}`))
    .on(
      'postgres_changes',
      { event: 'INSERT', schema: 'public', table: 'chat_participants', filter: `user_id=eq.${userId}` },
      () => onEvent(),
    )
    .on(
      'postgres_changes',
      { event: 'DELETE', schema: 'public', table: 'chat_participants', filter: `user_id=eq.${userId}` },
      () => onEvent(),
    )
    .subscribe();
}

// ─── Staff (teacher / admin) read helpers under RLS ───────────────────────────

export interface StaffProjectItem {
  id: string;
  title: string;
  description: string;
  status: string;
  submitted_at: string | null;
  student_name: string;
}

export async function getTeacherEvaluationQueue(teacherId: string): Promise<StaffProjectItem[]> {
  const { data, error } = await getSupabaseClient()
    .from('projects')
    .select(
      'id, title, description, status, submitted_at, student:profiles!projects_student_id_fkey(display_name)',
    )
    .or(`evaluator_id.eq.${teacherId},evaluator_id.is.null`)
    .not('status', 'in', '("draft","rejected")')
    .is('evaluated_at', null)
    .order('submitted_at', { ascending: true })
    .limit(40);
  if (error) throw error;

  return ((data ?? []) as Record<string, unknown>[]).map((row) => {
    const student = row.student as { display_name?: string | null } | null;
    return {
      id: String(row.id ?? ''),
      title: String(row.title ?? ''),
      description: String(row.description ?? ''),
      status: String(row.status ?? ''),
      submitted_at: typeof row.submitted_at === 'string' ? row.submitted_at : null,
      student_name: student?.display_name || 'Student',
    };
  });
}

export async function getOpenReportsCount(): Promise<number> {
  const { count, error } = await getSupabaseClient()
    .from('reports')
    .select('id', { count: 'exact', head: true })
    .in('status', ['pending', 'under_review']);
  if (error) throw error;
  return count ?? 0;
}
