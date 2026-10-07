// ─── intent-spec: length safety + requirement preservation ──────────────────
import { describe, expect, it } from 'vitest';
import {
  INTENT_MAX,
  MAX_REQUIREMENTS,
  REQUIREMENT_ITEM_MAX,
  clampIntent,
  extractRequirements,
  packIntent,
  renderRequirementList,
} from './intent-spec';

describe('clampIntent', () => {
  it('leaves short requests alone and caps only beyond the transport bound', () => {
    expect(clampIntent('short')).toBe('short');
    expect(clampIntent('x'.repeat(INTENT_MAX))).toHaveLength(INTENT_MAX);
    expect(clampIntent('x'.repeat(INTENT_MAX + 500))).toHaveLength(INTENT_MAX);
  });
});

describe('extractRequirements', () => {
  it('turns sentences into requirements', () => {
    const reqs = extractRequirements('Make it dark. Use only two colors. Add a chart of revenue by quarter.');
    expect(reqs).toEqual([
      'Make it dark.',
      'Use only two colors.',
      'Add a chart of revenue by quarter.',
    ]);
  });

  it('strips list markers and keeps numbered items', () => {
    const reqs = extractRequirements('- audience is executives\n2) timeline of 5 slides');
    expect(reqs).toEqual(['audience is executives', 'timeline of 5 slides']);
  });

  it('dedupes repeats case-insensitively while keeping order', () => {
    const reqs = extractRequirements('No emoji anywhere.\nno emoji anywhere!\nKeep it minimal.');
    expect(reqs).toHaveLength(2);
    expect(reqs[1]).toBe('Keep it minimal.');
  });

  it('splits over-long items at clause edges instead of cutting mid-word', () => {
    const clause = `use a restrained palette of navy and cream, with generous whitespace, serif headlines, sans-serif body copy, and a single accent colour for data highlights; keep every slide to one idea, never centre long paragraphs, always anchor numbers to the left axis, and reserve the accent hue for charts only, ${'because restraint is the brief, and restraint must survive every slide, '.repeat(6)}end with a clear recommendation.`;
    expect(clause.length).toBeGreaterThan(REQUIREMENT_ITEM_MAX);
    const reqs = extractRequirements(clause);
    expect(reqs.length).toBeGreaterThan(1);
    for (const r of reqs) expect(r.length).toBeLessThanOrEqual(REQUIREMENT_ITEM_MAX);
    expect(reqs.join(' ')).toContain('navy and cream');
    expect(reqs.join(' ')).toContain('data highlights');
  });

  it('caps pathological requests at the extraction bound', () => {
    const reqs = extractRequirements(Array.from({ length: 500 }, (_, i) => `Requirement number ${i} about the deck.`).join('\n'));
    expect(reqs).toHaveLength(MAX_REQUIREMENTS);
  });

  it('ignores junk shorter than five characters', () => {
    expect(extractRequirements('ok\nhi\nMake the charts bigger')).toEqual(['Make the charts bigger']);
  });
});

describe('renderRequirementList', () => {
  it('numbers requirements and handles the empty case', () => {
    expect(renderRequirementList(['a', 'b'])).toBe('1. a\n2. b');
    expect(renderRequirementList([])).toBe('(none stated)');
  });
});

describe('packIntent', () => {
  it('returns the request verbatim when it fits the budget', () => {
    const src = 'Short request with requirements.';
    expect(packIntent(src, 500)).toBe(src);
  });

  it('preserves every requirement when the request has to be abridged', () => {
    const requirements = [
      'Cover the 1876 Congress of Berlin in detail.',
      'Audience: first-year history students.',
      'Exactly 7 slides.',
      'Animate the map reveal with a stagger.',
      'No stock photo of diplomats shaking hands.',
    ];
    const filler = 'Some long context prose about the Ottoman decline that runs on and on and on. '.repeat(80);
    const src = `${requirements.join(' ')} ${filler}`;
    const packed = packIntent(src, 1500);

    expect(packed.length).toBeLessThan(src.length);
    expect(packed).toContain('REQUIREMENTS (verbatim, complete)');
    for (const r of requirements) expect(packed).toContain(r);
    // Abridgement is declared, not silent.
    expect(packed).toContain('abridged');
  });

  it('never drops requirements even under a tiny budget', () => {
    const src = 'First requirement about layout.\nSecond requirement about charts of 1876 trade.\nThird requirement about motion.';
    const packed = packIntent(src, 400);
    expect(packed).toContain('First requirement about layout.');
    expect(packed).toContain('Second requirement about charts of 1876 trade.');
    expect(packed).toContain('Third requirement about motion.');
  });
});
