import { describe, expect, it } from 'vitest';
import {
  buildDiscussionSystemPrompt, buildDiscussionUserPrompt, parseAgentDiscussion,
} from './discuss';

// A discussion turn must never be able to carry an operation, and the reply is
// rendered as plain text — so both are bounded and stripped of markup.

describe('parseAgentDiscussion', () => {
  it('accepts a plain conversational reply with no proposal', () => {
    const out = parseAgentDiscussion({ reply: 'Slide 3 has a title and two cards.', proposal: null, needsInput: null });
    expect(out.reply).toContain('Slide 3');
    expect(out.proposal).toBeNull();
    expect(out.needsInput).toBeNull();
  });

  it('accepts a self-contained proposal', () => {
    const out = parseAgentDiscussion({
      reply: 'I will drop the secondary card and raise the title size.',
      proposal: { intent: 'On slide 2 delete the secondary card and set the title to 64px', steps: ['Delete card', 'Retitle'], destructive: false },
      needsInput: null,
    });
    expect(out.proposal?.intent).toContain('slide 2');
    expect(out.proposal?.steps).toHaveLength(2);
  });

  it('carries a blocking question', () => {
    const out = parseAgentDiscussion({ reply: 'Which slide?', proposal: null, needsInput: 'Which slide should I redesign?' });
    expect(out.needsInput).toContain('redesign');
  });

  it('rejects an empty or oversized reply', () => {
    expect(() => parseAgentDiscussion({ reply: '   ' })).toThrow();
    expect(() => parseAgentDiscussion({ reply: 'x'.repeat(2100) })).toThrow();
  });

  it('rejects an envelope carrying operations — discussion cannot mutate', () => {
    expect(() =>
      parseAgentDiscussion({ reply: 'done', proposal: null, needsInput: null, operations: [{ op: 'delete_slide', slideId: 's1' }] }),
    ).toThrow();
  });

  it('rejects injected markup in the reply or the proposal', () => {
    expect(() => parseAgentDiscussion({ reply: '<script>alert(1)</script>', proposal: null, needsInput: null })).toThrow();
    expect(() =>
      parseAgentDiscussion({ reply: 'ok', proposal: { intent: '<img src="x" onerror="alert(1)">', steps: [], destructive: false }, needsInput: null }),
    ).toThrow();
  });
});

describe('discussion prompts', () => {
  it('states the discussion contract on top of the operation contract', () => {
    const prompt = buildDiscussionSystemPrompt('BASE');
    expect(prompt).toContain('BASE');
    expect(prompt).toContain('DISCUSSION mode');
    expect(prompt).toContain('MUST NOT emit operations');
  });

  it('carries the recent transcript and the presentation context', () => {
    const prompt = buildDiscussionUserPrompt(
      'make it minimal',
      { slideCount: 3 },
      [
        { role: 'user', text: 'this slide feels busy' },
        { role: 'agent', text: 'I suggest removing the secondary card' },
      ],
    );
    expect(prompt).toContain('USER: this slide feels busy');
    expect(prompt).toContain('AGENT: I suggest removing the secondary card');
    expect(prompt).toContain('make it minimal');
    expect(prompt).toContain('"slideCount":3');
  });
});
