// ─── M11 design generation mode ──────────────────────────────────────────────
import { describe, expect, it } from 'vitest';
import {
  DesignPlanSchema,
  VISUAL_DIRECTIONS,
  buildDesignSystemPrompt,
  buildDesignUserPrompt,
  detectDesignIntent,
  inspectDesign,
  isMultiSlideDeckCreation,
  isMultiSlideEditRequest,
  parseDesignArtifact,
  planDesign,
  prepareDesign,
  renderDesignBrief,
  renderProblemGuidance,
  requestedSlideCount,
} from './design';
import { customCodeScope } from '../custom-code';

const scope = customCodeScope('d-slide-1');

const plan = {
  purpose: 'Explain the product',
  slidePurpose: 'Hero statement',
  contentShape: 'statement',
  composition: 'section-break',
  visualEvidence: 'oversized headline on a dark field with a single hairline rule',
  visualDirection: 'cinematic',
  palette: ['#0b1020', '#f8fafc', '#38bdf8'],
  typeScale: '88 / 30 / 16 px',
  layoutStructure: ['kicker', 'headline', 'support line'],
  hierarchy: 'headline first, support second, kicker last',
  spacingSystem: '96px margin, 24px rhythm',
  backgroundTreatment: 'dark gradient with a radial glow',
  alignmentSystem: 'left axis at 96px',
  dominantVisual: 'the headline',
  informationDensity: 'low',
  compositionStrategy: 'asymmetric left-weighted stack with generated depth',
  notThis: 'a heading with three stacked paragraphs',
};

const goodDesign = {
  html: '<section class="slide"><header class="kicker">LAUNCH</header><h1 class="hero">Ship it</h1><p class="sub">A designed slide</p></section>',
  css: '.slide{min-height:100%;display:flex;flex-direction:column;gap:24px;padding:96px;background:linear-gradient(135deg,#0b1020,#1e293b)}.hero{font-size:88px;line-height:1.05;margin:0}',
  js: '',
};

describe('design brief', () => {
  it('accepts a complete brief and rejects an incomplete one', () => {
    expect(DesignPlanSchema.safeParse(plan).success).toBe(true);
    expect(DesignPlanSchema.safeParse({ purpose: 'x' }).success).toBe(false);
  });

  it('offers several visual directions rather than one house style', () => {
    expect(VISUAL_DIRECTIONS.length).toBeGreaterThanOrEqual(8);
    expect(new Set(VISUAL_DIRECTIONS.map((d) => d.id)).size).toBe(VISUAL_DIRECTIONS.length);
  });

  it('renders a brief the generator can act on', () => {
    const text = renderDesignBrief(plan as never);
    expect(text).toContain('VISUAL DIRECTION: cinematic');
    expect(text).toContain('#0b1020');
    expect(text).toContain('88 / 30 / 16 px');
    // The composition and what is actually drawn come before the styling, so
    // the generator meets the drawing decision before it meets the palette.
    expect(text).toContain('CONTENT SHAPE: statement');
    expect(text).toContain('COMPOSITION: section-break');
    expect(text).toContain('WHAT IS DRAWN: oversized headline');
    expect(text).toContain('NOT THIS:');
  });
});

describe('planning precedes generation', () => {
  it('asks the planner to choose a composition from what the content is', async () => {
    let system = '';
    let user = '';
    const brief = await planDesign('Build a timeline of the mission', async ({ systemPrompt, userPrompt }) => {
      system = systemPrompt;
      user = userPrompt;
      return { plan };
    }, 2, 5);
    expect(brief.composition).toBe('section-break');
    // The planner decides the drawing before any markup exists, and it can
    // only choose from the catalogue — no invented compositions.
    expect(system).toContain('CONTENT SHAPES');
    expect(system).toContain('SELECT THE COMPOSITION');
    expect(system).toContain('section-break');
    expect(user).toContain('This is slide 2 of 5');
  });

  it('never lets the planning stage see a design field', async () => {
    let system = '';
    await planDesign('a hero slide', async ({ systemPrompt }) => {
      system = systemPrompt;
      return { plan };
    });
    expect(system).toContain('"plan"');
    expect(system).not.toContain('"design"');
    expect(system).not.toContain('<section');
  });

  it('keeps generation on the same plan or refuses the artifact', async () => {
    const sys = buildDesignSystemPrompt();
    // Generation is contracted to return brief + artifact together, and the
    // composition must be one of the catalogue entries.
    expect(sys).toContain('"design":{"html"');
    expect(sys).toContain('contentShape');
    expect(sys).toContain('WORK THIS ORDER');
    // The failure mode is named explicitly so the model can recognise it.
    expect(sys).toContain('still a document with styling');
  });
});

describe('intent routing', () => {
  it('routes design-heavy requests to design mode', () => {
    for (const ask of [
      'Create a futuristic presentation about quantum computing',
      'Design a cinematic title slide',
      'Make this slide look like a premium Apple keynote',
      'Create a sophisticated timeline',
      'Build a visual comparison slide',
      'Generate a complex infographic',
      'Redesign this entire slide visually',
    ]) {
      expect(detectDesignIntent(ask).route, ask).toBe('design');
    }
  });

  it('keeps precise edits on the structured path', () => {
    for (const edit of [
      'change the title text to Quarterly Results',
      'move the logo to the top left',
      'resize the chart',
      'make it dark blue',
      'delete the third bullet',
      'duplicate the slide',
    ]) {
      expect(detectDesignIntent(edit).route, edit).toBe('structured');
    }
  });

  it('treats a precise edit of a selection as structured even if it says design', () => {
    expect(detectDesignIntent('change this text', true).route).toBe('structured');
    expect(detectDesignIntent('redesign this heading', true).route).toBe('design');
  });

  it('routes multi-slide deck creation to the structured path', () => {
    // Bug B regression: the design path writes exactly one slide's scene and
    // never creates slides, so "create a 4-slide presentation …" used to land
    // as a single designed slide on slide 1 that every re-run overwrote.
    for (const ask of [
      'Create a 4-slide presentation about the Ottoman Empire in Arabic, with slides 1–2 covering the historical rise and cultural achievements, and slides 3–4 covering the empire’s decline and lasting global impact.',
      'Make a 6 slides deck about photosynthesis',
      'Build 3 slides: intro, data, conclusion',
    ]) {
      const route = detectDesignIntent(ask);
      expect(route.route, ask).toBe('structured');
      expect(route.reason, ask).toMatch(/multi-slide/i);
    }
  });

  it('routes spelled-out counts ("four slides") to the structured path too', () => {
    // Root-cause regression: the count parser matched digits only, so a spelled
    // out number read as "no count stated" and the request fell through to the
    // single-slide design path — which creates no slides and overwrites the one
    // it designs on every attempt.
    for (const ask of [
      'Create a presentation with four slides about physics',
      'Make a six slide deck on photosynthesis',
      'I need a twelve-slide overview of the mission',
    ]) {
      const route = detectDesignIntent(ask);
      expect(route.route, ask).toBe('structured');
      expect(route.reason, ask).toMatch(/multi-slide/i);
      expect(requestedSlideCount(ask), ask).toBeGreaterThan(1);
    }
    expect(requestedSlideCount('Create a presentation with four slides about physics')).toBe(4);
    // A spelled-out single slide is still a design request.
    expect(detectDesignIntent('Design one beautiful title slide').route).toBe('design');
  });

  it('keeps single-slide design requests on the design path', () => {
    // No slide count stated → still a visual design request.
    for (const ask of [
      'Create a futuristic presentation about quantum computing',
      'Design a premium dark title slide about the Ottoman Empire',
    ]) {
      expect(detectDesignIntent(ask).route, ask).toBe('design');
    }
    // A count of one is a single slide, not a deck to build.
    expect(detectDesignIntent('Create a 1-slide summary of the lesson', true).route).toBe('design');
  });

  it('reads only a slide count the user actually wrote', () => {
    expect(requestedSlideCount('Create a 4-slide presentation about X')).toBe(4);
    expect(requestedSlideCount('make it 12 slides long')).toBe(12);
    expect(requestedSlideCount('add a slide about the cause')).toBe(0);
    expect(requestedSlideCount('put this on slide 2')).toBe(0);
    expect(isMultiSlideDeckCreation('4 slides about the rise of the empire')).toBe(true);
    expect(isMultiSlideDeckCreation('delete 3 slides')).toBe(true); // still not a design task
    expect(isMultiSlideDeckCreation('a beautiful 4-slide look')).toBe(true);
    expect(isMultiSlideDeckCreation('make it beautiful')).toBe(false);
  });

  it('defers to the model when there is no signal', () => {
    expect(detectDesignIntent('hello').route).toBe('auto');
  });

  it('routes multi-slide fix/edit prompts to structured rather than single-slide design', () => {
    const cases = [
      'slide number 2 is empty and number 3 has so many design errors, fix them',
      'Fix all slides contrast and layout spacing across the deck',
      'Redesign slides 2 and 3 to match the cover',
      'حسن تصميم كل الشرائح واصلح شريحة 2 و 3',
    ];
    for (const msg of cases) {
      expect(isMultiSlideEditRequest(msg), msg).toBe(true);
      expect(detectDesignIntent(msg, false, { existingSlideCount: 5 }).route, msg).toBe('structured');
    }
  });

  it('routes whole-deck creation with named slide archetypes and plural slides to structured multi-slide build', () => {
    expect(
      isMultiSlideDeckCreation(
        'Create a presentation about the Ottoman Empire with a cover slide and timeline slide',
        { existingSlideCount: 1 },
      ),
    ).toBe(true);
    expect(isMultiSlideDeckCreation('Make slides about quantum computing')).toBe(true);
    expect(
      detectDesignIntent(
        'Create a presentation about renewable energy with a cover slide and comparison slide',
        false,
        { existingSlideCount: 1 },
      ).route,
    ).toBe('structured');
  });
});

describe('generation produces a usable artifact', () => {
  it('parses a well-formed artifact', () => {
    const art = parseDesignArtifact({ plan, design: goodDesign, summary: ['dark hero'] });
    expect(art.design.html).toContain('hero');
    expect(art.summary).toEqual(['dark hero']);
  });

  it('rejects an artifact with no markup', () => {
    expect(() => parseDesignArtifact({ plan, design: { html: '' }, summary: [] })).toThrow(/Invalid design response/);
  });

  it('names the offending field so a correction turn can fix it', () => {
    try {
      parseDesignArtifact({ plan: { ...plan, palette: ['#fff'] }, design: goodDesign, summary: [] });
      throw new Error('should have thrown');
    } catch (e) {
      expect((e as Error).message).toContain('palette');
    }
  });
});

describe('design inspection', () => {
  it('passes a well-composed design', () => {
    expect(inspectDesign(goodDesign).ok).toBe(true);
  });

  it('rejects external resources, scripts and inline handlers', () => {
    expect(inspectDesign({ html: '<section class="slide"><img src="https://cdn.test/a.png"/></section>', css: '' }).problems.join(' ')).toMatch(/external/i);
    expect(inspectDesign({ html: '<section class="slide"><script>alert(1)</script></section>', css: '' }).ok).toBe(false);
    expect(inspectDesign({ html: '<section class="slide" onclick="x()">a</section>', css: '' }).problems.join(' ')).toMatch(/event handler/i);
    expect(inspectDesign({ html: '<section class="slide">a</section>', css: '@import url("https://x.test/a.css");' }).problems.join(' ')).toMatch(/@import/i);
  });

  it('rejects markup that is not a full-bleed design', () => {
    expect(inspectDesign({ html: '<p>hello</p>', css: '' }).problems.join(' ')).toMatch(/full-bleed|no visible content/i);
  });

  it('rejects an animation that never settles', () => {
    // Bug A regression: an `infinite` reveal reaches its final state and
    // restarts forever while the slide is projected.
    const looping = {
      ...goodDesign,
      css: `${goodDesign.css}.sub{animation:reveal 0.6s ease-out infinite}`,
    };
    const check = inspectDesign(looping);
    expect(check.ok).toBe(false);
    expect(check.problems.join(' ')).toMatch(/unbounded animation loop/i);

    // The same slide with a settling animation passes.
    expect(inspectDesign({
      ...goodDesign,
      css: `${goodDesign.css}.sub{animation:reveal 0.6s ease-out forwards}`,
    }).ok).toBe(true);
  });

  it('rejects an unbounded loop written as an inline style', () => {
    expect(inspectDesign({
      html: '<section class="slide"><h1 class="hero" style="animation:reveal .6s ease-out infinite">x</h1></section>',
      css: '',
    }).problems.join(' ')).toMatch(/unbounded animation loop/i);
  });

  it('rejects a root that hides itself with nothing to reveal it', () => {
    // Bug B: `opacity: 0` on the slide root with no animation paints a blank
    // slide. A reveal that starts hidden is fine — the emitter holds its end
    // state — so only the unrevealed case is a defect.
    const blank = inspectDesign({ ...goodDesign, css: `${goodDesign.css}.slide{opacity:0}` });
    expect(blank.ok).toBe(false);
    expect(blank.problems.join(' ')).toMatch(/render blank/i);

    expect(inspectDesign({
      ...goodDesign,
      css: `${goodDesign.css}.slide{opacity:0;animation:rise 1s ease-out}`,
    }).ok).toBe(true);
  });

  it('rejects a root hidden only by a script the editor never runs', () => {
    const check = inspectDesign({
      ...goodDesign,
      css: `${goodDesign.css}.slide{visibility:hidden}`,
      js: "document.querySelector('.slide').classList.add('ready');",
    });
    expect(check.ok).toBe(false);
    expect(check.problems.join(' ')).toMatch(/render blank/i);
  });

  it('rejects unbalanced markup', () => {
    expect(inspectDesign({ html: '<section class="slide"><div><p>x</section>', css: '' }).problems.join(' ')).toMatch(/unbalanced/i);
  });
});

describe('security boundary is identical to custom blocks', () => {
  it('scopes generated CSS like any other authored code', () => {
    const res = prepareDesign(goodDesign, scope);
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.code.css.startsWith(`.${scope}`)).toBe(true);
  });

  it('strips scripts and inline handlers from generated markup', () => {
    const res = prepareDesign(
      { html: '<section class="slide"><h1 onclick="steal()">Hi</h1><script>alert(1)</script></section>', css: '.slide{color:red}' },
      scope,
    );
    expect(res.ok).toBe(true);
    if (!res.ok) return;
    expect(res.value.code.html).not.toContain('script');
    expect(res.value.code.html).not.toContain('onclick');
  });

  it('refuses generated code that reaches the network or the host page', () => {
    for (const js of [
      "fetch('https://evil.test')",
      "new XMLHttpRequest()",
      "localStorage.getItem('token')",
      "document.cookie",
      "window.parent.location='https://evil.test'",
      "eval('1')",
    ]) {
      const res = prepareDesign({ html: '<section class="slide">a</section>', css: '', js }, scope);
      expect(res.ok, js).toBe(false);
    }
  });

  it('refuses a design that is only markup with nothing to show', () => {
    expect(prepareDesign({ html: '   ', css: '', js: '' }, scope).ok).toBe(false);
  });

  it('allows interaction through the sandboxed r1cc helper only', () => {
    const res = prepareDesign({ html: '<section class="slide"><button class="n">Next</button></section>', css: '.slide{color:#fff}', js: "document.querySelector('.n').addEventListener('click', function(){ r1cc.next(); });" }, scope);
    expect(res.ok).toBe(true);
  });
});

describe('prompts', () => {
  it('states the canvas, the quality rules and the security rules', () => {
    const sys = buildDesignSystemPrompt();
    expect(sys).toContain('1280x720');
    expect(sys).toContain('no <script>');
    expect(sys).toContain('no external images');
    expect(sys).toContain('semantic HTML');
    expect(sys).toContain('fills the slide');
    expect(sys).toContain('Lorem ipsum');
  });

  it('tells a redesign to replace rather than layer', () => {
    const p = buildDesignUserPrompt({ intent: 'redesign it', previous: 'old hero' });
    expect(p).toContain('REPLACING');
    expect(p).toContain('do not leave any of the previous composition visible');
  });

  it('passes inspection findings to a refinement turn', () => {
    const p = buildDesignUserPrompt({ intent: 'hero', problems: ['unbalanced <div> markup'] });
    expect(p).toContain('unbalanced <div> markup');
    expect(p).toContain('REJECTED');
  });

  it('passes measured render problems as measurements, not rejections', () => {
    const p = buildDesignUserPrompt({
      intent: 'hero',
      renderProblems: ['2 text elements extend past the slide edge', 'the largest text is only 32px'],
    });
    // The attempt landed; it was the pixels that were wrong. The wording has
    // to say so or the model will think it is being told to retry a failure.
    expect(p).toContain('RENDERED at 1280x720');
    expect(p).toContain('2 text elements extend past the slide edge');
    expect(p).toContain('the largest text is only 32px');
    expect(p).not.toContain('REJECTED');
  });

  it('keeps a rejected attempt and a bad render distinguishable together', () => {
    const p = buildDesignUserPrompt({ intent: 'hero', problems: ['unbalanced <div> markup'], renderProblems: ['text overlaps other content'] });
    expect(p).toContain('REJECTED');
    expect(p).toContain('RENDERED at 1280x720');
  });

  it('answers a measured clip with room, not a blanket shrink', () => {
    const p = buildDesignUserPrompt({
      intent: 'hero',
      renderProblems: ['text is cut off inside its own box: <h1.title> "R1" — give it room or shorten it'],
    });
    expect(p).toContain('CLIPPING / OVERFLOW');
    expect(p).toContain('Do NOT fix this by shrinking every text size');
    expect(p).not.toContain('CONTRAST:');
  });

  it('answers measured contrast with the measured colours', () => {
    const p = buildDesignUserPrompt({
      intent: 'hero',
      renderProblems: ['low contrast: <p.sub> "Subtitle" is 2.5:1 against its background (needs 4.5:1)'],
    });
    expect(p).toContain('CONTRAST:');
    expect(p).toContain('foreground/background colours');
  });

  it('answers excessive density by redistributing, not by collapsing the slide', () => {
    const p = buildDesignUserPrompt({
      intent: 'hero',
      renderProblems: ['1917 characters of text on one slide — cut to a headline plus fragments, or split the content across slides'],
    });
    expect(p).toContain('DENSITY:');
    expect(p).toContain('redistribute it across the deck');
    expect(p).toContain('never collapse it into a plain title and paragraph');
  });

  it('always preserves the visual direction and this slide\'s composition', () => {
    const guidance = renderProblemGuidance(['text overlaps other content']);
    expect(guidance.join('\n')).toContain("Preserve the deck's visual direction and THIS slide's composition");
    expect(guidance.join('\n')).toContain('generic title-plus-paragraph');
  });
});
