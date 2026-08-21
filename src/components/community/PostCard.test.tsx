// @vitest-environment jsdom
import { describe, expect, it, vi, afterEach } from 'vitest';
import { render, screen, cleanup, fireEvent, waitFor } from '@testing-library/react';
import PostCard from './PostCard';
import type { AcademicPostRow } from '@/lib/community/api';

vi.mock('@/lib/supabase/social', () => ({
  getCachedCommunityImageUrl: vi.fn().mockResolvedValue('https://signed.example/x'),
}));

const apiMocks = vi.hoisted(() => ({
  togglePostReaction: vi.fn(async () => true),
  toggleSavedPost: vi.fn(async () => true),
  deleteAcademicPost: vi.fn(async () => undefined),
  setPostPinned: vi.fn(async () => undefined),
  setPostHidden: vi.fn(async () => undefined),
}));
vi.mock('@/lib/community/api', () => apiMocks);

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

const paper: AcademicPostRow = {
  id: 'paper-1',
  author_id: 'author-1',
  author_name: 'Youssouf Kassmi',
  content: 'Full paper body.',
  post_type: 'paper',
  title: 'The Effect of Spaced Repetition on Calculus Retention',
  abstract:
    'We examine how spaced repetition influences long-term retention of calculus concepts among first-year undergraduates.',
  subject: 'Mathematics',
  faculty: 'Sciences',
  topic: null,
  level: 'Undergraduate',
  keywords: ['memory', 'education'],
  authors_list: [],
  references_list: [{ title: 'Doe 2020', url: 'https://doi.org/10.1/x' }],
  attachment_url: null,
  is_pinned: false,
  likes_count: 3,
  helpful_count: 2,
  comments_count: 1,
  created_at: new Date('2026-08-21T09:00:00Z').toISOString(),
  liked_by_me: false,
  helpful_by_me: false,
  saved_by_me: false,
};

const discussion: AcademicPostRow = {
  ...paper,
  id: 'post-1',
  post_type: 'discussion',
  title: 'Weekly study group',
  abstract: null,
  keywords: null,
};

function labels(container: HTMLElement): string[] {
  return Array.from(container.querySelectorAll('button')).map((b) => b.getAttribute('aria-label') || b.textContent || '');
}

describe('PostCard — scientific paper presentation', () => {
  it('renders publication-style layout with title, abstract and keywords', () => {
    const { container } = render(<PostCard post={paper} viewerId="student-1" viewerRoles={['student']} />);
    expect(screen.getByText(/scientific paper/i)).toBeTruthy();
    expect(screen.getByText(paper.title!)).toBeTruthy();
    expect(screen.getByText(/Abstract\./i)).toBeTruthy();
    expect(screen.getByText(/Keywords:/i)).toBeTruthy();
    expect(screen.getByText(/Published/i)).toBeTruthy();
    void container;
  });

  it('keeps reactions academically appropriate (Like + Helpful only)', () => {
    const { container } = render(<PostCard post={paper} viewerId="student-1" viewerRoles={['student']} />);
    const all = labels(container).join(' ');
    expect(all).toMatch(/Like this paper|Remove like/);
    expect(all).toMatch(/Mark as helpful/);
    // No emoji-reaction zoo.
    expect(all.toLowerCase()).not.toMatch(/\b(laugh|angry|celebrate|sad)\b/);
  });
});

describe('PostCard — role-gated controls', () => {
  it('a student sees no moderation or pinning controls on other people’s posts', () => {
    const { container } = render(<PostCard post={discussion} viewerId="student-2" viewerRoles={['student']} />);
    const all = labels(container).join(' ');
    expect(all).not.toMatch(/Pin /);
    expect(all).not.toMatch(/Hide \(moderation\)/);
    expect(all).not.toMatch(/Delete post/); // not the owner
  });

  it('a teacher can pin but never sees admin-only report resolution here', () => {
    const { container } = render(<PostCard post={discussion} viewerId="teacher-1" viewerRoles={['teacher']} />);
    const all = labels(container).join(' ');
    expect(all).toMatch(/Pin discussion/i);
    expect(all).toMatch(/Hide content/);
    // Ownership actions stay hidden for non-authors.
    expect(all).not.toMatch(/Delete post/);
  });

  it('the owner sees the delete control', () => {
    const { container } = render(<PostCard post={discussion} viewerId="author-1" viewerRoles={['student']} />);
    expect(labels(container).join(' ')).toMatch(/Delete post/);
  });

  it('clicking Helpful calls the reaction API with the helpful kind', async () => {
    const { container } = render(<PostCard post={paper} viewerId="student-1" viewerRoles={['student']} />);
    const btn = container.querySelector('button[aria-label="Mark as helpful"]') as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(apiMocks.togglePostReaction).toHaveBeenCalled());
    expect(apiMocks.togglePostReaction).toHaveBeenCalledWith('paper-1', 'helpful');
  });

  it('Save toggles call the bookmark API', async () => {
    const { container } = render(<PostCard post={paper} viewerId="student-1" viewerRoles={['student']} />);
    const btn = container.querySelector('button[aria-label="Save paper"]') as HTMLButtonElement;
    fireEvent.click(btn);
    await waitFor(() => expect(apiMocks.toggleSavedPost).toHaveBeenCalled());
    expect(apiMocks.toggleSavedPost).toHaveBeenCalledWith('student-1', 'paper-1');
  });
});
