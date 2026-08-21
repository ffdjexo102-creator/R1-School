import { describe, expect, it } from 'vitest';
import {
  POST_TYPES,
  STUDENT_POST_TYPES,
  validatePostInput,
  isAdminRole,
  isTeacherRole,
  canModerate,
  canPin,
  canPublishAnnouncements,
  canResolveReports,
  buildCommentTree,
  sortFeed,
  filterFeedByType,
  searchFeed,
  pageOf,
  type FlatComment,
  type FeedItem,
} from './types';

// ─── Permission matrix ────────────────────────────────────────────────────────

describe('community permission helpers', () => {
  it('a student must NOT gain teacher/admin actions', () => {
    const student = ['student'];
    expect(isTeacherRole(student)).toBe(false);
    expect(isAdminRole(student)).toBe(false);
    expect(canModerate(student)).toBe(false);
    expect(canPin(student)).toBe(false);
    expect(canPublishAnnouncements(student)).toBe(false);
    // The critical separation: students never resolve reports.
    expect(canResolveReports(student)).toBe(false);
  });

  it('a teacher must NOT gain admin-only actions', () => {
    const teacher = ['teacher'];
    expect(isTeacherRole(teacher)).toBe(true);
    expect(canModerate(teacher)).toBe(true);
    expect(canPin(teacher)).toBe(true);
    expect(canPublishAnnouncements(teacher)).toBe(true);
    // Admin-only:
    expect(isAdminRole(teacher)).toBe(false);
    expect(canResolveReports(teacher)).toBe(false);
  });

  it('an admin has every action', () => {
    const admin = ['admin'];
    const superAdmin = ['super_admin'];
    for (const roles of [admin, superAdmin]) {
      expect(isAdminRole(roles)).toBe(true);
      expect(isTeacherRole(roles)).toBe(true);
      expect(canModerate(roles)).toBe(true);
      expect(canPin(roles)).toBe(true);
      expect(canResolveReports(roles)).toBe(true);
      expect(canPublishAnnouncements(roles)).toBe(true);
    }
  });

  it('empty/unknown roles grant nothing', () => {
    expect(canModerate([])).toBe(false);
    expect(canModerate(undefined)).toBe(false);
    expect(canModerate(['parent'])).toBe(false);
    expect(canResolveReports(['parent'])).toBe(false);
  });
});

// ─── Post validation ──────────────────────────────────────────────────────────

describe('post input validation', () => {
  const validPaper = {
    postType: 'paper',
    title: 'Spaced repetition in calculus education',
    abstract:
      'We examine the effect of spaced repetition on retention of calculus concepts among first-year undergraduates.',
    subject: 'Mathematics',
    keywords: ['education', 'memory'],
    content: '1. Introduction\n\n2. Method',
  };

  it('accepts a fully-formed scientific paper', () => {
    const [verdict] = validatePostInput(validPaper);
    expect(verdict.ok).toBe(true);
  });

  it('rejects papers with a missing abstract', () => {
    const [verdict, message] = validatePostInput({ ...validPaper, abstract: 'too short' });
    expect(verdict.ok).toBe(false);
    expect(message).toBeTruthy();
  });

  it('rejects papers without any keyword', () => {
    const [verdict] = validatePostInput({ ...validPaper, keywords: [] });
    expect(verdict.ok).toBe(false);
  });

  it('rejects papers with more than 12 keywords', () => {
    const keywords = Array.from({ length: 13 }, (_, i) => `kw${i}`);
    const [verdict] = validatePostInput({ ...validPaper, keywords });
    expect(verdict.ok).toBe(false);
  });

  it('rejects references that are not http(s) URLs', () => {
    const [verdict] = validatePostInput({
      ...validPaper,
      referencesList: [{ title: 'Doe 2020', url: 'javascript:alert(1)' }],
    });
    expect(verdict.ok).toBe(false);
  });

  it('normalizes whitespace and trims fields', () => {
    const [verdict, error] = validatePostInput({
      postType: 'discussion',
      content: '  Hello community  ',
      subject: ' Physics ',
    });
    expect(verdict.ok).toBe(true);
    if (verdict.ok) {
      expect(verdict.data.content).toBe('Hello community');
      expect(verdict.data.postType).not.toBe('announcement');
    }
    void error;
  });

  it('students cannot publish announcements through the validator path', () => {
    // The type list itself excludes announcements from student choices;
    // the DB policy remains the hard enforcement layer.
    expect(STUDENT_POST_TYPES).not.toContain('announcement');
    expect([...POST_TYPES]).toContain('announcement');
  });

  it('rejects empty content', () => {
    const [verdict] = validatePostInput({ postType: 'question', title: 'A clear question?', content: '   ' });
    expect(verdict.ok).toBe(false);
  });
});

// ─── Comment threading ────────────────────────────────────────────────────────

function comment(partial: Partial<FlatComment> & { id: string }): FlatComment {
  return {
    post_id: 'p1',
    author_id: 'u1',
    author_name: 'User',
    content: 'text',
    parent_id: null,
    likes_count: 0,
    liked_by_me: false,
    created_at: '2026-08-21T10:00:00Z',
    ...partial,
  };
}

describe('buildCommentTree (depth-limited threading)', () => {
  it('groups replies under their top-level parent in chronological order', () => {
    const rows: FlatComment[] = [
      comment({ id: 'c2', created_at: '2026-08-21T10:02:00Z' }),
      comment({ id: 'r1', parent_id: 'c2', created_at: '2026-08-21T10:03:00Z' }),
      comment({ id: 'c1', created_at: '2026-08-21T10:01:00Z' }),
    ];
    const tree = buildCommentTree(rows);
    expect(tree.map((n) => n.id)).toEqual(['c1', 'c2']);
    expect(tree[1].replies.map((r) => r.id)).toEqual(['r1']);
  });

  it('collapses deeper nesting onto the top-level thread (depth limit 2)', () => {
    const rows: FlatComment[] = [
      comment({ id: 'a' }),
      comment({ id: 'b', parent_id: 'a' }),
      comment({ id: 'c', parent_id: 'b' }),
      comment({ id: 'd', parent_id: 'c' }),
    ];
    const tree = buildCommentTree(rows);
    expect(tree).toHaveLength(1);
    expect(tree[0].id).toBe('a');
    // Every reply-of-reply collapses into the single visible reply level.
    expect(tree[0].replies.map((r) => r.id).sort()).toEqual(['b', 'c', 'd']);
    expect(tree[0].replies.every((r) => r.replies.length === 0)).toBe(true);
  });

  it('reattaches replies whose parent was deleted to a visible ancestor', () => {
    const rows: FlatComment[] = [
      comment({ id: 'root' }),
      comment({ id: 'ghost-reply', parent_id: 'missing-parent' }),
      comment({ id: 'nested', parent_id: 'ghost-reply' }),
    ];
    const tree = buildCommentTree(rows);
    const ids = tree.map((n) => n.id);
    expect(ids).toContain('root');
    expect(ids).toContain('ghost-reply');
    // Nothing is dropped.
    expect(tree.flatMap((n) => [n.id, ...n.replies.map((r) => r.id)])).toHaveLength(3);
  });
});

// ─── Feed utilities ───────────────────────────────────────────────────────────

const feedRow = (over: Partial<FeedItem> & { id: string }): FeedItem => ({
  post_type: 'discussion',
  content: 'body',
  created_at: '2026-08-20T00:00:00Z',
  ...over,
});

describe('feed ordering / filtering / search / pagination', () => {
  it('sorts pinned first then by recency — never by engagement', () => {
    const items: FeedItem[] = [
      feedRow({ id: 'old-pinned', created_at: '2026-08-18T00:00:00Z', is_pinned: true }),
      feedRow({ id: 'newest', created_at: '2026-08-21T12:00:00Z' }),
      feedRow({ id: 'middle', created_at: '2026-08-19T00:00:00Z' }),
    ];
    expect(sortFeed(items).map((i) => i.id)).toEqual(['old-pinned', 'newest', 'middle']);
  });

  it('filters by post type', () => {
    const items: FeedItem[] = [
      feedRow({ id: 'q', post_type: 'question' }),
      feedRow({ id: 'p', post_type: 'paper' }),
    ];
    expect(filterFeedByType(items, 'paper')).toHaveLength(1);
    expect(filterFeedByType(items, 'all')).toHaveLength(2);
  });

  it('searches titles, content, authors, subjects and keywords across terms', () => {
    const items: FeedItem[] = [
      feedRow({ id: 'hit', title: 'Fourier analysis', content: 'signals', keywords: ['math'], author_name: 'Ada' }),
      feedRow({ id: 'miss', title: 'Photosynthesis', content: 'plants', keywords: [], author_name: 'Ben' }),
    ];
    expect(searchFeed(items, 'fourier').map((i) => i.id)).toEqual(['hit']);
    expect(searchFeed(items, 'ada math').map((i) => i.id)).toEqual(['hit']);
    expect(searchFeed(items, '')).toHaveLength(2);
  });

  it('pages deterministically', () => {
    const items: FeedItem[] = Array.from({ length: 25 }, (_, i) =>
      feedRow({ id: String(i), created_at: new Date(1700000000000 + i * 1000).toISOString() }),
    );
    const page1 = pageOf(items, 0, 10);
    const page2 = pageOf(items, 10, 10);
    expect(page1).toHaveLength(10);
    expect(page2).toHaveLength(10);
    expect(pageOf(items, 20, 10)).toHaveLength(5);
    expect(new Set([...page1, ...page2].map((i) => i.id)).size).toBe(20);
  });
});
