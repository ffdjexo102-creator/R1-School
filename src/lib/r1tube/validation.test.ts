import { describe, expect, it } from 'vitest';
import {
  createVideoSchema,
  discoveryQuerySchema,
  importVideoSchema,
  moderationSchema,
  priceCentsSchema,
  recordViewSchema,
  rewardPolicySchema,
  sanitizeSearchTerm,
  updateVideoSchema,
} from './validation';

const ID = 'dQw4w9WgXcQ';

describe('priceCentsSchema', () => {
  it('enforces the 1–10 MAD band in integer cents', () => {
    expect(priceCentsSchema.parse(100)).toBe(100);
    expect(priceCentsSchema.parse(1000)).toBe(1000);
    expect(priceCentsSchema.safeParse(99).success).toBe(false);
    expect(priceCentsSchema.safeParse(1001).success).toBe(false);
    expect(priceCentsSchema.safeParse(150.5).success).toBe(false); // no fractional cents
    expect(priceCentsSchema.safeParse(-100).success).toBe(false);
    expect(priceCentsSchema.safeParse(0).success).toBe(false);
  });
});

describe('createVideoSchema', () => {
  const hostedFree = {
    title: 'Algebra basics',
    description: 'A lesson',
    mediaKind: 'hosted',
    accessMode: 'free',
  };

  it('accepts a free hosted draft', () => {
    const parsed = createVideoSchema.parse(hostedFree);
    expect(parsed.accessMode).toBe('free');
    expect(parsed.priceCents).toBeUndefined();
  });

  it('requires a price for paid videos', () => {
    const result = createVideoSchema.safeParse({ ...hostedFree, accessMode: 'paid' });
    expect(result.success).toBe(false);
  });

  it('accepts a paid hosted video with a valid price', () => {
    const parsed = createVideoSchema.parse({
      ...hostedFree,
      accessMode: 'paid',
      priceCents: 500,
    });
    expect(parsed.priceCents).toBe(500);
  });

  it('rejects a paid video priced outside the band', () => {
    expect(
      createVideoSchema.safeParse({ ...hostedFree, accessMode: 'paid', priceCents: 10_000 })
        .success
    ).toBe(false);
  });

  it('requires an external URL for external videos', () => {
    const result = createVideoSchema.safeParse({
      title: 'Imported lecture',
      description: '',
      mediaKind: 'external',
      accessMode: 'free',
    });
    expect(result.success).toBe(false);
  });

  it('accepts an external YouTube import', () => {
    const parsed = createVideoSchema.parse({
      title: 'Imported lecture',
      description: '',
      mediaKind: 'external',
      accessMode: 'free',
      externalUrl: `https://www.youtube.com/watch?v=${ID}`,
    });
    expect(parsed.mediaKind).toBe('external');
  });

  it('enforces title length bounds', () => {
    expect(createVideoSchema.safeParse({ ...hostedFree, title: 'ab' }).success).toBe(false);
    expect(createVideoSchema.safeParse({ ...hostedFree, title: 'a'.repeat(181) }).success).toBe(
      false
    );
  });

  it('defaults the description and rejects unknown media kinds', () => {
    expect(
      createVideoSchema.parse({
        title: 'No description given',
        mediaKind: 'hosted',
        accessMode: 'free',
      }).description
    ).toBe('');
    expect(
      createVideoSchema.safeParse({ ...hostedFree, mediaKind: 'iframe' as 'hosted' }).success
    ).toBe(false);
  });
});

describe('updateVideoSchema', () => {
  it('rejects an empty patch', () => {
    expect(updateVideoSchema.safeParse({}).success).toBe(false);
  });

  it('accepts a partial patch', () => {
    expect(updateVideoSchema.parse({ title: 'New title' }).title).toBe('New title');
    expect(updateVideoSchema.parse({ priceCents: 300 }).priceCents).toBe(300);
  });
});

describe('importVideoSchema', () => {
  it('bounds the URL length', () => {
    expect(importVideoSchema.safeParse({ url: `https://youtu.be/${ID}` }).success).toBe(true);
    expect(importVideoSchema.safeParse({ url: '' }).success).toBe(false);
  });
});

describe('recordViewSchema', () => {
  it('accepts sane watch durations only', () => {
    expect(recordViewSchema.parse({ watchSeconds: 30 }).watchSeconds).toBe(30);
    expect(recordViewSchema.safeParse({ watchSeconds: -1 }).success).toBe(false);
    expect(recordViewSchema.safeParse({ watchSeconds: 100_000 }).success).toBe(false);
    expect(recordViewSchema.safeParse({ watchSeconds: 30.5 }).success).toBe(true);
  });
});

describe('rewardPolicySchema', () => {
  it('accepts the seeded policy shape', () => {
    const parsed = rewardPolicySchema.parse({
      rateCentsPer1000Views: 500,
      effectiveFrom: '2026-10-01',
    });
    expect(parsed.rateCentsPer1000Views).toBe(500);
  });

  it('rejects malformed dates and zero rates', () => {
    expect(
      rewardPolicySchema.safeParse({ rateCentsPer1000Views: 500, effectiveFrom: '10/01/2026' })
        .success
    ).toBe(false);
    expect(
      rewardPolicySchema.safeParse({ rateCentsPer1000Views: 0, effectiveFrom: '2026-10-01' })
        .success
    ).toBe(false);
  });
});

describe('moderationSchema', () => {
  it('allows only the documented actions', () => {
    expect(
      moderationSchema.safeParse({ videoId: crypto.randomUUID(), action: 'approve' }).success
    ).toBe(true);
    expect(
      moderationSchema.safeParse({ videoId: crypto.randomUUID(), action: 'delete_forever' })
        .success
    ).toBe(false);
  });
});

describe('discoveryQuerySchema', () => {
  it('coerces and caps the limit', () => {
    expect(discoveryQuerySchema.parse({ limit: '24' }).limit).toBe(24);
    expect(discoveryQuerySchema.safeParse({ limit: '500' }).success).toBe(false);
    expect(discoveryQuerySchema.safeParse({ limit: '0' }).success).toBe(false);
  });

  it('validates the sort enum', () => {
    expect(discoveryQuerySchema.parse({ sort: 'popular' }).sort).toBe('popular');
    expect(discoveryQuerySchema.safeParse({ sort: 'cheapest' }).success).toBe(false);
  });
});

describe('sanitizeSearchTerm', () => {
  it('passes ordinary queries through, collapsing whitespace', () => {
    expect(sanitizeSearchTerm('quadratic  equations')).toBe('quadratic equations');
    expect(sanitizeSearchTerm('  trigonometry ')).toBe('trigonometry');
  });

  it('strips PostgREST filter metacharacters', () => {
    expect(sanitizeSearchTerm('x),status.eq.published,(')).toBe('x status.eq.published');
    expect(sanitizeSearchTerm('a(b)c')).toBe('a b c');
  });

  it('strips ILIKE wildcards so one character cannot match everything', () => {
    expect(sanitizeSearchTerm('%')).toBe('');
    expect(sanitizeSearchTerm('a_b%c')).toBe('a b c');
  });

  it('bounds length and rejects non-strings', () => {
    expect(sanitizeSearchTerm('a'.repeat(500))).toHaveLength(120);
    expect(sanitizeSearchTerm(null)).toBe('');
    expect(sanitizeSearchTerm(42)).toBe('');
  });
});
