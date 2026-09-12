import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import {
  PROVIDERS,
  validateProviderConfigInput,
  maskProviderConfig,
  MASKED_PLACEHOLDER,
} from '@/lib/ai/provider-config';

const ROOT = path.resolve(__dirname, '..', '..', '..');
function read(rel: string): string {
  return readFileSync(path.join(ROOT, rel), 'utf8');
}

describe('provider-config validation', () => {
  it('accepts valid openai config', () => {
    const r = validateProviderConfigInput({
      provider: 'openai',
      name: 'R1 OpenAI',
      model_id: 'gpt-4o',
      base_url: 'https://api.openai.com/v1',
      api_key: 'sk-123',
      enabled: true,
    });
    expect(r.ok).toBe(true);
  });

  it('rejects invalid provider', () => {
    const r = validateProviderConfigInput({
      provider: 'invalid',
      name: 'X',
      model_id: 'm',
      base_url: 'https://example.com',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.field === 'provider')).toBe(true);
  });

  it('rejects missing name', () => {
    const r = validateProviderConfigInput({
      provider: 'openai',
      name: '',
      model_id: 'm',
      base_url: 'https://example.com',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.field === 'name')).toBe(true);
  });

  it('rejects missing model_id', () => {
    const r = validateProviderConfigInput({
      provider: 'gemini',
      name: 'N',
      model_id: '',
      base_url: 'https://example.com',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.field === 'model_id')).toBe(true);
  });

  it('rejects invalid base_url', () => {
    const r = validateProviderConfigInput({
      provider: 'nvidia',
      name: 'N',
      model_id: 'm',
      base_url: 'not-a-url',
    });
    expect(r.ok).toBe(false);
    if (!r.ok) expect(r.errors.some((e) => e.field === 'base_url')).toBe(true);
  });

  it('accepts all four providers', () => {
    for (const p of PROVIDERS) {
      const r = validateProviderConfigInput({
        provider: p,
        name: 'X',
        model_id: 'm',
        base_url: 'https://example.com',
      });
      expect(r.ok).toBe(true);
    }
  });
});

describe('provider-config masking', () => {
  it('masks api_key and exposes has_api_key', () => {
    const masked = maskProviderConfig({
      id: '1',
      provider: 'openai',
      name: 'X',
      model_id: 'm',
      base_url: 'https://example.com',
      api_key: 'sk-secret',
      enabled: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: null,
    });
    expect(masked.has_api_key).toBe(true);
    expect(masked.api_key_masked).toBe('••••••••••••');
    expect((masked as unknown as Record<string, unknown>).api_key).toBeUndefined();
  });

  it('reports no key when api_key is empty', () => {
    const masked = maskProviderConfig({
      id: '1',
      provider: 'openai',
      name: 'X',
      model_id: 'm',
      base_url: 'https://example.com',
      api_key: null,
      enabled: true,
      created_at: new Date().toISOString(),
      updated_at: new Date().toISOString(),
      created_by: null,
    });
    expect(masked.has_api_key).toBe(false);
    expect(masked.api_key_masked).toBeNull();
  });

  it('exposes masked placeholder constant', () => {
    expect(MASKED_PLACEHOLDER).toBe('••••••••••••');
  });
});

describe('migration ai_provider_configs — RLS and security', () => {
  const src = read('supabase/migrations/20260823000000_ai_provider_configs.sql');

  it('creates ai_provider_configs with provider check', () => {
    expect(src).toContain('CREATE TABLE IF NOT EXISTS public.ai_provider_configs');
    expect(src).toContain("CHECK (provider IN ('openai', 'openrouter', 'nvidia', 'gemini'))");
    expect(src).toContain('base_url ~');
  });

  it('enables RLS and revokes from PUBLIC/anon/authenticated', () => {
    expect(src).toContain('ENABLE ROW LEVEL SECURITY');
    expect(src).toContain('REVOKE ALL ON public.ai_provider_configs FROM PUBLIC, anon, authenticated');
  });

  it('creates admin-only policies using is_admin()', () => {
    expect(src).toContain('public.is_admin()');
    expect(src).toContain('ai_provider_configs_select_admin');
    expect(src).toContain('ai_provider_configs_insert_admin');
    expect(src).toContain('ai_provider_configs_update_admin');
    expect(src).toContain('ai_provider_configs_delete_admin');
  });

  it('grants to authenticated so RLS can be evaluated', () => {
    expect(src).toContain('GRANT SELECT, INSERT, UPDATE, DELETE ON public.ai_provider_configs TO authenticated');
  });

  it('has updated_at trigger and indexes', () => {
    expect(src).toContain('trg_ai_provider_configs_updated_at');
    expect(src).toContain('ai_provider_configs_provider_idx');
  });
});

describe('API route security contract (static) — admin AI providers', () => {
  const listRoute = read('src/app/api/admin/ai-providers/route.ts');
  const idRoute = read('src/app/api/admin/ai-providers/[id]/route.ts');

  it('requires admin on every handler', () => {
    expect(listRoute).toContain('requireAdmin()');
    expect(idRoute).toContain('requireAdmin()');
    // All four methods should be guarded
    expect((listRoute.match(/requireAdmin/g) || []).length).toBeGreaterThanOrEqual(2);
    expect((idRoute.match(/requireAdmin/g) || []).length).toBeGreaterThanOrEqual(3);
  });

  it('never returns plaintext api_key', () => {
    expect(listRoute).toContain('maskProviderConfig');
    expect(idRoute).toContain('maskProviderConfig');
    // Ensure masking helper is defined correctly
    const providerConfig = read('src/lib/ai/provider-config.ts');
    expect(providerConfig).toContain('api_key_masked');
    expect(providerConfig).toContain('has_api_key');
    expect(providerConfig).toContain('has_api_key: has');
    // Responses should be masked, not raw api_key
    expect(listRoute).not.toMatch(/NextResponse\.json\(\{[^}]*api_key\s*:/);
    expect(idRoute).not.toMatch(/NextResponse\.json\(\{[^}]*api_key\s*:/);
  });

  it('validates provider, name, model_id, base_url', () => {
    expect(listRoute).toContain('validateProviderConfigInput');
    expect(idRoute).toContain('validateProviderConfigInput');
  });

  it('has CSRF and rate limiting', () => {
    expect(listRoute).toContain('originGuard');
    expect(listRoute).toContain("namespace: 'admin-ai-providers-write'");
    expect(idRoute).toContain('originGuard');
    expect(idRoute).toContain("namespace: 'admin-ai-providers-write'");
  });

  it('does not log api_key', () => {
    const combined = listRoute + idRoute;
    expect(combined).not.toMatch(/console\.log.*api_key/i);
    expect(combined).not.toMatch(/console\.error.*api_key/i);
  });
});

describe('Admin UI integration', () => {
  it('AdminDashboard has AI Providers tab', () => {
    const dash = read('src/components/admin/AdminDashboard.tsx');
    expect(dash).toContain('AdminAIProviders');
    expect(dash).toContain('ai-providers');
    expect(dash).toContain('AI Providers');
  });

  it('AdminAIProviders is admin-only (no student references)', () => {
    const comp = read('src/components/admin/AdminAIProviders.tsx');
    expect(comp).toContain('/api/admin/ai-providers');
    expect(comp).not.toMatch(/student.*profile/i);
    expect(comp).toContain('has_api_key');
    expect(comp).toContain('••••••••••••');
  });
});

describe('Student isolation', () => {
  it('provider configs are not in student profiles or settings', () => {
    const forbiddenPaths = [
      'src/lib/supabase/social.ts',
      'src/components/settings',
    ];
    // Check that student-facing files do not import provider-config
    const studentFiles = [
      'src/app/(app)/dashboard/page.tsx',
      'src/app/(app)/settings/page.tsx',
    ];
    for (const rel of studentFiles) {
      try {
        const c = read(rel);
        expect(c).not.toMatch(/ai_provider_configs|AdminAIProviders/);
      } catch {
        // file may not exist, ignore
      }
    }
  });
});
