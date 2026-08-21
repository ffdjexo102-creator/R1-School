// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup } from '@testing-library/react';
import CommentThread from './CommentThread';
import type { FlatComment } from '@/lib/community/types';

vi.mock('@/lib/community/api', () => ({
  addComment: vi.fn(async () => undefined),
  editComment: vi.fn(async () => undefined),
  deleteComment: vi.fn(async () => undefined),
  toggleCommentReaction: vi.fn(async () => true),
}));

afterEach(() => cleanup());

const base = {
  post_id: 'p1',
  author_avatar: null,
  likes_count: 0,
  liked_by_me: false,
};

const comments: FlatComment[] = [
  {
    ...base,
    id: 'c1',
    author_id: 'author-a',
    author_name: 'Ada Lovelace',
    author_role: 'student',
    content: 'Top-level question about the proof.',
    parent_id: null,
    created_at: new Date('2026-08-21T10:00:00Z').toISOString(),
  },
  {
    ...base,
    id: 'r1',
    author_id: 'teacher-t',
    author_name: 'Dr. Hilbert',
    author_role: 'teacher',
    content: 'Consider induction on n.',
    parent_id: 'c1',
    created_at: new Date('2026-08-21T10:05:00Z').toISOString(),
  },
];

describe('CommentThread', () => {
  it('renders top-level comments and nests replies one level deep', () => {
    const { container } = render(
      <CommentThread postId="p1" viewerId="me" viewerRoles={['student']} comments={comments} loading={false} error="" onReload={() => {}} />,
    );
    expect(screen.getByText('Ada Lovelace')).toBeTruthy();
    expect(screen.getByText('Dr. Hilbert')).toBeTruthy();
    // Reply is visually nested under its parent (single nesting level).
    const nested = container.querySelectorAll('ul ul li article');
    expect(nested.length).toBe(1);
  });

  it('a student sees edit/delete only on their own comment, report only on others', () => {
    render(
      <CommentThread postId="p1" viewerId="author-a" viewerRoles={['student']} comments={comments} loading={false} error="" onReload={() => {}} />,
    );
    // Exactly one Edit and one Delete: ownership did not leak to others.
    expect(screen.getAllByText('Edit')).toHaveLength(1);
    expect(screen.getAllByText('Delete')).toHaveLength(1);
    expect(screen.getAllByText('Report')).toHaveLength(1); // only the other author's comment
  });

  it('shows restrained Faculty attribution for staff authors (no giant badges)', () => {
    const { container } = render(
      <CommentThread postId="p1" viewerId="x" viewerRoles={[]} comments={comments} loading={false} error="" onReload={() => {}} />,
    );
    expect(screen.getByText('Faculty')).toBeTruthy();
    // Restrained: small text, not a huge banner.
    const el = screen.getByText('Faculty');
    expect(el.className).toMatch(/text-\[9px\]/);
    void container;
  });

  it('empty state is honest', () => {
    render(
      <CommentThread postId="p1" viewerId="x" viewerRoles={[]} comments={[]} loading={false} error="" onReload={() => {}} />,
    );
    expect(screen.getByText(/No comments yet/i)).toBeTruthy();
  });
});
