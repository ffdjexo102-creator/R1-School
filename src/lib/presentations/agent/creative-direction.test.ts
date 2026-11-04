import { describe, expect, it, vi } from 'vitest';
import { createPresentation, type Presentation } from '../schema';
import {
  buildCreativeDirectionFallback,
  buildCreativeDirectionSystemPrompt,
  buildCreativeDirectionUserPrompt,
  checkDeckVariety,
  compositionForLayout,
  CreativeDirectionSchema,
  planCreativeDirection,
  renderCreativeDirection,
  resolveCreativeDirection,
  sceneLayoutSignature,
} from './creative-direction';

describe('creative direction schema', () => {
  it('accepts the deterministic fallback and rejects a malformed direction', () => {
    const fallback = buildCreativeDirectionFallback('A lesson on photosynthesis for year 9 students');
    expect(CreativeDirectionSchema.safeParse(fallback).success).toBe(true);

    expect(CreativeDirectionSchema.safeParse({ audience: 'students' }).success).toBe(false);
    expect(CreativeDirectionSchema.safeParse({
      ...fallback,
      palette: ['#000000'],
    }).success).toBe(false);
    expect(CreativeDirectionSchema.safeParse({
      ...fallback,
      slides: [{ title: 'x', visualConcept: 'y', composition: 'z' }],
    }).success).toBe(false);
  });
});

describe('deterministic fallback', () => {
  it('never invents facts and names the evidence gap instead', () => {
    const direction = buildCreativeDirectionFallback('Make a 4 slide deck about the water cycle for primary pupils');
    const blob = JSON.stringify(direction);
    // No numbers-as-facts, no invented sources.
    expect(direction.enrichment.join(' ')).toMatch(/evidence/i);
    expect(blob).not.toMatch(/\b(19|20)\d{2}\b/);
    expect(blob).not.toMatch(/according to/i);
    expect(direction.language).toBe('');
  });

  it('reads the audience, purpose and language out of the brief', () => {
    const direction = buildCreativeDirectionFallback(
      'Create a presentation in French that teaches fractions to beginners',
      { slidePlan: ['Slide 1: what a fraction is', 'Slide 2: how to compare fractions'] },
    );
    expect(direction.language).toBe('French');
    expect(direction.audience).toMatch(/beginners/i);
    expect(direction.purpose).toMatch(/teach/i);
    expect(direction.slides).toHaveLength(2);
  });

  it('never repeats a layout family on neighbouring slides', () => {
    const direction = buildCreativeDirectionFallback(
      'A 9 slide deck explaining the process of photosynthesis, then a timeline, then a comparison',
      {
        slidePlan: Array.from({ length: 9 }, (_, i) => `Slide ${i + 1}: step ${i + 1} of the process`),
      },
    );
    const layouts = direction.slides.map((s) => s.layoutClass);
    expect(checkDeckVariety(layouts)).toEqual([]);
    expect(new Set(layouts).size).toBeGreaterThan(3);
  });

  it('always leaves a composition the catalogue actually has', () => {
    const direction = buildCreativeDirectionFallback('A deck about neural networks', {
      slidePlan: ['Slide 1: overview', 'Slide 2: layers'],
    });
    for (const slide of direction.slides) expect(slide.composition).not.toBe('');
  });
});

describe('deck variety', () => {
  it('reports a run of two and a run of three separately', () => {
    expect(checkDeckVariety(['hero', 'hero'])).toHaveLength(1);
    expect(checkDeckVariety(['hero', 'hero'])[0].run).toBe(2);
    const three = checkDeckVariety(['grid', 'grid', 'grid']);
    expect(three).toHaveLength(1);
    expect(three[0].run).toBe(3);
    expect(three[0].message).toMatch(/3 consecutive slides/);
  });

  it('reports each maximal repeat run, not every overlapping pair', () => {
    const findings = checkDeckVariety(['hero', 'grid', 'grid', 'timeline', 'quote', 'quote', 'quote', 'metric']);
    expect(findings.map((f) => f.run)).toEqual([2, 3]);
    expect(findings[0].slideIndex).toBe(2);
    expect(findings[1].slideIndex).toBe(6);
  });

  it('treats case and punctuation as the same family and ignores blanks', () => {
    expect(checkDeckVariety(['Split-Screen', 'split screen'])).toHaveLength(1);
    expect(checkDeckVariety(['', ''])).toEqual([]);
    expect(checkDeckVariety([])).toEqual([]);
  });

  it('reads a layout family out of authored markup', () => {
    expect(sceneLayoutSignature('<ol class="timeline"><li>1990</li></ol>')).toBe('timeline');
    expect(sceneLayoutSignature('<div class="chart"><svg></svg></div>')).toBe('data');
    expect(sceneLayoutSignature('<div class="panel"><p>plain</p></div>')).toBe('plain');
  });

  it('maps layout families to real catalogue compositions', () => {
    expect(compositionForLayout('timeline')).toBe('timeline');
    expect(compositionForLayout('Process')).toBe('flow');
    expect(compositionForLayout('nonsense')).toBe('');
  });
});

describe('prompts', () => {
  it('states the no-invention rule, the variety rule and the motion rule', () => {
    const system = buildCreativeDirectionSystemPrompt();
    expect(system).toMatch(/never invent/i);
    expect(system).toMatch(/No two neighbouring slides may share a layout family/);
    expect(system).toMatch(/Motion is first-class/);
    expect(system).toMatch(/Text-only is an exception/);
    // The director must not be told to write HTML — it decides, generation builds.
    expect(system).not.toMatch(/"design"\s*:/);
  });

  it('carries the brief, the slide plan and the current deck inventory', () => {
    const doc: Presentation = createPresentation('Deck');
    const prompt = buildCreativeDirectionUserPrompt({
      intent: 'Teach the water cycle',
      language: 'English',
      slidePlan: ['Slide 1: evaporation'],
      requirements: ['6 slides'],
      doc,
    });
    expect(prompt).toContain('Teach the water cycle');
    expect(prompt).toContain('Slide 1: evaporation');
    expect(prompt).toContain('6 slides');
  });

  it('renders the direction as governing instructions generation must obey', () => {
    const text = renderCreativeDirection(buildCreativeDirectionFallback('A deck about volcanoes', {
      slidePlan: ['Slide 1: overview', 'Slide 2: eruption process'],
    }));
    expect(text).toMatch(/CREATIVE DIRECTION/);
    expect(text).toMatch(/Never invent statistics/);
    expect(text).toMatch(/No two neighbouring slides may share a layout family/);
    expect(text).toMatch(/not a sentence/);
  });
});

describe('planning with a model', () => {
  const validDirection = () => JSON.stringify(buildCreativeDirectionFallback('A deck about clouds', {
    slidePlan: ['Slide 1: types', 'Slide 2: formation'],
  }));

  it('parses a usable model reply', async () => {
    const run = vi.fn(async () => JSON.parse(validDirection()));
    const direction = await planCreativeDirection('A deck about clouds', run, {
      slidePlan: ['Slide 1: types'],
    });
    expect(direction.audience.length).toBeGreaterThan(0);
    expect(run).toHaveBeenCalledTimes(1);
  });

  it('throws on an unusable reply so the caller can fall back', async () => {
    await expect(planCreativeDirection('x', async () => ({ nope: true }))).rejects.toThrow();
  });

  it('resolves to the fallback when the model leg is not allowed or fails', async () => {
    const blocked = await resolveCreativeDirection({
      intent: 'A deck about tides',
      run: async () => JSON.parse(validDirection()),
      canStartLeg: () => false,
    });
    expect(blocked.source).toBe('fallback');
    expect(CreativeDirectionSchema.safeParse(blocked.direction).success).toBe(true);

    const failed = await resolveCreativeDirection({
      intent: 'A deck about tides',
      run: async () => { throw new Error('model down'); },
    });
    expect(failed.source).toBe('fallback');
  });

  it('resolves to the model direction when one is available', async () => {
    const result = await resolveCreativeDirection({
      intent: 'A deck about tides',
      run: async () => JSON.parse(validDirection()),
    });
    expect(result.source).toBe('model');
  });

  it('never fails the request when no direction can be produced', async () => {
    const result = await resolveCreativeDirection({ intent: 'Anything at all' });
    expect(result.source).toBe('fallback');
    expect(result.direction.motionStrategy.length).toBeGreaterThan(0);
  });
});
