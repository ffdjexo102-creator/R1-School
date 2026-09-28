import { describe, expect, it } from 'vitest';
import { isExecutionCommand } from './execution';

// The rule that keeps a working agent from talking forever: once a plan is
// agreed, a short imperative means EXECUTE. Everything else — including a
// question, a long request, or an imperative with nothing agreed — must stay a
// discussion.

const AGREED = true;
const NOTHING_AGREED = false;

describe('isExecutionCommand', () => {
  it('recognises the canonical execution commands', () => {
    for (const text of [
      'do it',
      'Do it.',
      'yes, do that',
      'yep do it',
      'ok',
      'okay!',
      'go ahead',
      'apply this',
      'execute',
      'build it',
      'change it',
      'implement this',
      "let's do it",
      'run it',
      'ship it',
      'proceed',
      'confirm',
    ]) {
      expect(isExecutionCommand(text, AGREED).execute, text).toBe(true);
    }
  });

  it('never executes when nothing has been agreed', () => {
    for (const text of ['do it', 'go ahead', 'apply this', 'yes']) {
      expect(isExecutionCommand(text, NOTHING_AGREED).execute, text).toBe(false);
    }
  });

  it('does not treat questions as execution commands', () => {
    for (const text of [
      'do it?',
      'should I do it?',
      'can you do it',
      'what do you think?',
      'why is the title too big?',
    ]) {
      expect(isExecutionCommand(text, AGREED).execute, text).toBe(false);
    }
  });

  it('leaves real requests as discussion', () => {
    for (const text of [
      'make this slide more minimal',
      'add a slide about the timeline',
      'I want a consistent colour system, use the same accent everywhere please and keep the charts readable',
      'change the heading to charcoal and shrink the subtitle',
      '',
      '   ',
    ]) {
      expect(isExecutionCommand(text, AGREED).execute, text).toBe(false);
    }
  });

  it('reports the phrase it matched so the transcript can label the action', () => {
    const hit = isExecutionCommand('  Do it.  ', AGREED);
    expect(hit.execute).toBe(true);
    expect(hit.phrase).toBe('Do it.');
    expect(isExecutionCommand('do it', AGREED).phrase).toBe('do it');
  });
});
