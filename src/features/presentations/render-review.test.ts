// @vitest-environment jsdom
// ─── Rendered-slide review: measurements taken in a real layout ──────────────
// jsdom has no layout engine, so every rect here is supplied explicitly — the
// point of these tests is the DECISIONS made from the geometry, not jsdom's.
import { afterEach, describe, expect, it } from 'vitest';
import { contrastRatio, findRenderedSlide, measureRenderedSlide, parseCssColor } from './render-review';

function rect(x: number, y: number, w: number, h: number): DOMRect {
  return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
}

function place(el: Element, r: DOMRect): void {
  (el as HTMLElement).getBoundingClientRect = () => r;
}

/** Build a stage with children placed at explicit rects. */
function stage(html: string, stageRect: DOMRect = rect(0, 0, 1280, 720)): HTMLElement {
  document.body.innerHTML = `<div data-testid="ide-preview-scene">${html}</div>`;
  const root = document.querySelector('[data-testid="ide-preview-scene"]') as HTMLElement;
  root.getBoundingClientRect = () => stageRect;
  return root;
}

afterEach(() => {
  document.body.innerHTML = '';
});

describe('colour maths', () => {
  it('parses rgb, hex and transparent', () => {
    expect(parseCssColor('rgb(255, 255, 255)')).toEqual([255, 255, 255, 1]);
    expect(parseCssColor('#fff')).toEqual([255, 255, 255, 1]);
    expect(parseCssColor('#0b1020')).toEqual([11, 16, 32, 1]);
    expect(parseCssColor('transparent')).toBeNull();
    expect(parseCssColor('inherit')).toBeNull();
    expect(parseCssColor('linear-gradient(#000,#fff)')).toBeNull();
  });

  it('rates white on near-black far above the readable floor', () => {
    expect(contrastRatio([255, 255, 255], [11, 16, 32])).toBeGreaterThan(15);
    expect(contrastRatio([153, 153, 153], [170, 170, 170])).toBeLessThan(2);
  });
});

describe('finding the slide', () => {
  it('prefers the coding-mode preview scene when it exists', () => {
    document.body.innerHTML =
      '<main data-testid="workspace-canvas"><div data-surface></div></main>'
      + '<div data-testid="ide-preview-scene"></div>';
    expect(findRenderedSlide()?.getAttribute('data-testid')).toBe('ide-preview-scene');
  });

  it('falls back to the canvas surface', () => {
    document.body.innerHTML = '<main data-testid="workspace-canvas"><div data-surface></div></main>';
    expect(findRenderedSlide()?.hasAttribute('data-surface')).toBe(true);
  });

  it('finds the phone preview stage when only that is mounted', () => {
    document.body.innerHTML = '<div data-testid="pgen-preview-scene" data-slide-id="s1"></div>';
    expect(findRenderedSlide()?.getAttribute('data-slide-id')).toBe('s1');
  });

  it('returns nothing rather than guessing when no slide is on screen', () => {
    document.body.innerHTML = '';
    expect(findRenderedSlide()).toBeNull();
    expect(measureRenderedSlide()).toEqual([]);
  });
});

describe('measuring the rendered slide', () => {
  it('says nothing when the stage is not laid out', () => {
    const root = stage('<p style="font-size:80px">Hi</p>', rect(0, 0, 0, 0));
    expect(measureRenderedSlide(root)).toEqual([]);
  });

  it('reports nothing about a slide that holds up', () => {
    const root = stage('<h1 class="hero" style="font-size:80px;color:#ffffff;background-color:#0b1020">Ship it</h1>');
    place(document.querySelector('.hero')!, rect(96, 80, 900, 120));
    expect(measureRenderedSlide(root)).toEqual([]);
  });

  it('measures text the slide boundary cuts off, in slide pixels', () => {
    const root = stage('<p class="runaway" style="font-size:64px">Beyond the edge</p>');
    place(document.querySelector('.runaway')!, rect(1100, 100, 400, 90));
    const out = measureRenderedSlide(root);
    expect(out.join(' ')).toMatch(/past the slide edge/);
    // 220 screen px at a 1:1 stage is 220 px in the 1280x720 design.
    expect(out.join(' ')).toMatch(/220px/);
  });

  it('reports two blocks of text claiming the same pixels', () => {
    const root = stage(
      '<p class="a" style="font-size:40px">Alpha text</p>'
      + '<p class="b" style="font-size:40px">Beta text</p>',
    );
    place(document.querySelector('.a')!, rect(100, 100, 600, 100));
    place(document.querySelector('.b')!, rect(400, 100, 600, 100));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/text overlaps other content/);
  });

  it('does not call a child inside its parent an overlap', () => {
    const root = stage('<div class="wrap"><p class="inner" style="font-size:40px">Only text</p></div>');
    place(document.querySelector('.wrap')!, rect(0, 0, 1280, 720));
    place(document.querySelector('.inner')!, rect(96, 300, 600, 80));
    expect(measureRenderedSlide(root).join(' ')).not.toMatch(/overlaps/);
  });

  it('flags a slide with no dominant type size', () => {
    const root = stage('<p class="flat" style="font-size:32px">Flat hierarchy</p>');
    place(document.querySelector('.flat')!, rect(96, 96, 700, 60));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/only 32px/);
    expect(measureRenderedSlide(root).join(' ')).toMatch(/no dominant element/);
  });

  it('flags type below the projection floor', () => {
    const root = stage('<p class="fine" style="font-size:9px">Fine print</p>');
    place(document.querySelector('.fine')!, rect(96, 96, 400, 20));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/9px type is below the projection floor/);
  });

  it('flags low contrast against the background actually painted behind it', () => {
    const root = stage('<p class="wash" style="font-size:20px;color:#999999;background-color:#aaaaaa">Hard to read</p>');
    place(document.querySelector('.wash')!, rect(96, 96, 500, 40));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/low contrast/);
  });

  it('flags translucent rgba and low-opacity text over a light R1 Editorial backdrop', () => {
    const root = stage(
      '<div class="surface" style="background-color:#faf7f1">'
      + '<div class="translucent" style="background-color:rgba(255,255,255,0.6)">'
      + '<p class="ghost" style="font-size:18px;color:rgba(28,25,23,0.12)">Too faint</p>'
      + '</div></div>',
    );
    place(document.querySelector('.surface')!, rect(0, 0, 1280, 720));
    place(document.querySelector('.translucent')!, rect(64, 64, 800, 300));
    place(document.querySelector('.ghost')!, rect(96, 96, 400, 40));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/low contrast/);
  });

  it('flags text density beyond what a projected slide carries', () => {
    const long = 'The pipeline turns a request into a slide by planning first. '.repeat(16);
    const root = stage(`<p class="essay" style="font-size:20px">${long}</p>`);
    place(document.querySelector('.essay')!, rect(96, 96, 1000, 500));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/characters of text on one slide/);
  });

  it('ignores CSS inside style tags when measuring slide character density', () => {
    const hugeCss = '.r1-stage .card { padding: 24px; border-radius: 16px; }\n'.repeat(160);
    const root = stage(`<style>${hugeCss}</style><h1 class="hero" style="font-size:72px;color:#ffffff;background-color:#0b1020">Clean headline</h1>`);
    place(document.querySelector('.hero')!, rect(96, 96, 800, 96));
    expect(measureRenderedSlide(root)).toEqual([]);
  });

  it('never throws, and reports a bounded number of problems', () => {
    const root = stage('<p style="font-size:9px">x</p>'.repeat(6));
    Array.from(root.querySelectorAll('p')).forEach((p, i) => place(p, rect(1100, i * 40, 500, 30)));
    const out = measureRenderedSlide(root);
    expect(Array.isArray(out)).toBe(true);
    expect(out.length).toBeLessThanOrEqual(8);
  });

  it('catches horizontal scrollWidth overflow inside a text box', () => {
    const root = stage('<h2 class="wide" style="font-size:52px;overflow:hidden">Constantinople-Archipelago-Title</h2>');
    const wide = root.querySelector('.wide') as HTMLElement;
    place(wide, rect(80, 80, 200, 70));
    Object.defineProperty(wide, 'clientWidth', { value: 200 });
    Object.defineProperty(wide, 'scrollWidth', { value: 360 });
    expect(measureRenderedSlide(root).join(' ')).toMatch(/cut off inside its own box/);
  });

  it('catches a timeline rail bar slicing across wrapped text labels', () => {
    const root = stage(
      '<div class="tl-stage">'
      + '<span class="tl-era" style="font-size:48px">1453 Founding</span>'
      + '<div class="tl-bar" style="background-color:#047857"></div>'
      + '</div>',
    );
    place(document.querySelector('.tl-stage')!, rect(0, 0, 1280, 720));
    place(document.querySelector('.tl-era')!, rect(80, 120, 220, 40));
    place(document.querySelector('.tl-bar')!, rect(60, 138, 900, 3));
    expect(measureRenderedSlide(root).join(' ')).toMatch(/text overlaps other content/);
  });
});
