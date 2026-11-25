import { beforeEach, describe, expect, it, jest } from '@jest/globals';

import {
  createAiConversation,
  deleteAiConversation,
  deriveSessionTitle,
  getAiMessages,
  listAiConversations,
  renameAiConversation,
  resetTutorMetadataSupportForTest,
  saveAiMessage,
} from '../ai-tutor';

type SupabaseResp = { data: unknown; error: { code?: string; message: string } | null };
const mockQueue: SupabaseResp[] = [];
const mockRecordedCalls: { table: string; op: string; payload: unknown }[] = [];

function mockNextResponse(): Promise<SupabaseResp> {
  return Promise.resolve(mockQueue.shift() ?? { data: null, error: null });
}

function mockMakeChain(table: string) {
  let op = 'select';
  let payload: unknown = null;
  let pending: Promise<SupabaseResp> | null = null;
  const dispatch = () => {
    if (!pending) {
      mockRecordedCalls.push({ table, op, payload });
      pending = mockNextResponse();
    }
    return pending;
  };
  const chain: Record<string, unknown> = {
    select: (cols: unknown) => {
      if (op === 'select') payload = cols;
      return chain;
    },
    order: () => chain,
    limit: () => chain,
    eq: () => chain,
    insert: (row: unknown) => {
      op = 'insert';
      payload = row;
      return chain;
    },
    update: (patch: unknown) => {
      op = 'update';
      payload = patch;
      return chain;
    },
    delete: () => {
      op = 'delete';
      payload = null;
      return chain;
    },
    single: () => dispatch(),
    then: (resolve: (v: SupabaseResp) => void, reject?: (e: unknown) => void) =>
      dispatch().then(resolve, reject),
  };
  return chain;
}

jest.mock('@/lib/supabase/client', () => ({
  getSupabaseClient: () => ({
    from: (table: string) => mockMakeChain(table),
  }),
}));

describe('deriveSessionTitle', () => {
  it('cleans whitespace and falls back cleanly on blank prompts', () => {
    expect(deriveSessionTitle('   ', 'New AI Chat')).toBe('New AI Chat');
    expect(deriveSessionTitle('Explain   Fourier\n transforms ', 'New AI Chat')).toBe(
      'Explain Fourier transforms',
    );
  });

  it('truncates long prompts to 58 characters with ellipsis', () => {
    const long =
      'Please derive the Navier-Stokes equations in cylindrical coordinates with full boundary proofs';
    const title = deriveSessionTitle(long, 'New AI Chat');
    expect(title.length).toBeLessThanOrEqual(58);
    expect(title.endsWith('\u2026')).toBe(true);
  });
});

describe('ai-tutor Supabase session persistence', () => {
  beforeEach(() => {
    mockQueue.length = 0;
    mockRecordedCalls.length = 0;
    resetTutorMetadataSupportForTest(true);
  });

  it('lists conversations and retrieves ordered messages', async () => {
    mockQueue.push({
      data: [
        {
          id: 'conv-1',
          title: 'Kinematics help',
          model_name: null,
          persona: 'math_physics',
          power_mode: 'max',
          metadata: null,
          created_at: '2026-11-25T00:00:00Z',
          updated_at: '2026-11-25T01:00:00Z',
        },
      ],
      error: null,
    });

    const list = await listAiConversations();
    expect(list).toHaveLength(1);
    expect(list[0]).toMatchObject({ id: 'conv-1', title: 'Kinematics help', persona: 'math_physics' });

    mockQueue.push({
      data: [
        {
          id: 'msg-1',
          conversation_id: 'conv-1',
          role: 'user',
          content: 'What is acceleration?',
          tokens_used: 0,
          metadata: null,
          created_at: '2026-11-25T00:00:01Z',
        },
      ],
      error: null,
    });
    const rows = await getAiMessages('conv-1');
    expect(rows).toEqual([
      {
        id: 'msg-1',
        conversation_id: 'conv-1',
        role: 'user',
        content: 'What is acceleration?',
        tokens_used: 0,
        metadata: null,
        created_at: '2026-11-25T00:00:01Z',
      },
    ]);
  });

  it('falls back cleanly to base schema when optional metadata columns do not exist', async () => {
    mockQueue.push(
      { data: null, error: { code: '42703', message: 'column ai_conversations.persona does not exist' } },
      {
        data: [
          {
            id: 'conv-legacy',
            title: 'Legacy chat',
            created_at: '2026-11-25T00:00:00Z',
            updated_at: '2026-11-25T00:00:00Z',
          },
        ],
        error: null,
      },
    );

    const list = await listAiConversations();
    expect(list[0]).toMatchObject({ id: 'conv-legacy', title: 'Legacy chat', persona: null });
    expect(mockRecordedCalls[0]?.payload).toContain('persona');
    expect(mockRecordedCalls[1]?.payload).toBe('id, title, created_at, updated_at');
  });

  it('creates, saves messages, renames, and deletes sessions', async () => {
    mockQueue.push({
      data: {
        id: 'conv-new',
        title: 'Linear Algebra',
        persona: 'tutor',
        created_at: '2026-11-25T00:00:00Z',
        updated_at: '2026-11-25T00:00:00Z',
      },
      error: null,
    });

    const created = await createAiConversation({
      userId: 'user-1',
      title: 'Linear Algebra',
      persona: 'tutor',
    });
    expect(created.id).toBe('conv-new');

    mockQueue.push({ data: null, error: null }, { data: null, error: null });
    await saveAiMessage(
      'conv-new',
      { role: 'user', content: 'Explain eigenvalues', metadata: { attachments: ['notes.pdf'] } },
      { persona: 'tutor' },
    );

    mockQueue.push({ data: null, error: null });
    await renameAiConversation('conv-new', 'Eigenvalues Review');

    mockQueue.push({ data: null, error: null });
    await deleteAiConversation('conv-new');

    expect(mockRecordedCalls.map((c) => `${c.table}:${c.op}`)).toEqual([
      'ai_conversations:insert',
      'ai_messages:insert',
      'ai_conversations:update',
      'ai_conversations:update',
      'ai_conversations:delete',
    ]);
  });
});
