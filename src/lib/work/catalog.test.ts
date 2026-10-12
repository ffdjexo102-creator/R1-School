import { describe, expect, it } from 'vitest';
import { readFileSync } from 'node:fs';
import path from 'node:path';
import { WORK_MODEL_CATALOG, engineModel, resolveAllowedModel } from '@/lib/work/catalog';

const ROOT = path.resolve(__dirname, '..', '..', '..');

// G: the catalog never copies the user's local OpenCode configuration,
// no matter what providers/models it contains.
describe('catalog independence from user config', () => {
  it('does not read engine providers, Zen HTTP, or registries', () => {
    const src = readFileSync(path.join(ROOT, 'src/lib/work/catalog.ts'), 'utf8');
    expect(src).not.toContain('config.providers');
    expect(src).not.toContain('getWorkClient');
    expect(src).not.toContain('opencode.ai/zen');
    expect(src).not.toContain('models.dev');
    expect(src).not.toContain('fetch(');
  });
});

// R1 Work controlled catalog: exactly the four approved OpenCode Zen Free
// models — never the user's local OpenCode configuration.

describe('WORK_MODEL_CATALOG', () => {
  it('H/I: contains exactly the four approved models with exact names', () => {
    expect(WORK_MODEL_CATALOG.map((m) => m.label)).toEqual([
      'Muse Spark 1.2',
      'Muse Spark 1.3',
      'Big Pickle',
      'Nemotron 3 Ultra',
    ]);
  });

  it('maps to the verified OpenCode Zen provider/model identifiers', () => {
    expect(WORK_MODEL_CATALOG.map((m) => `${m.providerID}/${m.modelID}`)).toEqual([
      'opencode/muse-spark-1.2',
      'opencode/muse-spark-1.3',
      'opencode/big-pickle',
      'opencode/nemotron-3-ultra-free',
    ]);
  });

  it('J: contains no lookalikes, paid, or foreign models', () => {
    const ids = WORK_MODEL_CATALOG.map((m) => m.id).join('\n');
    expect(ids).not.toMatch(/gpt|claude(?!-)|gemini|contributor-free|lightning|codex/i);
    expect(WORK_MODEL_CATALOG).toHaveLength(4);
  });
});

describe('resolveAllowedModel', () => {
  it('K: rejects GPT/Claude/Gemini/paid/local/unknown ids', () => {
    for (const bad of [
      'gpt-5.3-codex-spark',
      'claude-opus-5',
      'gemini-3.1-pro',
      'muse-spark-1.3-contributor-free',
      'nemotron-3.5-lightning-free',
      'Nemotron 3 Ultra',
      'big pickle',
      'opencode/gpt-5',
      'anthropic/claude-opus-5',
      'custom/local-model',
    ]) {
      const res = resolveAllowedModel(bad);
      expect(res.ok, JSON.stringify(bad)).toBe(false);
      if (!res.ok) expect(res.code).toBe('invalid_model');
    }
  });

  it('empty selection pins the first approved model (never a silent default)', () => {
    for (const empty of ['', null, undefined, 42]) {
      const res = resolveAllowedModel(empty);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.model).toEqual(WORK_MODEL_CATALOG[0]);
    }
  });

  it('accepts each approved catalog id', () => {
    for (const m of WORK_MODEL_CATALOG) {
      const res = resolveAllowedModel(m.id);
      expect(res.ok).toBe(true);
      if (res.ok) expect(res.model).toEqual(m);
    }
  });

  it('accepts the opencode/<id> compound form for approved models only', () => {
    expect(resolveAllowedModel('opencode/big-pickle').ok).toBe(true);
    expect(resolveAllowedModel('opencode/gpt-5').ok).toBe(false);
    expect(resolveAllowedModel({ providerID: 'opencode', modelID: 'muse-spark-1.3' }).ok).toBe(true);
    expect(resolveAllowedModel({ providerID: 'anthropic', modelID: 'muse-spark-1.3' }).ok).toBe(false);
  });

  it('L: engineModel propagates the exact Zen identifiers', () => {
    expect(engineModel(WORK_MODEL_CATALOG[2])).toEqual({ providerID: 'opencode', modelID: 'big-pickle' });
    expect(engineModel(WORK_MODEL_CATALOG[3])).toEqual({
      providerID: 'opencode',
      modelID: 'nemotron-3-ultra-free',
    });
  });
});

// I: the approved catalog is EXACTLY these four — no more, no less, exact labels.
describe('approved four-model catalog', () => {
  it('contains exactly Muse Spark 1.2 / 1.3, Big Pickle, Nemotron 3 Ultra', () => {
    expect(WORK_MODEL_CATALOG.map((m) => m.label)).toEqual([
      'Muse Spark 1.2',
      'Muse Spark 1.3',
      'Big Pickle',
      'Nemotron 3 Ultra',
    ]);
    for (const m of WORK_MODEL_CATALOG) expect(m.providerID).toBe('opencode');
  });
});
