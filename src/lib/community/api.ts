'use client';

import { getSupabase } from '@/lib/supabase/social';
import type { NewPostInput, FlatComment, PostType, ReferenceItem } from './types';

// ─── Row types ────────────────────────────────────────────────────────────────

export interface AcademicPostRow {
  id: string;
  author_id: string;
  author_name?: string;
  author_avatar?: string | null;
  author_role?: string[] | null;
  content: string;
  media_urls?: string[] | null;
  post_type: PostType;
  title: string | null;
  abstract: string | null;
  subject: string | null;
  faculty: string | null;
  topic: string | null;
  level: string | null;
  keywords: string[] | null;
  authors_list: string[] | null;
  references_list: ReferenceItem[] | null;
  attachment_url: string | null;
  is_pinned: boolean;
  is_hidden?: boolean;
  likes_count: number;
  helpful_count: number;
  comments_count: number;
  created_at: string;
  updated_at?: string | null;
  liked_by_me: boolean;
  helpful_by_me: boolean;
  saved_by_me: boolean;
}

export interface CommunityNotification {
  id: string;
  title: string;
  body: string;
  type: string;
  data: {
    post_id?: string;
    comment_id?: string;
    room_id?: string;
    course_id?: string;
    lesson_id?: string;
    presentation_id?: string;
    url?: string;
    report_id?: string;
    status?: string;
  };
  is_read: boolean;
  created_at: string;
}

export interface ReportRow {
  id: string;
  reporter_id: string;
  reporter_name?: string | null;
  target_type: string;
  target_id: string;
  reason: string;
  status: 'pending' | 'under_review' | 'resolved' | 'dismissed';
  admin_note: string | null;
  resolved_at: string | null;
  created_at: string;
}

export interface ReportTargetPreview {
  kind: 'post' | 'comment';
  id: string;
  excerpt: string;
  author_name?: string | null;
  post_id?: string;
  is_hidden?: boolean;
  missing?: boolean;
}

const POST_SELECT = `
  id, author_id, content, media_urls, post_type, title, abstract, subject,
  faculty, topic, level, keywords, authors_list, references_list,
  attachment_url, is_pinned, is_hidden, likes_count, helpful_count,
  comments_count, created_at, updated_at,
  author:profiles(display_name, avatar_url),
  viewer_reactions:likes(user_id, kind)
`;

type RawPostRow = {
  id: string;
  author_id: string;
  content: string;
  media_urls: string[] | null;
  post_type: PostType;
  title: string | null;
  abstract: string | null;
  subject: string | null;
  faculty: string | null;
  topic: string | null;
  level: string | null;
  keywords: string[] | null;
  authors_list: string[] | null;
  references_list: ReferenceItem[] | null;
  attachment_url: string | null;
  is_pinned: boolean;
  is_hidden: boolean | null;
  likes_count: number;
  helpful_count: number;
  comments_count: number;
  created_at: string;
  updated_at: string | null;
  author: { display_name: string; avatar_url: string } | null;
  viewer_reactions: Array<{ user_id: string; kind: string }> | null;
};

/**
 * The caller's bookmarked post ids. `bookmarks.target_id` carries no FK to
 * community_posts (polymorphic target), so PostgREST cannot embed it —
 * saved state is resolved with this separate owner-scoped read instead.
 */
async function getMySavedPostIds(userId: string): Promise<Set<string>> {
  if (!userId) return new Set();
  const { data, error } = await getSupabase()
    .from('bookmarks')
    .select('target_id')
    .eq('user_id', userId)
    .eq('target_type', 'post');
  if (error) throw error;
  return new Set(((data || []) as Array<{ target_id: string }>).map((r) => r.target_id));
}

function mapPost(row: RawPostRow, viewerReactions: Array<{ user_id: string; kind: string }> | null, savedIds: Set<string>): AcademicPostRow {
  const reactions = viewerReactions || [];
  return {
    ...row,
    is_hidden: !!row.is_hidden,
    author_name: row.author?.display_name || 'Unknown',
    author_avatar: row.author?.avatar_url || null,
    liked_by_me: reactions.some((r) => r.kind === 'like'),
    helpful_by_me: reactions.some((r) => r.kind === 'helpful'),
    saved_by_me: savedIds.has(row.id),
    references_list: Array.isArray(row.references_list) ? row.references_list : [],
  };
}

// ─── Feed / discovery ─────────────────────────────────────────────────────────

export interface FeedQuery {
  viewerId: string;
  postType?: PostType | 'all';
  query?: string;
  subject?: string;
  authorId?: string;
  savedOnly?: boolean;
  limit?: number;
  offset?: number;
}

/** Paginated academic feed. Pinned first, newest first — never engagement-ranked. */
export async function getAcademicFeed(opts: FeedQuery): Promise<AcademicPostRow[]> {
  const sb = getSupabase();
  const limit = Math.min(Math.max(opts.limit ?? 10, 1), 50);
  const offset = Math.max(opts.offset ?? 0, 0);

  let req = sb
    .from('community_posts')
    .select(POST_SELECT)
    .order('is_pinned', { ascending: false })
    .order('created_at', { ascending: false })
    .range(offset, offset + limit - 1);

  if (opts.postType && opts.postType !== 'all') req = req.eq('post_type', opts.postType);
  if (opts.subject) req = req.eq('subject', opts.subject);
  if (opts.authorId) req = req.eq('author_id', opts.authorId);

  const [savedIds] = await Promise.all([getMySavedPostIds(opts.viewerId)]);

  if (opts.savedOnly) {
    // Owner-scoped bookmarks resolved above; intersect via id filter.
    const ids = Array.from(savedIds).slice(0, 200);
    if (ids.length === 0) return [];
    req = req.in('id', ids);
  }

  const safeQ = (opts.query || '').replace(/[%_,()]/g, ' ').trim();
  if (safeQ.length >= 2) {
    req = req.or(`title.ilike.%${safeQ}%,content.ilike.%${safeQ}%`);
  }

  const { data, error } = await req;
  if (error) throw error;
  return ((data || []) as unknown as RawPostRow[]).map((r) =>
    mapPost(r, r.viewer_reactions, savedIds),
  );
}

export async function getPostById(postId: string, viewerId: string): Promise<AcademicPostRow | null> {
  const sb = getSupabase();
  const [result, savedIds] = await Promise.all([
    sb.from('community_posts').select(POST_SELECT).eq('id', postId).maybeSingle(),
    getMySavedPostIds(viewerId),
  ]);
  if (result.error) throw result.error;
  if (!result.data) return null;
  return mapPost(result.data as unknown as RawPostRow, (result.data as unknown as RawPostRow).viewer_reactions, savedIds);
}

/** Distinct subjects seen in the community (for the filter dropdown). */
export async function getCommunitySubjects(): Promise<string[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('community_posts')
    .select('subject')
    .not('subject', 'is', null)
    .order('subject', { ascending: true })
    .limit(400);
  if (error) throw error;
  return Array.from(new Set(((data || []) as Array<{ subject: string | null}>).map((r) => r.subject!).filter(Boolean)));
}

// ─── Publishing ───────────────────────────────────────────────────────────────

export async function createAcademicPost(authorId: string, input: NewPostInput): Promise<string> {
  const sb = getSupabase();
  const base = {
    author_id: authorId,
    content: input.content.trim(),
    post_type: input.postType,
    title: ('title' in input && input.title) || null,
    subject: ('subject' in input && input.subject) || null,
    topic: ('topic' in input && input.topic) || null,
  };
  const payload =
    input.postType === 'paper'
      ? {
          ...base,
          title: input.title,
          abstract: input.abstract,
          faculty: input.faculty || null,
          level: input.level || null,
          keywords: input.keywords,
          authors_list: input.authorsList?.length ? input.authorsList : null,
          references_list: input.referencesList?.length
            ? input.referencesList.filter((r) => r.title)
            : null,
          attachment_url: input.attachmentUrl || null,
        }
      : base;

  const { data, error } = await sb.from('community_posts').insert(payload).select('id').single();
  if (error) throw error;
  return data.id as string;
}

/** Edit own post body (papers may also fix their metadata). */
export async function updateAcademicPost(
  postId: string,
  patch: Partial<Pick<AcademicPostRow, 'content' | 'title' | 'abstract' | 'keywords' | 'references_list' | 'media_urls'>>,
): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb.from('community_posts').update(patch).eq('id', postId);
  if (error) throw error;
}

export async function deleteAcademicPost(postId: string): Promise<void> {
  const { error } = await getSupabase().from('community_posts').delete().eq('id', postId);
  if (error) throw error;
}

// ─── Reactions ────────────────────────────────────────────────────────────────

export async function togglePostReaction(postId: string, kind: 'like' | 'helpful'): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('toggle_like_post', { p_post_id: postId, p_kind: kind });
  if (error) throw error;
  return !!data;
}

export async function toggleCommentReaction(commentId: string, kind: 'like' | 'helpful'): Promise<boolean> {
  const { data, error } = await getSupabase().rpc('toggle_like_comment', { p_comment_id: commentId, p_kind: kind });
  if (error) throw error;
  return !!data;
}

// ─── Comments ─────────────────────────────────────────────────────────────────

/**
 * Role attribution embeds through the author profile (`comments.author_id →
 * profiles.id ← user_roles.user_id`) because PostgREST has no FK path from
 * `comments` directly to `user_roles` — a top-level `user_roles(...)` embed
 * fails with PGRST200 (HTTP 400).
 */
const COMMENT_SELECT = `
  id, post_id, author_id, content, parent_id, likes_count, created_at, updated_at,
  author:profiles(display_name, avatar_url, commenter_roles:user_roles(roles(name))),
  user_reactions:likes(user_id, kind)
`;

type CommentRoleLink = { roles: { name: string } | Array<{ name: string }> };

export async function getPostComments(postId: string, viewerId: string): Promise<FlatComment[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('comments')
    .select(COMMENT_SELECT)
    .filter('user_reactions.user_id', 'eq', viewerId)
    .eq('post_id', postId)
    .order('created_at', { ascending: true })
    .limit(300);
  if (error) throw error;

  return ((data || []) as unknown as Array<Record<string, unknown>>).map((row) => {
    const reactions = (row.user_reactions as Array<{ kind: string }> | null) || [];
    const author = row.author as
      | { display_name: string; avatar_url: string; commenter_roles?: CommentRoleLink[] | null }
      | null;
    const roleLinks = author?.commenter_roles || [];
    const roleNames = roleLinks.flatMap((l) =>
      Array.isArray(l.roles) ? l.roles.map((r) => r.name) : l.roles ? [l.roles.name] : [],
    );
    return {
      id: row.id as string,
      post_id: row.post_id as string,
      author_id: row.author_id as string,
      author_name: author?.display_name || 'Unknown',
      author_avatar: author?.avatar_url || null,
      author_role: roleNames[0] ?? null,
      content: row.content as string,
      parent_id: (row.parent_id as string | null) ?? null,
      likes_count: (row.likes_count as number) ?? 0,
      liked_by_me: reactions.some((r) => r.kind === 'like'),
      created_at: row.created_at as string,
      updated_at: (row.updated_at as string | null) ?? null,
    };
  });
}

export async function addComment(
  authorId: string,
  postId: string,
  content: string,
  parentId?: string | null,
): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb.from('comments').insert({
    author_id: authorId,
    post_id: postId,
    content: content.trim(),
    parent_id: parentId || null,
  });
  if (error) throw error;
}

export async function editComment(commentId: string, content: string): Promise<void> {
  const sb = getSupabase();
  const { error } = await sb
    .from('comments')
    .update({ content: content.trim(), updated_at: new Date().toISOString() })
    .eq('id', commentId);
  if (error) throw error;
}

export async function deleteComment(commentId: string): Promise<void> {
  const { error } = await getSupabase().from('comments').delete().eq('id', commentId);
  if (error) throw error;
}

// ─── Saved (bookmarks) ────────────────────────────────────────────────────────

export async function toggleSavedPost(userId: string, postId: string): Promise<boolean> {
  const sb = getSupabase();
  const { data: existing } = await sb
    .from('bookmarks')
    .select('id')
    .eq('user_id', userId)
    .eq('target_type', 'post')
    .eq('target_id', postId)
    .maybeSingle();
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

// ─── Reports ──────────────────────────────────────────────────────────────────

export async function fileReport(
  reporterId: string,
  targetType: 'post' | 'comment',
  targetId: string,
  reason: string,
): Promise<void> {
  const { error } = await getSupabase().from('reports').insert({
    reporter_id: reporterId,
    target_type: targetType,
    target_id: targetId,
    reason: reason.trim(),
  });
  if (error) throw error;
}

const REPORT_SELECT = 'id, reporter_id, target_type, target_id, reason, status, admin_note, resolved_at, created_at';

export async function getAllReports(): Promise<ReportRow[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('reports')
    .select(`${REPORT_SELECT}, reporter:profiles!reports_reporter_id_fkey(display_name)`)
    .order('created_at', { ascending: false })
    .limit(200);
  if (error) throw error;
  return ((data || []) as Array<Record<string, unknown>>).map((r) => ({
    ...(r as unknown as ReportRow),
    reporter_name: (r.reporter as { display_name: string } | null)?.display_name || null,
  }));
}

/** Content previews for a batch of reported posts/comments (two round trips). */
export async function getReportTargetPreviews(reports: ReportRow[]): Promise<Map<string, ReportTargetPreview>> {
  const map = new Map<string, ReportTargetPreview>();
  const postIds = reports.filter((r) => r.target_type === 'post').map((r) => r.target_id);
  const commentIds = reports.filter((r) => r.target_type === 'comment').map((r) => r.target_id);

  if (postIds.length > 0) {
    const { data } = await getSupabase()
      .from('community_posts')
      .select('id, title, content, is_hidden, author:profiles(display_name)')
      .in('id', postIds);
    ((data || []) as Array<Record<string, unknown>>).forEach((p) => {
      const author = p.author as { display_name: string } | null;
      map.set(p.id as string, {
        kind: 'post',
        id: p.id as string,
        excerpt: ((p.title as string) || (p.content as string) || '').slice(0, 220),
        author_name: author?.display_name || null,
        is_hidden: !!(p.is_hidden as boolean),
      });
    });
  }
  if (commentIds.length > 0) {
    const { data } = await getSupabase()
      .from('comments')
      .select('id, post_id, content, is_hidden, author:profiles(display_name)')
      .in('id', commentIds);
    ((data || []) as Array<Record<string, unknown>>).forEach((c) => {
      const author = c.author as { display_name: string } | null;
      map.set(c.id as string, {
        kind: 'comment',
        id: c.id as string,
        excerpt: (c.content as string).slice(0, 220),
        author_name: author?.display_name || null,
        post_id: c.post_id as string,
        is_hidden: !!(c.is_hidden as boolean),
      });
    });
  }
  reports.forEach((r) => {
    if (!map.has(r.target_id)) {
      map.set(r.target_id, { kind: r.target_type === 'comment' ? 'comment' : 'post', id: r.target_id, excerpt: '', missing: true });
    }
  });
  return map;
}

// ─── Notifications ────────────────────────────────────────────────────────────

export async function getMyNotifications(userId: string, limit = 30): Promise<CommunityNotification[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('notifications')
    .select('id, title, body, type, data, is_read, created_at')
    .eq('user_id', userId)
    .order('created_at', { ascending: false })
    .limit(limit);
  if (error) throw error;
  return ((data || []) as Array<Record<string, unknown>>).map((n) => ({
    id: n.id as string,
    title: n.title as string,
    body: n.body as string,
    type: n.type as string,
    data: (n.data as CommunityNotification['data']) || {},
    is_read: !!n.is_read,
    created_at: n.created_at as string,
  }));
}

export async function markNotificationRead(id: string): Promise<void> {
  const { error } = await getSupabase().from('notifications').update({ is_read: true }).eq('id', id);
  if (error) throw error;
}

export async function markAllNotificationsRead(userId: string): Promise<void> {
  const { error } = await getSupabase()
    .from('notifications')
    .update({ is_read: true })
    .eq('user_id', userId)
    .eq('is_read', false);
  if (error) throw error;
}

export function subscribeToMyNotifications(
  userId: string,
  onEvent: () => void,
): { unsubscribe: () => Promise<'ok' | 'timed out' | 'closed'> } {
  return getSupabase()
    .channel(`my-notifications-${userId}`)
    .on(
      'postgres_changes',
      { event: '*', schema: 'public', table: 'notifications', filter: `user_id=eq.${userId}` },
      onEvent,
    )
    .subscribe() as unknown as { unsubscribe: () => Promise<'ok' | 'timed out' | 'closed'> };
}

// ─── Staff actions (server re-checks roles inside the RPCs) ───────────────────

export async function setPostPinned(postId: string, pinned: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_post_pinned', { p_post_id: postId, p_pinned: pinned });
  if (error) throw error;
}

export async function setPostHidden(postId: string, hidden: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_post_hidden', { p_post_id: postId, p_hidden: hidden });
  if (error) throw error;
}

export async function setCommentHidden(commentId: string, hidden: boolean): Promise<void> {
  const { error } = await getSupabase().rpc('set_comment_hidden', { p_comment_id: commentId, p_hidden: hidden });
  if (error) throw error;
}

export async function resolveReportAsAdmin(reportId: string, status: 'under_review' | 'resolved' | 'dismissed', note = ''): Promise<void> {
  const { error } = await getSupabase().rpc('resolve_report', { p_report_id: reportId, p_status: status, p_note: note });
  if (error) throw error;
}

/** Open (pending or under-review) report count for dashboard summaries. */
export async function getOpenReportsCount(): Promise<number> {
  const { count, error } = await getSupabase()
    .from('reports')
    .select('*', { count: 'exact', head: true })
    .in('status', ['pending', 'under_review']);
  if (error) throw error;
  return count ?? 0;
}

// ─── Teacher analytics (real data only — honest empty states elsewhere) ───────

export interface TeacherCommunityStats {
  questionsTotal: number;
  questionsUnanswered: number;
  papersCount: number;
  projectsCount: number;
  discussionsCount: number;
  tutorialsCount: number;
  activeAuthors7d: number;
  popularSubjects: Array<{ subject: string; count: number }>;
}

export async function getTeacherCommunityStats(): Promise<TeacherCommunityStats> {
  const sb = getSupabase();
  const headCount = async (build: (q: any) => any): Promise<number> => {
    const { count, error } = await build(
      sb.from('community_posts').select('*', { count: 'exact', head: true }),
    );
    if (error) throw error;
    return count ?? 0;
  };

  const weekAgo = new Date(Date.now() - 7 * 24 * 3600 * 1000).toISOString();

  const [questionsTotal, questionsUnanswered, papersCount, projectsCount, discussionsCount, tutorialsCount] =
    await Promise.all([
      headCount((q) => q.eq('post_type', 'question')),
      headCount((q) => q.eq('post_type', 'question').eq('comments_count', 0)),
      headCount((q) => q.eq('post_type', 'paper')),
      headCount((q) => q.eq('post_type', 'project')),
      headCount((q) => q.eq('post_type', 'discussion')),
      headCount((q) => q.eq('post_type', 'tutorial')),
    ]);

  const { data: recentAuthors, error: authErr } = await sb
    .from('community_posts')
    .select('author_id, subject, created_at')
    .gte('created_at', weekAgo)
    .limit(500);
  if (authErr) throw authErr;

  const authors = new Set<string>();
  const subjectCounts = new Map<string, number>();
  ((recentAuthors || []) as Array<{ author_id: string; subject: string | null }>).forEach((r) => {
    authors.add(r.author_id);
    if (r.subject) subjectCounts.set(r.subject, (subjectCounts.get(r.subject) ?? 0) + 1);
  });

  return {
    questionsTotal,
    questionsUnanswered,
    papersCount,
    projectsCount,
    discussionsCount,
    tutorialsCount,
    activeAuthors7d: authors.size,
    popularSubjects: Array.from(subjectCounts.entries())
      .map(([subject, count]) => ({ subject, count }))
      .sort((a, b) => b.count - a.count)
      .slice(0, 5),
  };
}

/** Open student questions (newest first) for the teacher response view. */
export async function getUnansweredQuestions(limit = 20): Promise<AcademicPostRow[]> {
  const sb = getSupabase();
  const { data, error } = await sb
    .from('community_posts')
    .select(POST_SELECT)
    .eq('post_type', 'question')
    .order('created_at', { ascending: false })
    .limit(limit * 2);
  if (error) throw error;
  return ((data || []) as unknown as RawPostRow[])
    .map((r) => mapPost(r, r.viewer_reactions, new Set()))
    .filter((p) => p.comments_count === 0)
    .slice(0, limit);
}
