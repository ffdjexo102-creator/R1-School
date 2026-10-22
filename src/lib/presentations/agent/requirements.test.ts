// ─── requirements: post-build verification of the user's requirements ───────
import { describe, expect, it } from 'vitest';
import { inspectRequirements } from './requirements';
import { createElement } from '../registry';
import { createPresentation, createSlide, newId, textFromString } from '../schema';
import type { Presentation } from '../schema';

function deck(slides: { name?: string; text?: string }[]): Presentation {
  const built = slides.map((s, i) => {
    const slide = createSlide(s.name ?? `Slide ${i + 1}`);
    if (s.text) {
      const el = createElement('heading', { x: 96, y: 96, w: 600, h: 120 });
      el.id = newId('el');
      el.text = textFromString(s.text);
      slide.elements = [el];
    }
    return slide;
  });
  return { ...createPresentation('Deck'), slides: built };
}

describe('inspectRequirements', () => {
  it('checks nothing when nothing was required', () => {
    expect(inspectRequirements(deck([{}]), [])).toEqual({ checked: 0, unmet: [] });
  });

  it('passes requirements the deck plainly satisfies', () => {
    const doc = deck([
      { name: 'Introduction', text: 'Photosynthesis converts sunlight into chemical energy.' },
      { name: 'Calvin cycle', text: 'Carbon fixation happens in the stroma of the chloroplast.' },
    ]);
    const report = inspectRequirements(doc, [
      'The deck is about photosynthesis and the Calvin cycle.',
      '2 slides.',
    ]);
    expect(report.checked).toBe(2);
    expect(report.unmet).toEqual([]);
  });

  it('flags a wrong slide count with the actual numbers', () => {
    const report = inspectRequirements(deck([{ text: 'one' }]), ['Exactly 7 slides.']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('7 slides');
    expect(report.unmet[0]).toContain('the deck has 1');
  });

  it('reads a count written the hyphenated way ("a 4-slide deck")', () => {
    // Bug B regression: "Create a 4-slide presentation …" is the phrasing that
    // produced one overwritten slide, and it used to escape the count check.
    const four = deck([
      { text: 'one' }, { text: 'two' }, { text: 'three' }, { text: 'four' },
    ]);
    expect(inspectRequirements(four, ['Create a 4-slide presentation about photosynthesis']).unmet).toEqual([]);

    const three = deck([{ text: 'one' }, { text: 'two' }, { text: 'three' }]);
    const report = inspectRequirements(three, ['Create a 4-slide presentation about photosynthesis']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('4 slides');
    expect(report.unmet[0]).toContain('the deck has 3');
  });

  it('reads a spelled-out count ("four slides") the same way', () => {
    // Root-cause regression: digits-only parsing let "four slides" escape the
    // count check entirely, so a 1-slide deck passed verification of a
    // four-slide request.
    const four = deck([
      { text: 'a' }, { text: 'b' }, { text: 'c' }, { text: 'd' },
    ]);
    expect(
      inspectRequirements(four, ['Create a presentation with four slides about photosynthesis']).unmet,
    ).toEqual([]);

    const one = deck([{ text: 'a' }]);
    const report = inspectRequirements(one, ['Create a presentation with four slides about photosynthesis']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('4 slides');
    expect(report.unmet[0]).toContain('the deck has 1');
  });

  it('flags a missing topic the requirement insists on', () => {
    const doc = deck([{ text: 'Photosynthesis overview' }]);
    const report = inspectRequirements(doc, ['Include the Congress of Berlin treaties.']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('Congress of Berlin treaties');
  });

  it('does not judge style-only requirements it cannot decably check', () => {
    const doc = deck([{ text: 'Photosynthesis overview' }]);
    expect(inspectRequirements(doc, ['Use an elegant dark palette.']).unmet).toEqual([]);
  });

  it('flags motion that was asked for but never authored', () => {
    const doc = deck([{ text: 'Photosynthesis overview' }]);
    const report = inspectRequirements(doc, ['Animate the headline entrance.']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('animates');
  });

  it('accepts element animation as motion evidence', () => {
    const slide = createSlide('S');
    const el = createElement('heading', { x: 96, y: 96, w: 600, h: 120 });
    el.id = newId('el');
    el.text = textFromString('Photosynthesis');
    el.animation = { entrance: { type: 'fade-up', duration: 0.5, delay: 0, easing: 'ease-out' } };
    slide.elements = [el];
    const doc = { ...createPresentation('Deck'), slides: [slide] };
    expect(inspectRequirements(doc, ['Animate the headline entrance.']).unmet).toEqual([]);
  });

  it('accepts slide-level CSS keyframes as motion evidence', () => {
    const slide = createSlide('S');
    slide.source = { html: '<div class="reveal">hi</div>', css: '@keyframes in{from{opacity:0}to{opacity:1}}', js: '', sourceVersion: 1 };
    const doc = { ...createPresentation('Deck'), slides: [slide] };
    expect(inspectRequirements(doc, ['Stagger the elements with keyframes.']).unmet).toEqual([]);
  });

  it('does not flag a request that merely discusses motion', () => {
    const doc = deck([{ text: 'How animation works in browsers' }]);
    expect(inspectRequirements(doc, ['Explain the animation of mitosis.']).unmet).toEqual([]);
  });

  it('flags a chart requirement when the deck has no chart', () => {
    const doc = deck([{ text: 'Revenue overview' }]);
    const report = inspectRequirements(doc, ['Add a chart of quarterly revenue.']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('no chart');
  });

  it('accepts a chart element as evidence', () => {
    const slide = createSlide('S');
    const el = createElement('bar-chart', { x: 96, y: 96, w: 600, h: 400 });
    el.id = newId('el');
    el.chartData = {
      labels: ['Q1', 'Q2'],
      series: [{ name: 'Revenue', values: [10, 20] }],
    };
    slide.elements = [el];
    const doc = { ...createPresentation('Deck'), slides: [slide] };
    expect(inspectRequirements(doc, ['Add a chart of quarterly revenue.']).unmet).toEqual([]);
  });

  it('accepts a drawn SVG scene as chart evidence', () => {
    const slide = createSlide('S');
    slide.source = { html: '<svg viewBox="0 0 10 10"><rect width="10" height="10"/></svg>', css: '', js: '', sourceVersion: 1 };
    const doc = { ...createPresentation('Deck'), slides: [slide] };
    expect(inspectRequirements(doc, ['Include a bar chart of revenue.']).unmet).toEqual([]);
  });

  it('flags image requirements when no image slot exists', () => {
    const doc = deck([{ text: 'Revenue overview' }]);
    const report = inspectRequirements(doc, ['Add a photo of the factory floor.']);
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('image slot');
  });

  it('reports each unmet requirement once with its original wording', () => {
    const doc = deck([{ text: 'Whatever' }]);
    const report = inspectRequirements(doc, [
      'Exactly 5 slides.',
      'Mention the treaty of Küçük Kaynarca somewhere.',
    ]);
    expect(report.checked).toBe(2);
    expect(report.unmet).toHaveLength(2);
    expect(report.unmet[0]).toContain('Exactly 5 slides.');
    expect(report.unmet[1]).toContain('Küçük Kaynarca');
  });

  it('limits itself to structural dimensions when the caller asks for that', () => {
    const doc = deck([{ text: 'Photosynthesis overview' }]);
    const report = inspectRequirements(
      doc,
      ['Include the Congress of Berlin treaties.', 'Animate the headline entrance.'],
      { structuralOnly: true },
    );
    // Topic judgement is skipped; the decidable motion check still runs.
    expect(report.unmet).toHaveLength(1);
    expect(report.unmet[0]).toContain('animates');
    expect(report.unmet.join(' ')).not.toContain('Congress of Berlin');
  });
});
