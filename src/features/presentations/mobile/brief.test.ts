// The brief is the part of the phone generator that decides something BEFORE a
// request exists, so it is where a wrong decision costs real money: a two-word
// topic would otherwise spend a full generation round-trip, a mis-parsed slide
// count would silently give the server the wrong token budget, and a title
// derived from a whole paragraph would be unusable in the deck list.

import { describe, expect, it } from 'vitest';
import {
  BRIEF_STYLES,
  DEFAULT_SLIDE_COUNT,
  SLIDE_COUNT_MAX,
  SLIDE_COUNT_MIN,
  SLIDE_COUNT_OPTIONS,
  STYLE_DIRECTIVES,
  TOPIC_MAX,
  TOPIC_MIN,
  clampSlideCount,
  composeIntent,
  countsLine,
  deriveTitle,
  emptyBrief,
  errorMessages,
  formatElapsed,
  isTopicValid,
  oneLine,
  readQuality,
  summaryCounts,
  summaryLines,
  topicProblem,
} from './brief';

describe('topic validation', () => {
  it('refuses an empty or whitespace-only topic', () => {
    expect(topicProblem('')).toBe('empty');
    expect(topicProblem('   \n\t ')).toBe('empty');
  });

  it('refuses a topic too short to describe a deck', () => {
    expect(topicProblem('hi')).toBe('tooShort');
    expect(topicProblem('a'.repeat(TOPIC_MIN - 1))).toBe('tooShort');
    expect(isTopicValid('a'.repeat(TOPIC_MIN))).toBe(true);
  });

  it('refuses a topic past the input ceiling', () => {
    expect(topicProblem('a'.repeat(TOPIC_MAX))).toBe(null);
    expect(topicProblem('a'.repeat(TOPIC_MAX + 1))).toBe('tooLong');
  });

  it('counts the collapsed single line, not the raw whitespace', () => {
    // Ten characters of words, spread over three lines, is a usable topic.
    expect(isTopicValid('the\n  ottoman\n   empire')).toBe(true);
  });
});

describe('oneLine', () => {
  it('collapses every run of whitespace to a single space', () => {
    expect(oneLine('  a\n\n b\tc  ')).toBe('a b c');
    expect(oneLine(undefined as unknown as string)).toBe('');
  });
});

describe('deriveTitle', () => {
  it('keeps the writer’s capitalisation', () => {
    expect(deriveTitle('The Ottoman Empire')).toBe('The Ottoman Empire');
  });

  it('stops at the first sentence', () => {
    expect(deriveTitle('Photosynthesis. How plants make energy.')).toBe('Photosynthesis');
  });

  it('trims trailing punctuation and dashes', () => {
    expect(deriveTitle('Cellular respiration — ')).toBe('Cellular respiration');
  });

  it('truncates at a word boundary when the topic is long', () => {
    const long = `${'photosynthesis '.repeat(12)}in plants`;
    const title = deriveTitle(long);
    expect(title.length).toBeLessThanOrEqual(90);
    expect(title.endsWith('…')).toBe(true);
    expect(title).not.toMatch(/photosynthes…$/);
  });

  it('still returns something for one very long unbreakable word', () => {
    const title = deriveTitle('x'.repeat(300));
    expect(title.length).toBeGreaterThan(40);
    expect(title.endsWith('…')).toBe(true);
  });

  it('is empty for an empty topic rather than a placeholder', () => {
    expect(deriveTitle('   ')).toBe('');
  });
});

describe('slide count', () => {
  it('clamps to the range the route accepts', () => {
    expect(clampSlideCount(0)).toBe(SLIDE_COUNT_MIN);
    expect(clampSlideCount(999)).toBe(SLIDE_COUNT_MAX);
    expect(clampSlideCount(7.4)).toBe(7);
    expect(clampSlideCount(Number.NaN)).toBe(DEFAULT_SLIDE_COUNT);
  });

  it('offers exactly four choices, all inside the range', () => {
    expect([...SLIDE_COUNT_OPTIONS]).toEqual([4, 6, 8, 12]);
    for (const n of SLIDE_COUNT_OPTIONS) {
      expect(n).toBeGreaterThanOrEqual(SLIDE_COUNT_MIN);
      expect(n).toBeLessThanOrEqual(SLIDE_COUNT_MAX);
    }
  });
});

describe('composeIntent', () => {
  const brief = { ...emptyBrief('English'), topic: 'The Ottoman Empire', slideCount: 8 };

  it('always states the slide count, because the route sizes its token budget from it', () => {
    // The route reads `/(\d+)\s*-?\s*slides?/i` out of the intent to pick the
    // generation budget; an intent without it falls back to the 6k short-deck
    // budget and a long deck gets truncated instead of generated.
    expect(composeIntent(brief)).toMatch(/8-slide/);
    expect(composeIntent({ ...brief, slideCount: 12 })).toMatch(/12-slide/);
  });

  it('omits optional fields the reader left blank instead of sending empty constraints', () => {
    const intent = composeIntent(brief);
    expect(intent).not.toContain('Audience:');
    expect(intent).not.toContain('Goal:');
    expect(intent).toContain('Write every slide in English.');
  });

  it('includes the optional fields verbatim when the reader supplied them', () => {
    const intent = composeIntent({
      ...brief,
      audience: 'first-year undergraduates',
      purpose: 'prepare for the midterm',
    });
    expect(intent).toContain('Audience: first-year undergraduates.');
    expect(intent).toContain('Goal: prepare for the midterm.');
  });

  it('names the story op so the deck records its own metadata', () => {
    expect(composeIntent(brief)).toContain('set_deck_story');
  });

  it('translates every offered style into a real directive', () => {
    for (const style of BRIEF_STYLES) {
      const intent = composeIntent({ ...brief, style });
      expect(intent).toContain(STYLE_DIRECTIVES[style]);
    }
  });

  it('collapses a multi-line topic so the sentence stays one instruction', () => {
    expect(composeIntent({ ...brief, topic: 'The\n Ottoman   Empire' })).toContain(
      'about: The Ottoman Empire',
    );
  });

  it('clamps an out-of-range slide count rather than lying to the reader', () => {
    expect(composeIntent({ ...brief, slideCount: 500 })).toContain(`${SLIDE_COUNT_MAX}-slide`);
  });
});

describe('reading a real result back', () => {
  it('prefers the server’s own summary lines', () => {
    const lines = summaryLines({ lines: ['Create 8 slides', 'Add 31 elements'], createdSlides: 8 });
    expect(lines).toEqual(['Create 8 slides', 'Add 31 elements']);
  });

  it('falls back to the operation counters when the server sent no lines', () => {
    const lines = summaryLines({ createdSlides: 2, createdElements: 5, modifiedElements: 1 });
    expect(lines).toEqual(['Create 2 slides', 'Add 5 elements', 'Modify 1 element']);
  });

  it('never invents a line for a run that changed nothing', () => {
    expect(summaryLines({})).toEqual([]);
    expect(summaryLines(null)).toEqual([]);
  });

  it('caps the fallback list so a long run cannot push the card off a phone', () => {
    expect(summaryLines({ lines: Array.from({ length: 40 }, (_, i) => `line ${i}`) })).toHaveLength(6);
  });

  it('totals created / modified / deleted into one compact ledger', () => {
    const counts = summaryCounts({ createdSlides: 2, createdElements: 3, modifiedElements: 4, deletedElements: 1 });
    expect(counts).toEqual({ created: 5, modified: 4, deleted: 1 });
    expect(countsLine(counts)).toBe('+5  ~4  −1');
  });

  it('prints an empty ledger rather than a row of nothing', () => {
    expect(countsLine(summaryCounts(null))).toBe('');
  });

  it('tolerates a missing or non-numeric quality report', () => {
    expect(readQuality(undefined)).toBeNull();
    expect(readQuality('nope')).toBeNull();
    const q = readQuality({ passes: 2, remaining: 1, inspected: 5, notes: ['a'] });
    expect(q).toMatchObject({ passes: 2, remaining: 1, inspected: 5 });
    expect(q?.requirements).toBeUndefined();
  });

  it('surfaces unmet requirements only when the server reported some', () => {
    const q = readQuality({ passes: 1, requirements: { checked: 4, unmet: ['a chart', 'a source'] } });
    expect(q?.requirements).toEqual({ checked: 4, unmet: ['a chart', 'a source'] });
  });
});

describe('error surfacing', () => {
  it('shows the server’s own messages', () => {
    const msgs = errorMessages({ errors: [{ message: 'No key configured.' }] }, 401, 'fallback');
    expect(msgs).toEqual(['No key configured.']);
  });

  it('keeps the status code visible when the body said nothing', () => {
    expect(errorMessages(null, 504, 'The agent gave up')).toEqual(['The agent gave up (504).']);
  });
});

describe('formatElapsed', () => {
  it('reports a real elapsed reading as m:ss', () => {
    expect(formatElapsed(0)).toBe('0:00');
    expect(formatElapsed(9_400)).toBe('0:09');
    expect(formatElapsed(65_000)).toBe('1:05');
    expect(formatElapsed(-5)).toBe('0:00');
  });
});