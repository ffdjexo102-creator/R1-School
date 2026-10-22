// ─── M10 prompt enhancement layer ────────────────────────────────────────────
import { describe, expect, it, vi } from 'vitest';
import { buildFallbackSpec, enhancePrompt, renderExecutionSpec, EnhancedSpecSchema } from './enhance';
import { INTENT_MAX } from './intent-spec';
import { createPresentation } from '../schema';

vi.mock('@/lib/ai/resolve-key', () => ({ resolveAiKey: vi.fn(async () => 'test-key') }));

const transportOk = (payload: unknown) => vi.fn(async () => payload) as never;
const transportThrows = (message: string) => vi.fn(async () => { throw new Error(message); }) as never;

const goodSpec = {
  intent: 'Make a presentation about photosynthesis',
  presentationType: 'science lesson',
  audience: 'secondary school students',
  explicitRequirements: ['cover photosynthesis'],
  inferredRequirements: ['an opening hook'],
  slidePlan: ['slide 1: title', 'slide 2: the process'],
  visualSystem: 'one display size, restrained palette',
  technicalNotes: 'use a component for the title, authored code for the diagram',
  customCodeOpportunities: ['an animated chloroplast diagram'],
  qualityBar: ['no overflow'],
};

describe('deterministic fallback', () => {
  it('always produces a usable specification', () => {
    const spec = buildFallbackSpec('Make a presentation about photosynthesis', null);
    expect(spec.intent).toBe('Make a presentation about photosynthesis');
    expect(spec.slidePlan.length).toBeGreaterThan(0);
    expect(spec.qualityBar.length).toBeGreaterThan(0);
    expect(EnhancedSpecSchema.safeParse(spec).success).toBe(true);
  });

  it('honours an explicit slide count', () => {
    const spec = buildFallbackSpec('A 5 slide deck on fractions', null);
    expect(spec.slidePlan.length).toBe(5);
    expect(spec.slidePlan[0]).toContain('slide 1');
  });

  it('honours a spelled-out slide count ("four slides")', () => {
    // Root-cause regression: signals read digits only, so the fallback plan
    // fell back to a generic 3-entry plan for "four slides".
    const spec = buildFallbackSpec('Create a presentation with four slides about physics', null);
    expect(spec.slidePlan.length).toBe(4);
    expect(spec.slidePlan[0]).toContain('slide 1');
    expect(spec.slidePlan[3]).toMatch(/close/i);
  });

  it('detects the audience when the request states one', () => {
    const spec = buildFallbackSpec('Explain neural networks for first year students', null);
    expect(spec.audience).toMatch(/student/i);
  });

  it('flags custom-code opportunities only when the request hints at them', () => {
    const withInteraction = buildFallbackSpec('An interactive diagram of the water cycle', null);
    expect(withInteraction.customCodeOpportunities.length).toBeGreaterThan(0);
    const plain = buildFallbackSpec('A short deck about the school policy', null);
    expect(plain.customCodeOpportunities).toHaveLength(1);
  });

  it('respects an existing deck when editing', () => {
    const doc = { ...createPresentation('Deck'), slides: [{ ...createPresentation('x').slides[0] }] };
    const spec = buildFallbackSpec('Change the title colour', doc);
    expect(spec.intent).toBe('Change the title colour');
    expect(spec.inferredRequirements.join(' ')).toMatch(/only what the request asks/i);
  });

  it('handles a request beyond the transport cap without losing its requirements', () => {
    const filler = Array.from({ length: 800 }, (_, i) => `Filler sentence ${i} padding the request well past the cap.`).join(' ');
    const long = `Use only two colors throughout. Include a chart of magma volume. ${filler}`;
    expect(long.length).toBeGreaterThan(INTENT_MAX);
    const spec = buildFallbackSpec(long, null);
    expect(spec.intent.length).toBeLessThanOrEqual(INTENT_MAX);
    expect(spec.explicitRequirements).toContain('Use only two colors throughout.');
    expect(EnhancedSpecSchema.safeParse(spec).success).toBe(true);
  });
});

describe('enhancePrompt', () => {
  it('uses the model specification when it parses', async () => {
    const result = await enhancePrompt('Make a presentation about photosynthesis', {
      transport: transportOk(goodSpec),
    });
    expect(result.enhanced).toBe(true);
    expect(result.spec.slidePlan).toHaveLength(2);
    expect(result.spec.audience).toBe('secondary school students');
  });

  it('never lets the model replace the user\'s subject', async () => {
    const result = await enhancePrompt('Make a presentation about photosynthesis', {
      transport: transportOk({ ...goodSpec, intent: 'Make a deck about the French revolution' }),
    });
    // The original request stays authoritative in the spec.
    expect(result.spec.intent).toBe('Make a presentation about photosynthesis');
  });

  it('falls back when the model returns junk', async () => {
    const result = await enhancePrompt('Make a deck about mitosis', { transport: transportOk({ nonsense: true }) });
    expect(result.enhanced).toBe(false);
    expect(result.spec.intent).toBe('Make a deck about mitosis');
  });

  it('falls back when the model call throws, without surfacing an error', async () => {
    const result = await enhancePrompt('Make a deck about mitosis', { transport: transportThrows('boom') });
    expect(result.enhanced).toBe(false);
    expect(result.spec.slidePlan.length).toBeGreaterThan(0);
  });

  it('is not a single point of failure: it never throws', async () => {
    await expect(enhancePrompt('x', { transport: transportThrows('network down') })).resolves.toBeTruthy();
  });

  it('never throws on an oversized request and still returns a clamped intent', async () => {
    const filler = Array.from({ length: 800 }, (_, i) => `Filler sentence ${i} padding the request well past the cap.`).join(' ');
    const long = `Use only two colors throughout. ${filler}`;
    const result = await enhancePrompt(long, { transport: transportThrows('network down') });
    expect(result.enhanced).toBe(false);
    expect(result.spec.intent.length).toBeLessThanOrEqual(INTENT_MAX);
    expect(result.spec.explicitRequirements).toContain('Use only two colors throughout.');
  });
});

describe('renderExecutionSpec', () => {
  it('renders the fields the agent needs, including the intent verbatim', () => {
    const text = renderExecutionSpec(buildFallbackSpec('Photosynthesis for year 8', null));
    expect(text).toContain('Photosynthesis for year 8');
    expect(text).toContain('SLIDE PLAN');
    expect(text).toContain('QUALITY BAR');
    expect(text).toContain('AUTHORED HTML/CSS/JS');
  });
});
