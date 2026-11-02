import { describe, expect, it } from 'vitest';
import type {
  CompletionRequest,
  CompletionResult,
  ProviderClient,
  ResolvedConnection,
} from '@/lib/ai/providers';
import {
  MAX_VISUAL_PACKET_BYTES,
  VISUAL_CRITIC_MAX_TOKENS,
  buildVisualEvidencePacket,
  critiqueVisualPacket,
  parseVisualCritique,
  resolveVisualCritic,
} from './visual-critic';

const CONNECTION: ResolvedConnection = {
  id: 'c1',
  providerId: 'openai',
  label: 'test',
  baseUrl: 'https://example.invalid/v1',
  protocol: 'openai-chat',
  apiKey: 'test-key',
};

function fakeClient(response: string | Error, capture?: { request?: CompletionRequest }): ProviderClient {
  return {
    definition: {} as ProviderClient['definition'],
    testConnection: async () => ({ ok: true, providerId: 'openai', latencyMs: 1, message: 'ok' }),
    listModels: async () => [],
    generate: async (_connection, request) => {
      if (capture) capture.request = request;
      if (response instanceof Error) throw response;
      return { text: response, model: request.model, providerId: 'openai' } as CompletionResult;
    },
    stream: async () => {
      throw new Error('not used');
    },
  } as ProviderClient;
}

const PACKET = buildVisualEvidencePacket({
  slideId: 's1',
  imageDataUrl: 'data:image/png;base64,AAAA',
  width: 1280,
  height: 720,
  outline: 'A heading and one paragraph',
});

describe('resolution is explicit', () => {
  it('refuses without a client, connection, model or vision capability', () => {
    expect(resolveVisualCritic({ client: null, connection: null, model: null, modelSupportsVision: false })).toEqual(
      expect.objectContaining({ available: false }),
    );
    expect(resolveVisualCritic({ client: fakeClient('{}'), connection: null, model: 'm', modelSupportsVision: true }).available).toBe(false);
    expect(resolveVisualCritic({ client: fakeClient('{}'), connection: CONNECTION, model: null, modelSupportsVision: true }).available).toBe(false);
    const noVision = resolveVisualCritic({ client: fakeClient('{}'), connection: CONNECTION, model: 'm', modelSupportsVision: false });
    expect(noVision.available).toBe(false);
    if (!noVision.available) expect(noVision.reason).toContain('vision');
  });

  it('is available only when every prerequisite is present', () => {
    expect(resolveVisualCritic({
      client: fakeClient('{}'), connection: CONNECTION, model: 'vision-model', modelSupportsVision: true,
    })).toEqual({ available: true, model: 'vision-model' });
  });
});

describe('packet bounds', () => {
  it('accepts a bounded screenshot', () => {
    expect(PACKET.ok).toBe(true);
  });

  it('rejects a non-image payload and an oversized one', () => {
    expect(buildVisualEvidencePacket({
      slideId: 's1', imageDataUrl: 'https://example.com/x.png', width: 10, height: 10, outline: '',
    }).ok).toBe(false);
    const huge = `data:image/png;base64,${'A'.repeat(MAX_VISUAL_PACKET_BYTES)}`;
    expect(buildVisualEvidencePacket({
      slideId: 's1', imageDataUrl: huge, width: 10, height: 10, outline: '',
    }).ok).toBe(false);
  });

  it('rejects a screenshot with no dimensions or no slide id', () => {
    expect(buildVisualEvidencePacket({
      slideId: 's1', imageDataUrl: 'data:image/png;base64,AAAA', width: 0, height: 0, outline: '',
    }).ok).toBe(false);
    expect(buildVisualEvidencePacket({
      slideId: '', imageDataUrl: 'data:image/png;base64,AAAA', width: 10, height: 10, outline: '',
    }).ok).toBe(false);
  });
});

describe('strict parsing', () => {
  it('accepts observations and concerns only', () => {
    const critique = parseVisualCritique(JSON.stringify({
      observations: ['The title is the largest element'],
      concerns: [{ kind: 'contrast', detail: 'Body text is grey on white' }],
    }), 's1', 'vision-model');
    expect(critique).not.toBeNull();
    expect(critique!.concerns[0].kind).toBe('contrast');
  });

  it('rejects a payload that tries to smuggle a score or verdict', () => {
    expect(parseVisualCritique('{"observations":[],"concerns":[],"score":92}', 's1', 'm')).toBeNull();
    expect(parseVisualCritique('{"observations":[],"concerns":[],"quality":"good"}', 's1', 'm')).toBeNull();
    expect(parseVisualCritique('{"observations":[],"concerns":[],"pass":true}', 's1', 'm')).toBeNull();
  });

  it('rejects malformed or ungrounded payloads', () => {
    expect(parseVisualCritique('not json', 's1', 'm')).toBeNull();
    expect(parseVisualCritique('{"observations":[]}', 's1', 'm')).toBeNull();
    expect(parseVisualCritique('{"observations":[],"concerns":[{"kind":"x"}]}', 's1', 'm')).toBeNull();
  });
});

describe('one bounded call', () => {
  it('sends exactly one image, zero temperature and a small token cap', async () => {
    const capture: { request?: CompletionRequest } = {};
    const client = fakeClient(JSON.stringify({
      observations: ['Large headline', 'One body paragraph'],
      concerns: [{ kind: 'density', detail: 'Lower half is empty' }],
    }), capture);

    const critique = await critiqueVisualPacket({
      client,
      connection: CONNECTION,
      model: 'vision-model',
      packet: PACKET.ok ? PACKET.packet : (() => { throw new Error('packet failed'); })(),
    });

    expect(critique).not.toBeNull();
    expect(critique!.model).toBe('vision-model');
    expect(capture.request?.temperature).toBe(0);
    expect(capture.request?.maxTokens).toBe(VISUAL_CRITIC_MAX_TOKENS);
    const images = (capture.request?.messages ?? [])
      .flatMap((m) => (Array.isArray(m.content) ? m.content : []))
      .filter((part) => part.type === 'image');
    expect(images).toHaveLength(1);
  });

  it('returns null (not a pass) when the provider fails or answers garbage', async () => {
    const packet = PACKET.ok ? PACKET.packet : null;
    if (!packet) throw new Error('packet failed');
    expect(await critiqueVisualPacket({
      client: fakeClient(new Error('timeout')), connection: CONNECTION, model: 'm', packet,
    })).toBeNull();
    expect(await critiqueVisualPacket({
      client: fakeClient('{"score":10}'), connection: CONNECTION, model: 'm', packet,
    })).toBeNull();
  });
});