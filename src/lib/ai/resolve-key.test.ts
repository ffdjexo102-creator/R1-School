import { describe, it, expect, vi, beforeEach } from 'vitest';

// Mock dependencies before importing resolver
vi.mock('@/lib/ai/key-store', () => ({
  getMyGeminiKey: vi.fn(),
}));
vi.mock('@/lib/ai/provider-registry', () => ({
  getActiveProviderConfig: vi.fn(),
}));

import { getMyGeminiKey } from '@/lib/ai/key-store';
import { getActiveProviderConfig } from '@/lib/ai/provider-registry';
import { resolveAiKey } from '@/lib/ai/resolve-key';

const mockedGetMyGeminiKey = getMyGeminiKey as unknown as ReturnType<typeof vi.fn>;
const mockedGetActiveProviderConfig = getActiveProviderConfig as unknown as ReturnType<typeof vi.fn>;

describe('resolveAiKey — centralized precedence (P1-03)', () => {
  const ENV_KEY = 'env-gemini-key-1234567890';
  const BYO_KEY = 'byo-gemini-key-1234567890';
  const ADMIN_KEY = 'admin-gemini-key-1234567890';
  const CLIENT_KEY = 'client-gemini-key-1234567890';

  beforeEach(() => {
    vi.resetAllMocks();
    delete process.env.GEMINI_API_KEY;
    delete process.env.GOOGLE_API_KEY;
  });

  it('BYO (user key) wins over admin and env and client', async () => {
    mockedGetMyGeminiKey.mockResolvedValue(BYO_KEY);
    mockedGetActiveProviderConfig.mockResolvedValue({ provider: 'gemini', api_key: ADMIN_KEY, enabled: true } as any);
    process.env.GEMINI_API_KEY = ENV_KEY;
    const result = await resolveAiKey({ clientKey: CLIENT_KEY });
    expect(result).toBe(BYO_KEY);
  });

  it('Admin wins over env and client when BYO empty', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue({ provider: 'gemini', api_key: ADMIN_KEY, enabled: true } as any);
    process.env.GEMINI_API_KEY = ENV_KEY;
    const result = await resolveAiKey({ clientKey: CLIENT_KEY });
    expect(result).toBe(ADMIN_KEY);
  });

  it('ENV wins over client when BYO and admin empty', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    process.env.GEMINI_API_KEY = ENV_KEY;
    const result = await resolveAiKey({ clientKey: CLIENT_KEY });
    expect(result).toBe(ENV_KEY);
  });

  it('GOOGLE_API_KEY fallback when GEMINI not set', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    process.env.GOOGLE_API_KEY = ENV_KEY;
    const result = await resolveAiKey({ clientKey: CLIENT_KEY });
    expect(result).toBe(ENV_KEY);
  });

  it('Client key wins only when all higher priorities empty', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    const result = await resolveAiKey({ clientKey: CLIENT_KEY });
    expect(result).toBe(CLIENT_KEY);
  });

  it('returns empty when no key at any level', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    const result = await resolveAiKey();
    expect(result).toBe('');
  });

  it('ignores client key that is too short (<15) and falls through to empty', async () => {
    mockedGetMyGeminiKey.mockResolvedValue('');
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    const result = await resolveAiKey({ clientKey: 'short' });
    expect(result).toBe('');
  });

  it('trims whitespace and normalizes', async () => {
    mockedGetMyGeminiKey.mockResolvedValue(`  ${BYO_KEY}  `);
    mockedGetActiveProviderConfig.mockResolvedValue(null);
    const result = await resolveAiKey();
    expect(result).toBe(BYO_KEY);
  });

  it('every AI consumer file imports resolveAiKey (no duplicate chains)', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const consumers = [
      'src/app/api/ai/chat/route.ts',
      'src/app/api/studio/ai/chat/route.ts',
      'src/app/api/r1/welcome/generate/route.ts',
      'src/app/api/tower/exercise/route.ts',
      'src/lib/lessons/llm.ts',
    ];
    for (const rel of consumers) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      const usesResolver =
        src.includes("from '@/lib/ai/resolve-key'") || src.includes('from "@/lib/ai/resolve-key"') || src.includes('resolveAiKey');
      expect(usesResolver, `${rel} must use centralized resolveAiKey`).toBe(true);
    }
  });

  it('no consumer (except resolve-key itself) directly calls getMyGeminiKey inline chain', async () => {
    const fs = await import('node:fs');
    const path = await import('node:path');
    const consumers = [
      'src/app/api/ai/chat/route.ts',
      'src/app/api/studio/ai/chat/route.ts',
      'src/app/api/tower/exercise/route.ts',
    ];
    for (const rel of consumers) {
      const src = fs.readFileSync(path.join(process.cwd(), rel), 'utf8');
      // These consumers should NOT have an inline "process.env.GEMINI_API_KEY || (await getMyGeminiKey())" chain
      const hasInlineEnvAndByo =
        src.includes('process.env.GEMINI_API_KEY') && src.includes('getMyGeminiKey');
      expect(hasInlineEnvAndByo, `${rel} must not contain inline GEMINI_API_KEY + getMyGeminiKey chain (use resolver)`).toBe(false);
    }
  });
});
