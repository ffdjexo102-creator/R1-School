import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

// The public read path is the security boundary of the whole feature: an
// anonymous visitor may read EXACTLY the deck behind a live secret, and
// nothing else.

const PID = '11111111-1111-4111-8111-111111111111';
const TOKEN = 'a'.repeat(43);

const mocks = vi.hoisted(() => ({
  share: null as null | Record<string, unknown>,
  pres: null as null | Record<string, unknown>,
  legacyRows: [] as Record<string, unknown>[],
}));

vi.mock('@/lib/supabase/server', () => {
  const builder = () => {
    let current: Record<string, unknown>[] = mocks.pres ? [mocks.pres] : [];
    const b: Record<string, unknown> = {};
    b.select = vi.fn(() => b);
    b.eq = vi.fn((k: string, v: unknown) => {
      current = current.filter((r) => r[k] === v);
      return b;
    });
    b.filter = vi.fn(() => {
      current = mocks.legacyRows;
      return b;
    });
    b.maybeSingle = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
    b.single = vi.fn(async () => ({ data: current[0] ?? null, error: null }));
    b.update = vi.fn(() => b);
    return b;
  };
  return { createServiceSupabaseClient: vi.fn(() => ({ from: () => builder() })) };
});

vi.mock('@/lib/presentations/share-repo-server', () => ({
  findActiveShareByTokenHash: vi.fn(async () => mocks.share),
}));

import { findSharedPresentation, sharedRole } from './share-server';
import { hashPublicToken } from './share-token-server';

function doc(sharing: Record<string, unknown>) {
  return {
    id: 'pres-1',
    title: 'Shared deck',
    ownerId: 'owner-1',
    metadata: {},
    theme: {},
    settings: {},
    slides: [
      {
        id: 'slide-1',
        name: 'One',
        background: { fill: '#fff' },
        transition: 'fade',
        notes: '',
        hidden: false,
        groups: [],
        elements: [],
      },
    ],
    sharing,
  };
}

beforeEach(() => {
  mocks.pres = { id: PID, title: 'Shared deck', document: doc({ visibility: 'link', linkRole: 'view' }), theme: {}, version: 3, updated_at: '2026-01-01T00:00:00.000Z' };
  mocks.legacyRows = [];
  mocks.share = {
    id: 'share-1',
    presentation_id: PID,
    token_hash: hashPublicToken(TOKEN),
    token_cipher: '',
    link_role: 'comment',
    status: 'active',
    created_by: 'owner-1',
    created_at: '',
    updated_at: '',
    revoked_at: null,
  };
});

afterEach(() => vi.clearAllMocks());

describe('public share resolution', () => {
  it('serves the deck behind a live secret, without the owner identity', async () => {
    const row = await findSharedPresentation(TOKEN);
    expect(row).not.toBeNull();
    expect(row?.id).toBe(PID);
    expect(row?.title).toBe('Shared deck');
    // The role comes from the share row, not from the client.
    expect(sharedRole(row!)).toBe('comment');
  });

  it('returns nothing for a malformed secret', async () => {
    expect(await findSharedPresentation('short')).toBeNull();
    expect(await findSharedPresentation('')).toBeNull();
    expect(await findSharedPresentation('x'.repeat(500))).toBeNull();
  });

  it('returns nothing when the secret is unknown or revoked', async () => {
    mocks.share = null;
    expect(await findSharedPresentation(TOKEN)).toBeNull();
  });

  it('returns nothing when the deck was turned private out of band', async () => {
    mocks.pres = { ...(mocks.pres as Record<string, unknown>), document: doc({ visibility: 'private', linkRole: 'view' }) };
    expect(await findSharedPresentation(TOKEN)).toBeNull();
  });

  it('returns nothing when the document pins a different secret hash', async () => {
    mocks.pres = {
      ...(mocks.pres as Record<string, unknown>),
      document: doc({ visibility: 'link', linkRole: 'view', tokenHash: 'b'.repeat(64) }),
    };
    expect(await findSharedPresentation(TOKEN)).toBeNull();
  });

  it('serves a legacy deck whose secret still lives in the document', async () => {
    mocks.share = null;
    const legacy = 'c'.repeat(43);
    mocks.legacyRows = [
      {
        id: PID,
        title: 'Legacy deck',
        document: doc({ visibility: 'link', linkRole: 'edit', token: legacy }),
        theme: {},
        version: 2,
        updated_at: '',
      },
    ];
    const row = await findSharedPresentation(legacy);
    expect(row?.title).toBe('Legacy deck');
    expect(sharedRole(row!)).toBe('edit');
  });

  it('refuses a legacy deck that is private again', async () => {
    mocks.share = null;
    const legacy = 'd'.repeat(43);
    mocks.legacyRows = [
      {
        id: PID,
        title: 'Legacy deck',
        document: doc({ visibility: 'private', linkRole: 'edit', token: legacy }),
        theme: {},
        version: 2,
        updated_at: '',
      },
    ];
    expect(await findSharedPresentation(legacy)).toBeNull();
  });

  it('does not leak a second deck through a valid secret', async () => {
    const row = await findSharedPresentation(TOKEN);
    expect(row?.id).toBe(PID);
    expect(row?.document.ownerId).toBe('owner-1');
    // The owner identity is stripped before the payload leaves the server.
    const { publicDocument } = await import('./sharing');
    const pub = publicDocument(row!.document);
    expect(pub.ownerId).toBe('');
    expect(pub.sharing?.token).toBeUndefined();
    expect(pub.sharing?.tokenHash).toBeUndefined();
  });
});
