import { describe, expect, it } from 'vitest';
import { buildAgentUserPrompt } from './prompts';
import { buildDesignUserPrompt } from './design';
import { buildDiscussionUserPrompt } from './discuss';
import type { AgentContext } from './context';

function fakeContext(): AgentContext {
  return {
    presentationId: 'p1',
    title: 'Deck',
    slideSize: { w: 1280, h: 720 },
    theme: {},
    slideCount: 1,
    slides: [],
    currentSlide: null,
    selection: { elementIds: [], kinds: [], capabilities: [], details: [] },
  } as unknown as AgentContext;
}

describe('agent prompt reference sections (additive)', () => {
  it('omits the section when absent (backward compatible)', () => {
    const prompt = buildAgentUserPrompt('Build a deck', fakeContext());
    expect(prompt).not.toContain('ATTACHED REFERENCE FILES');
  });

  it('includes the reference section when provided', () => {
    const prompt = buildAgentUserPrompt('Build a deck', fakeContext(), undefined, 'ATTACHED REFERENCE FILES: sales data attached.');
    expect(prompt).toContain('ATTACHED REFERENCE FILES: sales data attached.');
  });

  it('threads into design prompts', () => {
    const prompt = buildDesignUserPrompt({ intent: 'Design this', referenceSection: 'REFS: doc attached' });
    expect(prompt).toContain('REFS: doc attached');
  });

  it('threads into discussion prompts', () => {
    const prompt = buildDiscussionUserPrompt('What do you think?', fakeContext(), [], 'REFS: context here');
    expect(prompt).toContain('REFS: context here');
  });
});
