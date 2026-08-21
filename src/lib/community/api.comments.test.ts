import { describe, expect, it, vi, beforeEach } from 'vitest';

/**
 * Regression tests for getPostComments (Community comments HTTP 400).
 *
 * Root cause: the comments query embedded roles via a top-level
 * `commenter_roles:user_roles(...)` embed. PostgREST has NO foreign-key path
 * between `comments` and `user_roles` (roles hang off `profiles`), so every
 * request failed with PGRST200 → HTTP 400:
 *   "Could not find a relationship between 'comments' and 'user_roles'"
 *
 * Fix: nest the role embed under the real FK chain
 *   comments.author_id → profiles.id ← user_roles.user_id → roles.role_id
 * i.e. author:profiles(display_name, avatar_url, commenter_roles:user_roles(roles(name)))
 */

// ─── FK graph, transcribed from the applied migrations ────────────────────────
// 20260805000001_create_core_tables.sql (+ community tables)
const FKS: Array<{ from: string; column: string; to: string }> = [
  { from: 'comments.author_id', column: 'author_id', to: 'profiles.id' },
  { from: 'comments.post_id', column: 'post_id', to: 'community_posts.id' },
  { from: 'comments.parent_id', column: 'parent_id', to: 'comments.id' },
  { from: 'likes.user_id', column: 'user_id', to: 'profiles.id' },
  { from: 'likes.post_id', column: 'post_id', to: 'community_posts.id' },
  { from: 'likes.comment_id', column: 'comment_id', to: 'comments.id' },
  { from: 'community_posts.author_id', column: 'author_id', to: 'profiles.id' },
  { from: 'user_roles.user_id', column: 'user_id', to: 'profiles.id' },
  { from: 'user_roles.role_id', column: 'role_id', to: 'roles.id' },
];

function hasFk(aTable: string, bTable: string): boolean {
  return FKS.some(
    (fk) =>
      (fk.from.startsWith(`${aTable}.`) && fk.to.startsWith(`${bTable}.`)) ||
      (fk.from.startsWith(`${bTable}.`) && fk.to.startsWith(`${aTable}.`)),
  );
}

/** Minimal PostgREST-style embed parser: alias:table(nested...) tokens.
 *  Only parenthesised parts are embeds; bare tokens are scalar columns. */
type EmbedNode = { table: string; children: EmbedNode[] };

function parseEmbeds(select: string): EmbedNode[] {
  let depth = 0;
  let buf = '';
  const parts: string[] = [];
  for (const ch of select.replace(/\s+/g, '')) {
    if (ch === '(') {
      depth += 1;
      buf += ch;
    } else if (ch === ')') {
      depth -= 1;
      buf += ch;
    } else if (ch === ',' && depth === 0) {
      parts.push(buf);
      buf = '';
    } else {
      buf += ch;
    }
  }
  parts.push(buf);

  const nodes: EmbedNode[] = [];
  for (const part of parts) {
    const m = part.match(/^(?:[A-Za-z_]\w*:)?([A-Za-z_]\w*)(\((.*)\))?$/);
    if (!m || !m[3]) continue; // skip scalar columns
    const node: EmbedNode = { table: m[1], children: m[3] ? parseEmbeds(m[3]) : [] };
    nodes.push(node);
  }
  return nodes;
}

/** Resolves embed paths exactly like PostgREST does for this schema: every
 *  adjacent pair must be joined by a real foreign key. Returns the first
 *  unresolvable edge (the PGRST200 trigger), or null. */
function resolveEmbeds(parent: string, nodes: EmbedNode[]): string | null {
  for (const node of nodes) {
    if (!hasFk(parent, node.table)) {
      return `Could not find a relationship between '${parent}' and '${node.table}'`;
    }
    const nestedFailure = resolveEmbeds(node.table, node.children);
    if (nestedFailure) return nestedFailure;
  }
  return null;
}

// ─── Chainable Supabase client mock ───────────────────────────────────────────

interface RecordedRequest {
  table: string;
  select: string;
  filters: Array<{ method: string; args: unknown[] }>;
}

function makeMockSupabase(result: { data: unknown; error: unknown }) {
  const recorded: RecordedRequest[] = [];
  const client = {
    from(table: string) {
      const req: RecordedRequest = { table, select: '', filters: [] };
      const builder = {
        select(s: string) {
          req.select = s;
          return this;
        },
        filter(...args: unknown[]) {
          req.filters.push({ method: 'filter', args });
          return this;
        },
        eq(...args: unknown[]) {
          req.filters.push({ method: 'eq', args });
          return this;
        },
        order(...args: unknown[]) {
          req.filters.push({ method: 'order', args });
          return this;
        },
        limit(...args: unknown[]) {
          req.filters.push({ method: 'limit', args });
          return this;
        },
        then(resolve: (v: { data: unknown; error: unknown }) => void) {
          recorded.push(req);
          return Promise.resolve(resolve(result));
        },
      };
      return builder;
    },
  };
  return { client, recorded };
}

vi.mock('@/lib/supabase/social', () => ({
  getSupabase: () => globalThis.__r1CommentMock.client,
}));

type CommentMockHarness = ReturnType<typeof makeMockSupabase>;

declare global {
  // eslint-disable-next-line no-var
  var __r1CommentMock: CommentMockHarness;
}

// Imported AFTER the mock is registered.
import { getPostComments } from './api';

// ─── 1. Query-shape regression (the actual 400) ──────────────────────────────

const ORIGINAL_BROKEN_SELECT =
  'id, post_id, author_id, content, parent_id, likes_count, created_at, updated_at,' +
  ' author:profiles(display_name, avatar_url),' +
  ' commenter_roles:user_roles(user_id, roles(name)),' +
  ' user_reactions:likes(user_id, kind)';

describe('comments query shape (PostgREST relationship resolution)', () => {
  it('reproduces the original failure: comments→user_roles has no FK (PGRST200)', () => {
    expect(hasFk('comments', 'user_roles')).toBe(false);
    expect(resolveEmbeds('comments', parseEmbeds(ORIGINAL_BROKEN_SELECT))).toBe(
      "Could not find a relationship between 'comments' and 'user_roles'",
    );
  });

  it('every embedded relationship in COMMENT_SELECT resolves over real FKs', async () => {
    globalThis.__r1CommentMock = makeMockSupabase({ data: [], error: null });
    await getPostComments('post-1', 'viewer-1');
    const select = globalThis.__r1CommentMock.recorded[0].select;

    expect(select).toContain('id');
    expect(select).toContain('post_id');
    expect(select).toContain('author_id');
    expect(select).toContain('content');
    expect(select).toContain('parent_id');
    expect(select).toContain('likes_count');
    expect(select).toContain('created_at');
    expect(select).toContain('updated_at');

    const embeds = parseEmbeds(select);
    // author profile embed…
    const author = embeds.find((e) => e.table === 'profiles');
    expect(author).toBeTruthy();
    // …carries role attribution NESTED under profiles…
    expect(author!.children.map((c) => c.table)).toEqual(['user_roles']);
    expect(author!.children[0].children.map((c) => c.table)).toEqual(['roles']);
    // …and viewer reactions stay on likes.
    expect(embeds.find((e) => e.table === 'likes')).toBeTruthy();

    expect(resolveEmbeds('comments', embeds)).toBeNull();
  });

  it('requests chronological ordering, max 300 rows and owner-scoped reactions', async () => {
    globalThis.__r1CommentMock = makeMockSupabase({ data: [], error: null });
    await getPostComments('post-9', 'viewer-7');
    const req = globalThis.__r1CommentMock.recorded[0];
    expect(req.table).toBe('comments');
    const orders = req.filters.filter((f) => f.method === 'order');
    expect(orders).toHaveLength(1);
    expect(orders[0].args[0]).toBe('created_at');
    expect((orders[0].args[1] as { ascending: boolean }).ascending).toBe(true);
    expect(req.filters.some((f) => f.method === 'limit' && f.args[0] === 300)).toBe(true);
    const reactionFilter = req.filters.find(
      (f) => f.method === 'filter' && f.args[0] === 'user_reactions.user_id',
    );
    expect(reactionFilter).toBeTruthy();
    expect(reactionFilter!.args[1]).toBe('eq');
    expect(reactionFilter!.args[2]).toBe('viewer-7');
    expect(req.filters.some((f) => f.method === 'eq' && f.args[0] === 'post_id' && f.args[1] === 'post-9')).toBe(true);
  });
});

// ─── 2. Row-mapping scenarios ─────────────────────────────────────────────────

function runMapping(data: unknown[]) {
  const mock = makeMockSupabase({ data, error: null });
  globalThis.__r1CommentMock = mock;
  return getPostComments('post-1', 'viewer-1');
}

describe('getPostComments mapping', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('maps a top-level comment with no reply', async () => {
    const out = await runMapping([
      {
        id: 'c1',
        post_id: 'post-1',
        author_id: 'u1',
        content: 'First!',
        parent_id: null,
        likes_count: 0,
        created_at: '2026-08-21T10:00:00Z',
        updated_at: null,
        author: { display_name: 'Ada Lovelace', avatar_url: null, commenter_roles: [{ roles: { name: 'student' } }] },
        user_reactions: [],
      },
    ]);
    expect(out).toHaveLength(1);
    expect(out[0].parent_id).toBeNull();
    expect(out[0].author_name).toBe('Ada Lovelace');
    expect(out[0].author_role).toBe('student');
    expect(out[0].liked_by_me).toBe(false);
    expect(out[0].likes_count).toBe(0);
  });

  it('maps a reply onto its parent thread', async () => {
    const out = await runMapping([
      {
        id: 'c1', post_id: 'post-1', author_id: 'u1', content: 'Question?', parent_id: null,
        likes_count: 0, created_at: '2026-08-21T10:00:00Z', updated_at: null,
        author: { display_name: 'Ada', avatar_url: null }, user_reactions: [],
      },
      {
        id: 'r1', post_id: 'post-1', author_id: 'u2', content: 'Answer.', parent_id: 'c1',
        likes_count: 0, created_at: '2026-08-21T10:05:00Z', updated_at: null,
        author: { display_name: 'Grace', avatar_url: null }, user_reactions: [],
      },
    ]);
    expect(out).toHaveLength(2);
    expect(out[1].parent_id).toBe('c1');
  });

  it('reflects like counts and the current user like/helpful reaction state', async () => {
    const out = await runMapping([
      {
        id: 'c1', post_id: 'post-1', author_id: 'u2', content: 'Liked one', parent_id: null,
        likes_count: 3, created_at: '2026-08-21T10:00:00Z', updated_at: null,
        author: { display_name: 'Grace', avatar_url: null },
        user_reactions: [{ user_id: 'other', kind: 'like' }, { user_id: 'viewer-1', kind: 'like' }],
      },
      {
        id: 'c2', post_id: 'post-1', author_id: 'u2', content: 'Helpful only', parent_id: null,
        likes_count: 5, created_at: '2026-08-21T10:01:00Z', updated_at: null,
        author: { display_name: 'Grace', avatar_url: null },
        user_reactions: [{ user_id: 'viewer-1', kind: 'helpful' }],
      },
    ]);
    expect(out[0].likes_count).toBe(3);
    expect(out[0].liked_by_me).toBe(true); // viewer's own like
    expect(out[1].likes_count).toBe(5);
    expect(out[1].liked_by_me).toBe(false); // helpful ≠ like
  });

  it('maps a comment by another user without leaking reactions the viewer does not own', async () => {
    // The `user_reactions.user_id=eq.viewer` server filter means non-viewer
    // reaction rows are never part of any response payload (asserted above);
    // a comment the viewer has not reacted to therefore comes back with none.
    const out = await runMapping([
      {
        id: 'c1', post_id: 'post-1', author_id: 'someone-else', content: 'From someone else',
        parent_id: null, likes_count: 2, created_at: '2026-08-21T10:00:00Z', updated_at: null,
        author: { display_name: 'Other User', avatar_url: 'https://cdn/a.png' },
        user_reactions: [],
      },
    ]);
    expect(out[0].author_id).toBe('someone-else');
    expect(out[0].author_avatar).toBe('https://cdn/a.png');
    expect(out[0].likes_count).toBe(2); // aggregate stays visible
    expect(out[0].liked_by_me).toBe(false); // but no viewer-owned reaction
  });

  it('extracts faculty attribution from role arrays on staff comments', async () => {
    const out = await runMapping([
      {
        id: 't1', post_id: 'post-1', author_id: 'staff-1', content: 'See lecture notes.',
        parent_id: null, likes_count: 0, created_at: '2026-08-21T10:00:00Z', updated_at: null,
        author: {
          display_name: 'Dr. Hilbert',
          avatar_url: null,
          commenter_roles: [{ roles: [{ name: 'teacher' }, { name: 'admin' }] }],
        },
        user_reactions: [],
      },
    ]);
    expect(out[0].author_role).toBe('teacher');
  });

  it('survives a missing/hidden author profile (anonymous-safe rendering)', async () => {
    const out = await runMapping([
      {
        id: 'c1', post_id: 'post-1', author_id: 'ghost', content: 'Orphan row',
        parent_id: null, likes_count: 0, created_at: '2026-08-21T10:00:00Z', updated_at: null,
        author: null, user_reactions: null,
      },
    ]);
    expect(out[0].author_name).toBe('Unknown');
    expect(out[0].author_role).toBeNull();
    expect(out[0].liked_by_me).toBe(false);
  });

  it('propagates query errors instead of returning partial data', async () => {
    globalThis.__r1CommentMock = makeMockSupabase({
      data: null,
      error: { code: 'PGRST200', message: 'Could not find a relationship' },
    });
    await expect(getPostComments('post-1', 'viewer-1')).rejects.toMatchObject({ code: 'PGRST200' });
  });

  it('handles an empty result set (no visible comments)', async () => {
    const out = await runMapping([]);
    expect(out).toEqual([]);
  });
});
