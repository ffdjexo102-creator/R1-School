/**
 * Presentation Studio HTTP contract.
 *
 * `../shared/r1fetch` is mocked: these tests assert the *shapes we send and
 * accept*, and each path/method below was read from the real route handlers in
 * the web app. A mismatch here is exactly the failure mode that would surface
 * as an opaque 404 on a phone, so the contract is pinned.
 *
 * Notably: restore is a **path** parameter (`/versions/[versionId]/restore`),
 * not a body field, and the agent route takes no `operations` for the
 * discuss/plan/design actions.
 */

import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import { LONG_TIMEOUT_MS } from '../../shared/r1fetch';
import {
  agentErrorsOf,
  agentSummaryOf,
  createDeck,
  createVersion,
  deleteDeck,
  enableShareLink,
  exportDeckHtml,
  fetchDeck,
  isAgentErrorResult,
  listDecks,
  listVersions,
  restoreVersion,
  runAgent,
  saveDeck,
} from '../deck-api';

const mockR1Fetch = jest.fn<(...args: unknown[]) => Promise<unknown>>();

// `mock`-prefixed so the hoisted factory closure is allowed to reference it.
jest.mock('../../shared/r1fetch', () => ({
  LONG_TIMEOUT_MS: 180_000,
  DEFAULT_TIMEOUT_MS: 20_000,
  r1Fetch: (...args: unknown[]) => mockR1Fetch(...args),
}));

beforeEach(() => {
  mockR1Fetch.mockReset();
});

describe('deck CRUD', () => {
  it('lists decks from GET /api/presentations', async () => {
    mockR1Fetch.mockResolvedValue({ presentations: [{ id: 'p1', title: 'T', version: 2 }] });
    const decks = await listDecks();

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations', { signal: undefined });
    expect(decks).toHaveLength(1);
    expect(decks[0]).toMatchObject({ id: 'p1', version: 2 });
  });

  it('defaults to an empty list rather than crashing a fresh account', async () => {
    mockR1Fetch.mockResolvedValue({});
    expect(await listDecks()).toEqual([]);
  });

  it('creates a deck with POST and the title body', async () => {
    mockR1Fetch.mockResolvedValue({ presentation: { id: 'p2', title: 'New', version: 1 } });
    const deck = await createDeck('New');

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations', {
      method: 'POST',
      body: { title: 'New' },
      signal: undefined,
    });
    expect(deck.id).toBe('p2');
  });

  it('surfaces a malformed create response as an error', async () => {
    mockR1Fetch.mockResolvedValue({});
    await expect(createDeck('New')).rejects.toThrow('malformed');
  });

  it('fetches, saves and deletes against the id path', async () => {
    mockR1Fetch.mockResolvedValueOnce({ presentation: { id: 'p1', document: {} } });
    await fetchDeck('p1');
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/presentations/p1', { signal: undefined });

    mockR1Fetch.mockResolvedValueOnce({ presentation: { id: 'p1', version: 3 } });
    await saveDeck('p1', { title: 'Renamed' });
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/presentations/p1', {
      method: 'PATCH',
      body: { title: 'Renamed' },
      signal: undefined,
    });

    mockR1Fetch.mockResolvedValueOnce({ presentation: { id: 'p1', version: 4 } });
    await saveDeck('p1', { title: 'CAS Rename', expectedVersion: 3 });
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/presentations/p1', {
      method: 'PATCH',
      body: { title: 'CAS Rename', expectedVersion: 3 },
      signal: undefined,
    });

    mockR1Fetch.mockResolvedValueOnce({ ok: true });
    await deleteDeck('p1');
    expect(mockR1Fetch).toHaveBeenLastCalledWith('/api/presentations/p1', {
      method: 'DELETE',
      signal: undefined,
    });
  });

  it('reads a save response as a receipt with no document', async () => {
    // The PATCH handler answers with `id,title,version,updated_at` only. A
    // caller that reads `document` off it gets undefined and crashes on the
    // next render, so the shape is pinned: save → refetch for the new copy.
    mockR1Fetch.mockResolvedValueOnce({
      presentation: { id: 'p1', title: 'Renamed', version: 4, updated_at: '2026-01-01' },
    });

    const receipt = await saveDeck('p1', { title: 'Renamed' });

    expect(receipt).toEqual({
      id: 'p1',
      title: 'Renamed',
      version: 4,
      updated_at: '2026-01-01',
    });
    expect(receipt).not.toHaveProperty('document');
  });

  it('reads an export as raw text', async () => {
    const response = { ok: true, text: async () => '<!DOCTYPE html>...' } as unknown as Response;
    mockR1Fetch.mockResolvedValue(response);

    expect(await exportDeckHtml('p1')).toBe('<!DOCTYPE html>...');
    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations/p1/export', {
      signal: undefined,
      raw: true,
    });
  });
});

describe('versions', () => {
  it('lists checkpoints from the versions collection', async () => {
    mockR1Fetch.mockResolvedValue({ versions: [{ id: 'v1', version: 3, label: 'before agent' }] });
    expect(await listVersions('p1')).toMatchObject([{ id: 'v1', label: 'before agent' }]);
  });

  it('POSTs a label', async () => {
    mockR1Fetch.mockResolvedValue({ version: { id: 'v2', version: 4, label: 'Before AI' } });
    const created = await createVersion('p1', 'Before AI');

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations/p1/versions', {
      method: 'POST',
      body: { label: 'Before AI' },
      signal: undefined,
    });
    expect(created.version).toBe(4);
  });

  it('restores via a path parameter, matching the server route', async () => {
    mockR1Fetch.mockResolvedValue({ document: { id: 'p1', slides: [] } });
    await restoreVersion('p1', 'v9');

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations/p1/versions/v9/restore', {
      method: 'POST',
      signal: undefined,
    });
  });
});

describe('agent turns', () => {
  it('sends only the fields the action needs', async () => {
    mockR1Fetch.mockResolvedValue({ status: 'discuss', reply: 'Sure.' });
    await runAgent({ presentationId: 'p1', action: 'discuss', intent: 'make it shorter' });

    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations/agent', {
      method: 'POST',
      body: { presentationId: 'p1', action: 'discuss', intent: 'make it shorter' },
      timeoutMs: LONG_TIMEOUT_MS,
      signal: undefined,
    });
  });

  it('uses the long timeout because generation legitimately takes minutes', async () => {
    mockR1Fetch.mockResolvedValue({ status: 'discuss' });
    await runAgent({ presentationId: 'p1', action: 'plan', intent: 'x' });
    expect((mockR1Fetch.mock.calls[0][1] as { timeoutMs: number }).timeoutMs).toBe(180_000);
  });

  it('caps history at the server maximum of 12 turns', async () => {
    mockR1Fetch.mockResolvedValue({ status: 'discuss' });
    const history = Array.from({ length: 20 }, (_, i) => ({ role: 'user' as const, text: `${i}` }));

    await runAgent({ presentationId: 'p1', action: 'discuss', intent: 'x', history });

    const body = (mockR1Fetch.mock.calls[0][1] as { body: { history?: unknown[] } }).body;
    expect(body.history).toHaveLength(12);
    expect(body.history?.[0]).toMatchObject({ text: '8' });
  });

  it('passes an apply turn through unchanged', async () => {
    mockR1Fetch.mockResolvedValue({ status: 'applied', version: 7 });
    await runAgent({ presentationId: 'p1', action: 'apply', label: 'Before AI' });

    expect((mockR1Fetch.mock.calls[0][1] as { body: Record<string, unknown> }).body).toEqual({
      presentationId: 'p1',
      action: 'apply',
      label: 'Before AI',
    });
  });

  it('reports a malformed agent response as an error result instead of throwing', async () => {
    mockR1Fetch.mockResolvedValue(null);
    const result = await runAgent({ presentationId: 'p1', action: 'discuss', intent: 'x' });

    expect(isAgentErrorResult(result)).toBe(true);
    expect(agentErrorsOf(result)[0]?.message).toContain('Malformed');
  });

  it('extracts the summary from each response variant', async () => {
    expect(agentSummaryOf({ status: 'applied', summary: 'Done' })).toBe('Done');
    expect(agentSummaryOf({ status: 'preview', summary: '3 changes' })).toBe('3 changes');
    expect(agentSummaryOf({ status: 'discuss', reply: 'Hello' })).toBe('Hello');
    expect(
      agentSummaryOf({ status: 'error', errors: [{ index: 0, op: 'rename', message: 'Bad id' }] }),
    ).toBe('Bad id');
  });

  it('enables a viewer share link via PUT /api/presentations/[id]/share', async () => {
    mockR1Fetch.mockResolvedValueOnce({
      sharing: {
        visibility: 'link',
        status: 'active',
        linkRole: 'viewer',
        token: 'tok-1',
        url: 'https://r1-univercity.vercel.app/presentations/p1?share=tok-1',
      },
    });
    const sharing = await enableShareLink('p1');
    expect(mockR1Fetch).toHaveBeenCalledWith('/api/presentations/p1/share', {
      method: 'PUT',
      body: { visibility: 'link', linkRole: 'viewer' },
      signal: undefined,
    });
    expect(sharing.url).toContain('share=tok-1');

    mockR1Fetch.mockResolvedValueOnce({});
    await expect(enableShareLink('p1')).rejects.toThrow('share-deck');
  });
});
