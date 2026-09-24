import { describe, expect, it } from 'vitest';
import { COMPONENT_KINDS } from '../schema';
import { buildCapabilityPrompt, getAllowedContexts, getComponentDef, getContentRequirements, listComponentDefs } from '../registry';
import { buildAgentSystemPrompt } from './prompts';

describe('agent capability registry', () => {
  it('covers every registered kind with requirements and contexts', () => {
    for (const kind of COMPONENT_KINDS) {
      expect(getContentRequirements(kind).length).toBeGreaterThan(0);
      expect(getAllowedContexts(kind).length).toBeGreaterThan(0);
    }
  });

  it('specializes image slots and charts', () => {
    expect(getContentRequirements('image-slot').join(' ')).toMatch(/subject/i);
    expect(getContentRequirements('bar-chart').join(' ')).toMatch(/labels/i);
    expect(getContentRequirements('timeline').join(' ')).toMatch(/events/i);
  });

  it('generates a prompt containing every kind exactly once (no drift)', () => {
    const prompt = buildCapabilityPrompt();
    for (const kind of COMPONENT_KINDS) {
      const matches = prompt.split('\n').filter((l) => l.startsWith(`- ${kind} `));
      expect(matches).toHaveLength(1);
    }
    expect(listComponentDefs().length).toBe(COMPONENT_KINDS.length);
  });

  it('system prompt embeds registry + rules + themes', () => {
    const sys = buildAgentSystemPrompt();
    expect(sys).toContain('heading');
    expect(sys).toContain('image-slot');
    expect(sys).toContain('NEVER emit HTML');
    expect(sys).toContain('R1 Editorial');
    expect(getComponentDef('heading')).toBeTruthy();
  });
});
