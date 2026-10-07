// ─── Composition review: does it look like a slide, or a document? ──────────
import { describe, expect, it } from 'vitest';
import { inspectDesignComposition } from './design-review';
import type { DesignPlan } from './design';

const plan: DesignPlan = {
  purpose: 'Explain the pipeline',
  slidePurpose: 'Four stages from request to slide',
  contentShape: 'process',
  composition: 'flow',
  visualEvidence: 'four connected stage nodes with arrows between them',
  visualDirection: 'educational',
  palette: ['#0b1020', '#f8fafc', '#38bdf8'],
  typeScale: '72 / 24 / 16 px',
  layoutStructure: ['headline', 'stage rail'],
  hierarchy: 'headline first, stages second',
  spacingSystem: '80px margin, 24px gutters',
  backgroundTreatment: 'dark flat field',
  alignmentSystem: 'single horizontal rail',
  dominantVisual: 'the stage rail',
  informationDensity: 'low',
  compositionStrategy: 'headline above a four-stage rail',
  notThis: 'a heading with stacked paragraphs',
  motion: 'static, no animation',
};

const lorem = 'The pipeline turns a request into a slide by planning the composition first. ';

describe('document-likeness', () => {
  it('flags a heading over stacked paragraphs with no layout', () => {
    const { critiques } = inspectDesignComposition({
      html: `<section class="slide"><h1>Our approach</h1><p>${lorem.repeat(3)}</p><p>${lorem.repeat(3)}</p><p>${lorem.repeat(3)}</p></section>`,
      css: '.slide{padding:64px;background:#ffffff}h1{font-size:40px;color:#111111}p{font-size:18px;color:#111111}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/reads as a document/);
    // A 40px headline is also too small to be the dominant size.
    expect(critiques.join(' ')).toMatch(/dominant headline/);
  });

  it('still flags a paragraph stack that has merely been put in cards', () => {
    const { critiques } = inspectDesignComposition({
      html: `<section class="slide"><h1>Approach</h1><div class="card"><p>${lorem.repeat(4)}</p></div><div class="card"><p>${lorem.repeat(4)}</p></div><div class="card"><p>${lorem.repeat(4)}</p></div></section>`,
      css: '.slide{display:grid;gap:24px;padding:64px}.card{border:1px solid #ddd}h1{font-size:72px}p{font-size:16px}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/still a document/);
  });

  it('says nothing about a slide that is actually composed', () => {
    const { critiques } = inspectDesignComposition({
      html: [
        '<section class="flow">',
        '<header class="eyebrow">THE PIPELINE</header>',
        '<h1>Four stages, one result</h1>',
        '<svg viewBox="0 0 900 120" aria-hidden="true"><path d="M0 60h900" stroke="#38bdf8" stroke-width="4"/></svg>',
        '<ol class="steps"><li class="stage">Request</li><li class="stage">Plan</li><li class="stage">Draw</li><li class="stage">Refine</li></ol>',
        '</section>',
      ].join(''),
      css: '.flow{display:flex;flex-direction:column;gap:32px;padding:80px}.flow h1{font-size:72px;line-height:1.05}.steps{display:flex;gap:24px;list-style:none}.stage{font-size:20px}',
    }, plan);
    expect(critiques).toEqual([]);
  });
});

describe('hierarchy and density', () => {
  it('flags a flat type scale and too much text', () => {
    const { critiques } = inspectDesignComposition({
      html: `<section class="notes"><h1>Notes</h1><p>${lorem.repeat(4)}</p><p>${lorem.repeat(4)}</p><p>${lorem.repeat(4)}</p></section>`,
      css: '.notes{padding:64px}h1{font-size:32px}p{font-size:26px}',
    }, plan);
    const text = critiques.join(' ');
    expect(text).toMatch(/type scale is flat|largest type on the slide is 32px/);
    expect(text).toMatch(/characters of visible text/);
  });

  it('flags type below the projection floor', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><h1>Big</h1><span class="fine">fine print</span></section>',
      css: '.s{display:flex}h1{font-size:80px}.fine{font-size:9px}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/smaller than 12px/);
  });

  it('flags low contrast between literal colours', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><h1>Big</h1></section>',
      css: '.s{display:flex}h1{font-size:80px;color:#999999;background:#aaaaaa}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/contrast/);
  });
});

describe('the plan must be honoured by the markup', () => {
  it('rejects a timeline plan that draws only a heading and prose', () => {
    const { critiques } = inspectDesignComposition({
      html: `<section class="notes"><h1>History</h1><p>${lorem.repeat(3)}</p><p>${lorem.repeat(3)}</p></section>`,
      css: '.notes{padding:64px}h1{font-size:72px}p{font-size:16px}',
    }, { ...plan, contentShape: 'chronology', composition: 'timeline' });
    expect(critiques.join(' ')).toMatch(/“timeline” but no connected or ordered structure/);
  });

  it('accepts a timeline that draws an axis with markers', () => {
    const { critiques } = inspectDesignComposition({
      html: [
        '<section class="timeline"><h1>Fifty years</h1>',
        '<svg viewBox="0 0 900 8"><path d="M0 4h900" stroke="#38bdf8" stroke-width="4"/></svg>',
        '<ol><li class="marker">1974</li><li class="marker">1998</li><li class="marker">2011</li></ol>',
        '</section>',
      ].join(''),
      css: '.timeline{display:flex;gap:32px;padding:80px}.timeline h1{font-size:88px}.marker{font-size:20px}',
    }, { ...plan, contentShape: 'chronology', composition: 'timeline' });
    expect(critiques).toEqual([]);
  });

  it('rejects a composition that does not express the content shape', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="flow"><h1>Process</h1><ol class="steps"><li>One</li></ol></section>',
      css: '.flow{display:flex;gap:24px;padding:80px}.flow h1{font-size:72px}',
    }, { ...plan, contentShape: 'quote', composition: 'flow' });
    expect(critiques.join(' ')).toMatch(/does not express it/);
    expect(critiques.join(' ')).toMatch(/editorial-quote/);
  });

  it('takes no opinion when there is no plan', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><h1>Hi</h1></section>',
      css: '.s{display:flex}h1{font-size:72px}',
    });
    expect(critiques).toEqual([]);
  });

  it('never throws on missing or empty input', () => {
    expect(inspectDesignComposition(null).critiques).toEqual([]);
    expect(inspectDesignComposition(undefined).critiques).toEqual([]);
    expect(inspectDesignComposition({ html: '' }).critiques).toEqual([]);
  });
});

describe('motion is a design requirement', () => {
  const clean = {
    html: [
      '<section class="flow">',
      '<header class="eyebrow">THE PIPELINE</header>',
      '<h1>Four stages, one result</h1>',
      '<svg viewBox="0 0 900 120" aria-hidden="true"><path d="M0 60h900" stroke="#38bdf8" stroke-width="4"/></svg>',
      '<ol class="steps"><li class="stage">Request</li><li class="stage">Plan</li></ol>',
      '</section>',
    ].join(''),
    css: '.flow{display:flex;flex-direction:column;gap:32px;padding:80px}.flow h1{font-size:72px;line-height:1.05}.steps{display:flex;gap:24px;list-style:none}.stage{font-size:20px}',
  };

  it('critiques a brief that makes no motion decision', () => {
    const { critiques } = inspectDesignComposition(clean, { ...plan, motion: '' });
    expect(critiques.join(' ')).toMatch(/no motion decision/);
  });

  it('accepts an explicit static declaration', () => {
    const { critiques } = inspectDesignComposition(clean, plan);
    expect(critiques.join(' ')).not.toMatch(/motion|keyframes/);
  });

  it('critiques motion promised but never implemented', () => {
    const { critiques } = inspectDesignComposition(clean, { ...plan, motion: 'headline wipes in, then markers stagger' });
    expect(critiques.join(' ')).toMatch(/no @keyframes, animation or transition/);
  });

  it('accepts motion implemented in the CSS', () => {
    const { critiques } = inspectDesignComposition({
      ...clean,
      css: `${clean.css}@keyframes wipe{from{clip-path:inset(0 100% 0 0)}to{clip-path:inset(0 0 0 0)}}.flow h1{animation:wipe .6s ease-out both}`,
    }, { ...plan, motion: 'headline wipes in, then markers stagger' });
    expect(critiques.join(' ')).not.toMatch(/no @keyframes/);
  });
});

describe('generic AI slop', () => {
  it('flags boilerplate copy', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><h1>Unlock the power of data</h1></section>',
      css: '.s{display:flex}h1{font-size:72px}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/boilerplate copy/);
  });

  it('flags emoji used as icons or bullets', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><h1>Steps</h1><span>🚀 🎯 ✅</span></section>',
      css: '.s{display:flex}h1{font-size:72px}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/emoji/);
  });

  it('flags the default three-card row outside sanctioned compositions', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><div class="card">one</div><div class="card">two</div><div class="card">three</div></section>',
      css: '.s{display:grid}div{font-size:16px}',
    }, plan);
    expect(critiques.join(' ')).toMatch(/3-up/);
  });

  it('leaves cards alone for a comparison grid', () => {
    const { critiques } = inspectDesignComposition({
      html: '<section class="s"><div class="card">one</div><div class="card">two</div><div class="card">three</div></section>',
      css: '.s{display:grid}div{font-size:16px}',
    }, { ...plan, contentShape: 'comparison', composition: 'comparison-grid' });
    expect(critiques.join(' ')).not.toMatch(/card blocks/);
  });
});
