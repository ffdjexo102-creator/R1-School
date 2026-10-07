import { z } from 'zod';
import type { MessageKey } from '@/lib/i18n/provider';

// ─── Post types ───────────────────────────────────────────────────────────────

export const POST_TYPES = [
  'discussion',
  'question',
  'project',
  'paper',
  'tutorial',
  'study_note',
  'announcement',
] as const;

export type PostType = (typeof POST_TYPES)[number];

/**
 * Display names for each contribution type.
 *
 * `label` stays the English name (it is also persisted, and older rows were
 * written with it). `labelKey` is the catalogue key the UI now renders, so a
 * non-English interface shows the translated name while the stored/typed value
 * never changes underneath it.
 */
export const POST_TYPE_LABELS: Record<PostType, string> = {
  discussion: 'Discussion',
  question: 'Question',
  project: 'Project',
  paper: 'Scientific Paper',
  tutorial: 'Tutorial',
  study_note: 'Study Note',
  announcement: 'Announcement',
};

export const POST_TYPE_LABEL_KEYS: Record<PostType, MessageKey> = {
  discussion: 'community.type.discussion',
  question: 'community.type.question',
  project: 'community.type.project',
  paper: 'community.type.paper',
  tutorial: 'community.type.tutorial',
  study_note: 'community.type.studyNote',
  announcement: 'community.type.announcement',
};

/** Types a regular student may publish (announcements are teacher/staff-only,
 *  enforced again by the INSERT RLS policy). */
export const STUDENT_POST_TYPES: PostType[] = [
  'discussion',
  'question',
  'project',
  'paper',
  'tutorial',
  'study_note',
];

/** Feed filter chips — "all" is virtual.
 *  `label` is the historical English name; `labelKey` drives the visible text. */
export const FEED_FILTERS: Array<{
  value: PostType | 'all';
  label: string;
  labelKey?: MessageKey;
}> = [
  { value: 'all', label: 'All', labelKey: 'community.filter.all' },
  { value: 'question', label: 'Questions', labelKey: 'community.filter.questions' },
  { value: 'discussion', label: 'Discussions', labelKey: 'community.filter.discussions' },
  { value: 'project', label: 'Projects', labelKey: 'community.filter.projects' },
  { value: 'paper', label: 'Papers', labelKey: 'community.filter.papers' },
  { value: 'tutorial', label: 'Tutorials', labelKey: 'community.filter.tutorials' },
];

// ─── Zod schemas ──────────────────────────────────────────────────────────────

const trimmed = (min: number, max: number) =>
  z
    .string()
    .transform((s) => s.trim())
    .refine((s) => s.length >= min && s.length <= max, {
      message: `Must be between ${min} and ${max} characters`,
    });

export const referenceSchema = z.object({
  title: trimmed(1, 300),
  url: z
    .string()
    .trim()
    .refine((s) => s === '' || /^https?:\/\//i.test(s), {
      message: 'References must be http(s) URLs',
    }),
});

export interface ReferenceItem {
  title: string;
  url: string;
}

export const basePostSchema = z.object({
  postType: z.enum(POST_TYPES),
  content: trimmed(1, 20000),
});

/** Scientific paper payload — the strictest academic format. */
export const paperPostSchema = basePostSchema.extend({
  postType: z.literal('paper'),
  title: trimmed(6, 300),
  abstract: trimmed(40, 4000),
  subject: trimmed(1, 150),
  faculty: trimmed(0, 150).optional().default(''),
  topic: trimmed(0, 150).optional().default(''),
  level: trimmed(0, 80).optional().default(''),
  keywords: z
    .array(trimmed(1, 60))
    .min(1, 'Papers need at least one keyword')
    .max(12),
  authorsList: z.array(trimmed(1, 120)).max(20).optional().default([]),
  referencesList: z.array(referenceSchema).max(50).optional().default([]),
  attachmentUrl: z.string().trim().max(2048).optional().default(''),
});

/** Everything else shares the light metadata shape. */
export const simplePostSchema = basePostSchema.extend({
  postType: z.enum(['discussion', 'question', 'project', 'tutorial', 'study_note', 'announcement']),
  title: trimmed(0, 300).optional().default(''),
  subject: trimmed(0, 150).optional().default(''),
  topic: trimmed(0, 150).optional().default(''),
});

export type PaperPostInput = z.infer<typeof paperPostSchema>;
export type SimplePostInput = z.infer<typeof simplePostSchema>;

export type NewPostInput =
  | ({ postType: 'paper' } & PaperPostInput)
  | ({ postType: Exclude<PostType, 'paper'> } & SimplePostInput);

/** Validate + normalize a composer submission. Returns [data, errorMessage]. */
export function validatePostInput(
  input: unknown,
): [{ ok: true; data: NewPostInput }, null] | [{ ok: false }, string] {
  const type = (input as { postType?: string })?.postType;
  if (type === 'paper') {
    const parsed = paperPostSchema.safeParse(input);
    if (!parsed.success) {
      return [{ ok: false }, parsed.error.issues[0]?.message || 'Invalid paper metadata'];
    }
    return [{ ok: true, data: parsed.data as NewPostInput }, null];
  }
  const parsed = simplePostSchema.safeParse(input);
  if (!parsed.success) {
    return [{ ok: false }, parsed.error.issues[0]?.message || 'Invalid post'];
  }
  return [{ ok: true, data: parsed.data as NewPostInput }, null];
}

export const commentSchema = z.object({
  content: trimmed(1, 4000),
});
export const reportSchema = z.object({
  reason: trimmed(8, 1000),
});

// ─── Roles / permissions (client mirror of the SQL helpers) ───────────────────

export type RoleName = 'student' | 'teacher' | 'admin' | 'parent' | 'super_admin';

export function hasRole(roles: string[] | undefined, ...allowed: RoleName[]): boolean {
  if (!roles || roles.length === 0) return false;
  return roles.some((r) => (allowed as string[]).includes(r));
}

export function isAdminRole(roles: string[] | undefined): boolean {
  return hasRole(roles, 'admin', 'super_admin');
}

export function isTeacherRole(roles: string[] | undefined): boolean {
  return hasRole(roles, 'teacher', 'admin', 'super_admin');
}

/** Hide/restore content + pin highlights. */
export function canModerate(roles: string[] | undefined): boolean {
  return isTeacherRole(roles);
}

/** Resolve/dismiss reports, review users — admins only, never teachers. */
export function canResolveReports(roles: string[] | undefined): boolean {
  return isAdminRole(roles);
}

export function canPin(roles: string[] | undefined): boolean {
  return isTeacherRole(roles);
}

export function canPublishAnnouncements(roles: string[] | undefined): boolean {
  return isTeacherRole(roles);
}

// ─── Comment threading (depth-limited) ────────────────────────────────────────

export interface FlatComment {
  id: string;
  post_id: string;
  author_id: string;
  author_name?: string;
  author_avatar?: string | null;
  author_role?: string | null;
  content: string;
  parent_id: string | null;
  likes_count: number;
  liked_by_me: boolean;
  created_at: string;
  updated_at?: string | null;
}

export interface ThreadedComment extends FlatComment {
  replies: ThreadedComment[];
}

/** Maximum nesting depth actually rendered (top-level + one reply level). */
export const MAX_COMMENT_DEPTH = 2;

/**
 * Groups flat DB rows into a depth-limited tree. Rows referencing a missing
 * or deeper-than-allowed parent are re-attached to the nearest visible
 * ancestor so nothing silently disappears.
 */
export function buildCommentTree(rows: FlatComment[]): ThreadedComment[] {
  const byId = new Map<string, ThreadedComment>();
  rows.forEach((r) => byId.set(r.id, { ...r, replies: [] }));

  const roots: ThreadedComment[] = [];
  byId.forEach((node) => {
    if (!node.parent_id || !byId.has(node.parent_id)) {
      roots.push(node);
      return;
    }
    const parent = byId.get(node.parent_id)!;
    // Depth limit: replies of replies collapse onto the top-level thread.
    if (parent.parent_id === null) {
      parent.replies.push(node);
    } else {
      let ancestor = byId.get(parent.parent_id!) ?? parent;
      while (ancestor.parent_id !== null && byId.has(ancestor.parent_id)) {
        ancestor = byId.get(ancestor.parent_id!)!;
      }
      ancestor.replies.push(node);
    }
  });

  const timeAsc = (a: FlatComment, b: FlatComment) => a.created_at.localeCompare(b.created_at);
  roots.sort(timeAsc);
  roots.forEach((r) => r.replies.sort(timeAsc));
  return roots;
}

// ─── Feed filtering / search / pagination (pure, testable) ────────────────────

export interface FeedItem {
  id: string;
  post_type: PostType;
  title?: string | null;
  content: string;
  subject?: string | null;
  keywords?: string[] | null;
  author_name?: string | null;
  created_at: string;
  is_pinned?: boolean;
}

/**
 * Academic feed ordering: pinned first, then newest. No engagement-based
 * ranking on purpose — the feed must stay scholarly, not addictive.
 */
export function sortFeed<T extends FeedItem>(items: T[]): T[] {
  return [...items].sort((a, b) => {
    const pa = a.is_pinned ? 1 : 0;
    const pb = b.is_pinned ? 1 : 0;
    if (pa !== pb) return pb - pa;
    return b.created_at.localeCompare(a.created_at);
  });
}

export function filterFeedByType<T extends FeedItem>(items: T[], type: PostType | 'all'): T[] {
  if (type === 'all') return items;
  return items.filter((i) => i.post_type === type);
}

export function searchFeed<T extends FeedItem>(items: T[], rawQuery: string): T[] {
  const q = rawQuery.trim().toLowerCase();
  if (!q) return items;
  const terms = q.split(/\s+/).slice(0, 6);
  return items.filter((item) => {
    const haystack = [
      item.title || '',
      item.content,
      item.author_name || '',
      item.subject || '',
      ...(item.keywords || []),
    ]
      .join(' ')
      .toLowerCase();
    return terms.every((t) => haystack.includes(t));
  });
}

export function pageOf<T>(items: T[], offset: number, limit: number): T[] {
  return items.slice(offset, offset + limit);
}
