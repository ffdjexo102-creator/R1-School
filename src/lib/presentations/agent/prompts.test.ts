// ─── prompt builders: requirement packing and refinement extras ─────────────
import { describe, expect, it } from 'vitest';
import { buildAgentSystemPrompt, buildAgentUserPrompt, buildRefinementUserPrompt } from './prompts';
import type { AgentContext } from './context';

const ctx = {
  selection: { elementIds: [], kinds: [], capabilities: [] },
} as unknown as AgentContext;

describe('buildAgentUserPrompt', () => {
  it('carries every requirement of a request too long to fit verbatim', () => {
    const filler = Array.from({ length: 600 }, (_, i) => `Filler sentence ${i} padding the request out for length.`).join(' ');
    const intent = `Use only two colors throughout. Include a chart of magma volume. ${filler}`;
    const prompt = buildAgentUserPrompt(intent, ctx);
    expect(prompt).toContain('REQUIREMENTS (verbatim, complete):');
    expect(prompt).toContain('1. Use only two colors throughout.');
    expect(prompt).toContain('Include a chart of magma volume.');
    expect(prompt).toMatch(/abridged for length/);
  });

  it('returns a short request verbatim', () => {
    const prompt = buildAgentUserPrompt('Retitle the first slide to Overview', ctx);
    expect(prompt).toContain('Retitle the first slide to Overview');
    expect(prompt).not.toContain('abridged for length');
  });
});

describe('buildAgentSystemPrompt', () => {
  it('states motion and anti-slop as hard rules', () => {
    const rules = buildAgentSystemPrompt();
    expect(rules).toContain('Motion is a design requirement');
    expect(rules).toContain('No generic AI slop');
    expect(rules).toContain('Never use emoji as icons');
  });
});

describe('buildRefinementUserPrompt', () => {
  it('carries requirements, unmet requirements and scene findings when given', () => {
    const text = buildRefinementUserPrompt('report', [], {
      requirements: ['Use only two colors.', 'Exactly 5 slides.'],
      unmetRequirements: ['requirement not satisfied: "Include a chart of magma volume."'],
      sceneFindings: ['scene: the headline overlaps the axis'],
      advisorySceneFindings: ['older slide 2 has low contrast'],
    });
    expect(text).toContain("THE USER'S REQUIREMENTS");
    expect(text).toContain('1. Use only two colors.');
    expect(text).toContain('UNMET REQUIREMENTS');
    expect(text).toContain('magma volume');
    expect(text).toContain('SCENE DEFECTS');
    expect(text).toContain('headline overlaps the axis');
    expect(text).toContain('ADVISORY');
    expect(text).toContain('older slide 2');
  });

  it('omits every extra section it was not given', () => {
    const text = buildRefinementUserPrompt('report', [{ kind: 'overlap', slideId: 's1', message: 'a overlaps b' }]);
    expect(text).not.toContain('UNMET REQUIREMENTS');
    expect(text).not.toContain('SCENE DEFECTS');
    expect(text).not.toContain('ADVISORY');
    expect(text).toContain('1. [overlap] a overlaps b');
  });

  it('gives the model a coherent message when inspection found nothing', () => {
    const text = buildRefinementUserPrompt('report', []);
    expect(text).toContain('geometry inspection found no separate layout defects');
  });
});
