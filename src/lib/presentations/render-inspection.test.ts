// @vitest-environment jsdom
// ─── Rendered-slide inspection: decisions made from real geometry ────────────
// jsdom has no layout engine, so every rect is supplied explicitly. The point
// of these tests is the verdicts taken from those boxes — not jsdom's.
import { afterEach, describe, expect, it, vi } from 'vitest';
import {
  findRenderedSlideStage,
  inspectRenderedSlide,
  inspectRenderedSlideSettled,
  settleRenderedAnimations,
  SLIDE_STAGE_SELECTORS,
  type AnimationSettleResult,
  type RenderedSlideEvidence,
} from './render-inspection';

const SETTLED: AnimationSettleResult = {
  status: 'settled', pending: 0, total: 0, settled: true, waitedMs: 0,
};

function rect(x: number, y: number, w: number, h: number): DOMRect {
  return { x, y, left: x, top: y, width: w, height: h, right: x + w, bottom: y + h, toJSON: () => ({}) } as DOMRect;
}

function stage(html: string, stageRect: DOMRect = rect(0, 0, 1280, 720)): HTMLElement {
  document.body.innerHTML = `<div data-testid="ide-preview-scene">${html}</div>`;
  const root = document.querySelector('[data-testid="ide-preview-scene"]') as HTMLElement;
  root.getBoundingClientRect = () => stageRect;
  // Every descendant gets a plausible box unless a test overrides it.
  root.querySelectorAll('*').forEach((el) => {
    (el as HTMLElement).getBoundingClientRect = () => rect(96, 96, 400, 120);
  });
  return root;
}

function inspect(root: HTMLElement, extra: Partial<Parameters<typeof inspectRenderedSlide>[1]> = {}): RenderedSlideEvidence {
  return inspectRenderedSlide(root, { animation: SETTLED, ...extra });
}

function kinds(evidence: RenderedSlideEvidence): string[] {
  return evidence.defects.map((d) => d.kind);
}

afterEach(() => {
  document.body.innerHTML = '';
  vi.restoreAllMocks();
});

describe('finding the stage', () => {
  it('prefers the coding preview, then the canvas, then the phone preview', () => {
    expect(SLIDE_STAGE_SELECTORS[0]).toBe('[data-testid="ide-preview-scene"]');
    document.body.innerHTML =
      '<main data-testid="workspace-canvas"><div data-surface></div></main>'
      + '<div data-testid="pgen-preview-scene"></div>';
    expect(findRenderedSlideStage()?.hasAttribute('data-surface')).toBe(true);

    document.body.innerHTML = '<div data-testid="pgen-preview-scene"></div>';
    expect(findRenderedSlideStage()?.getAttribute('data-testid')).toBe('pgen-preview-scene');

    document.body.innerHTML = '';
    expect(findRenderedSlideStage()).toBeNull();
  });
});

describe('availability', () => {
  it('reports an absent stage instead of a pass', () => {
    const evidence = inspectRenderedSlide(null, { animation: SETTLED });
    expect(evidence.available).toBe(false);
    expect(evidence.ok).toBe(false);
    expect(evidence.defects[0].kind).toBe('missing-slide');
  });

  it('reports an unlaid-out stage instead of a pass (jsdom, hidden panel)', () => {
    const root = stage('<p>Hidden until layout</p>', rect(0, 0, 0, 0));
    const evidence = inspect(root);
    expect(evidence.available).toBe(false);
    expect(evidence.laidOut).toBe(false);
    expect(evidence.defects[0].kind).toBe('not-laid-out');
  });
});

describe('content', () => {
  it('counts text in an HTML-authored scene and never calls it empty', () => {
    const root = stage(
      '<div data-r1-slide-source="s1"><div data-r1-slide-root><h1>Authored scene</h1></div></div>',
    );
    const evidence = inspect(root);
    expect(evidence.authoring).toBe('source');
    expect(evidence.content.characters).toBeGreaterThan(0);
    expect(evidence.hasMeaningfulContent).toBe(true);
    expect(kinds(evidence)).not.toContain('blank');
  });

  it('counts structured elements', () => {
    const root = stage('<div data-preview-element="e1"><p>Structured heading</p></div>');
    const evidence = inspect(root);
    expect(evidence.authoring).toBe('structured');
    expect(evidence.content.textBlocks).toBeGreaterThan(0);
    expect(evidence.ok).toBe(true);
  });

  it('never counts hidden, detached or fully off-screen nodes as visible', () => {
    const root = stage(
      '<div data-preview-element="hidden" style="display:none"><p>Invisible</p></div>'
      + '<div data-preview-element="detached"><p>Detached</p></div>'
      + '<div data-preview-element="far"><p>Off screen</p></div>',
    );
    const detached = root.querySelector('[data-preview-element="detached"]') as HTMLElement;
    Object.defineProperty(detached, 'isConnected', { value: false });
    const detachedText = detached.querySelector('p') as HTMLElement;
    Object.defineProperty(detachedText, 'isConnected', { value: false });
    const far = root.querySelector('[data-preview-element="far"]') as HTMLElement;
    far.getBoundingClientRect = () => rect(5000, 5000, 300, 100);
    // Real layout puts the child off-screen with its parent; jsdom needs the
    // box supplied explicitly or it would look like a visible child.
    (far.querySelector('p') as HTMLElement).getBoundingClientRect = () => rect(5000, 5000, 300, 100);

    const evidence = inspect(root);
    expect(evidence.content.hiddenElements).toBeGreaterThan(0);
    expect(evidence.content.detachedElements).toBeGreaterThan(0);
    expect(evidence.content.offscreenElements).toBeGreaterThan(0);
    expect(evidence.content.textBlocks).toBe(0);
    expect(evidence.hasMeaningfulContent).toBe(false);
    expect(kinds(evidence)).toContain('blank');
  });

  it('calls a truly empty white slide blank', () => {
    const root = stage('');
    const evidence = inspect(root);
    expect(evidence.hasMeaningfulContent).toBe(false);
    expect(evidence.hasVisibleBackground).toBe(false);
    expect(kinds(evidence)).toContain('blank');
  });

  it('accepts a theme background slide as intentional, not blank', () => {
    document.body.innerHTML = '<div data-testid="ide-preview-scene" style="background-color:#0b1020"></div>';
    const root = document.querySelector('[data-testid="ide-preview-scene"]') as HTMLElement;
    root.getBoundingClientRect = () => rect(0, 0, 1280, 720);
    const evidence = inspect(root);
    expect(evidence.hasVisibleBackground).toBe(true);
    expect(kinds(evidence)).not.toContain('blank');
    expect(evidence.ok).toBe(true);
  });

  it('accepts a pure-white stage as background but still flags no content', () => {
    document.body.innerHTML = '<div data-testid="ide-preview-scene" style="background-color:#ffffff"></div>';
    const root = document.querySelector('[data-testid="ide-preview-scene"]') as HTMLElement;
    root.getBoundingClientRect = () => rect(0, 0, 1280, 720);
    expect(inspect(root).hasVisibleBackground).toBe(false);
  });
});

describe('geometry', () => {
  it('flags a stage that is not 16:9', () => {
    const root = stage('<p>Wrong shape</p>', rect(0, 0, 1000, 700));
    const evidence = inspect(root);
    expect(evidence.aspectRatio).toBeCloseTo(1000 / 700, 3);
    expect(evidence.aspectOk).toBe(false);
    expect(kinds(evidence)).toContain('aspect-ratio');
    expect(evidence.ok).toBe(false);
  });

  it('measures content escaping the slide edge, in design pixels', () => {
    const root = stage('<p>Beyond the edge</p>');
    const p = root.querySelector('p') as HTMLElement;
    p.getBoundingClientRect = () => rect(1100, 100, 400, 90);
    const evidence = inspect(root);
    const defect = evidence.defects.find((d) => d.kind === 'content-outside-viewport');
    expect(defect).toBeTruthy();
    // 220 screen px at a 1:1 stage is 220 design px.
    expect(defect?.detail).toMatch(/220px/);
  });

  it('flags text clipped inside its own box', () => {
    const root = stage('<p style="overflow:hidden">Cut off sentence</p>');
    const p = root.querySelector('p') as HTMLElement;
    Object.defineProperty(p, 'clientHeight', { value: 20 });
    Object.defineProperty(p, 'scrollHeight', { value: 80 });
    expect(kinds(inspect(root))).toContain('clipped');
  });

  it('does not call overflowing-but-visible text clipped', () => {
    const root = stage('<p>Still painted</p>');
    const p = root.querySelector('p') as HTMLElement;
    Object.defineProperty(p, 'clientHeight', { value: 20 });
    Object.defineProperty(p, 'scrollHeight', { value: 80 });
    expect(kinds(inspect(root))).not.toContain('clipped');
  });

  it('flags a fixed-height text box whose runs are child spans', () => {
    const root = stage('<h1 style="overflow:hidden"><span>Runs live in spans</span></h1>');
    const h1 = root.querySelector('h1') as HTMLElement;
    Object.defineProperty(h1, 'clientHeight', { value: 40 });
    Object.defineProperty(h1, 'scrollHeight', { value: 120 });
    expect(kinds(inspect(root))).toContain('clipped');
  });

  it('does not call the scaled-stage wrapper clipped (unit mismatch, not a cut word)', () => {
    // `ScaledSlide`: an overflow-hidden box whose child is the real 1280×720
    // stage scaled by a transform. scrollHeight/clientHeight live in different
    // spaces, so a naive comparison always "clips".
    const root = stage(
      '<div class="wrapper" style="overflow:hidden"><div style="transform:matrix(0.3, 0, 0, 0.3, 0, 0)">Scaled stage</div></div>',
    );
    const wrapper = root.querySelector('.wrapper') as HTMLElement;
    Object.defineProperty(wrapper, 'clientHeight', { value: 216 });
    Object.defineProperty(wrapper, 'scrollHeight', { value: 720 });
    expect(kinds(inspect(root))).not.toContain('clipped');
  });

  it('still catches clipped text when a child uses pure CSS rotation (scale = 1)', () => {
    const root = stage(
      '<div class="card" style="overflow:hidden"><span style="transform:matrix(0.707, 0.707, -0.707, 0.707, 0, 0)">Rotated badge</span>Overflowing body copy</div>',
    );
    const card = root.querySelector('.card') as HTMLElement;
    Object.defineProperty(card, 'clientWidth', { value: 200 });
    Object.defineProperty(card, 'scrollWidth', { value: 320 });
    expect(kinds(inspect(root))).toContain('clipped');
  });

  it('flags text-vs-timeline-bar overlap as an overlap defect', () => {
    const root = stage(
      '<h2 class="tl-era">Era Label</h2><div class="tl-bar" style="background-color:#047857"></div>',
    );
    (root.querySelector('.tl-era') as HTMLElement).getBoundingClientRect = () => rect(100, 120, 200, 32);
    (root.querySelector('.tl-bar') as HTMLElement).getBoundingClientRect = () => rect(80, 134, 800, 3);
    expect(kinds(inspect(root))).toContain('overlap');
  });
});

describe('assets', () => {
  it('flags an image that finished loading with no pixels', () => {
    const root = stage('<img src="/missing.png" alt="">');
    const img = root.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img, 'complete', { value: true });
    Object.defineProperty(img, 'naturalWidth', { value: 0 });
    const evidence = inspect(root);
    expect(evidence.assets.failed).toContain('/missing.png');
    expect(kinds(evidence)).toContain('asset-missing');
  });

  it('accepts a loaded image', () => {
    const root = stage('<img src="/ok.png" alt="">');
    const img = root.querySelector('img') as HTMLImageElement;
    Object.defineProperty(img, 'complete', { value: true });
    Object.defineProperty(img, 'naturalWidth', { value: 800 });
    const evidence = inspect(root);
    expect(evidence.assets.loaded).toBe(1);
    expect(kinds(evidence)).not.toContain('asset-missing');
  });
});

describe('animation settlement', () => {
  it('reports unsupported when the runtime cannot signal completion', async () => {
    const root = stage('<p>Static</p>');
    const result = await settleRenderedAnimations(root);
    expect(result.status).toBe('unsupported');
    expect(result.settled).toBe(false);
  });

  it('settles instantly when nothing is animating', async () => {
    const root = stage('<p>Static</p>');
    (root as unknown as { getAnimations: unknown }).getAnimations = () => [];
    const result = await settleRenderedAnimations(root);
    expect(result.status).toBe('settled');
    expect(result.settled).toBe(true);
  });

  it('waits for a finite reveal to finish', async () => {
    const root = stage('<p>Revealed</p>');
    let resolve: () => void = () => {};
    const finished = new Promise<void>((r) => { resolve = r; });
    // In a real browser `playState` flips to `finished` when the promise
    // resolves; the fake animation has to do the same or the post-race check
    // would correctly report a timeout.
    let state = 'running';
    finished.then(() => { state = 'finished'; });
    const anim = { get playState() { return state; }, finished };
    (root as unknown as { getAnimations: unknown }).getAnimations = () => [anim];
    const pending = settleRenderedAnimations(root, { timeoutMs: 1000 });
    resolve();
    const result = await pending;
    expect(result.status).toBe('settled');
    expect(result.settled).toBe(true);
  });

  it('reports an explicit timeout for an animation that never settles', async () => {
    const root = stage('<p>Loop forever</p>');
    const anim = { playState: 'running', finished: new Promise<void>(() => {}) };
    (root as unknown as { getAnimations: unknown }).getAnimations = () => [anim];
    const result = await settleRenderedAnimations(root, { timeoutMs: 5 });
    expect(result.status).toBe('timeout');
    expect(result.settled).toBe(false);
    expect(result.pending).toBe(1);
  });

  it('marks the slide incomplete when the animation never settled', async () => {
    const root = stage('<p>Loop forever</p>');
    const anim = { playState: 'running', finished: new Promise<void>(() => {}) };
    (root as unknown as { getAnimations: unknown }).getAnimations = () => [anim];
    const evidence = await inspectRenderedSlideSettled(root, { timeoutMs: 5 });
    expect(evidence.available).toBe(true);
    expect(evidence.animation.status).toBe('timeout');
    expect(kinds(evidence)).toContain('animation-incomplete');
    expect(evidence.ok).toBe(false);
  });
});

describe('contrast', () => {
  it('flags white text painted on an R1 Editorial cream surface', () => {
    const root = stage(
      '<div data-r1-slide-source="s1"><div data-r1-slide-root style="background-color:#faf7f1">'
      + '<p style="font-size:20px;color:#ffffff">Unreadable white headline</p>'
      + '</div></div>',
    );
    const evidence = inspect(root);
    expect(kinds(evidence)).toContain('low-contrast');
    expect(evidence.ok).toBe(false);
  });

  it('passes accessible dark ink on cream and white ink inside dark cards', () => {
    const root = stage(
      '<div data-r1-slide-source="s1"><div data-r1-slide-root style="background-color:#faf7f1">'
      + '<h1 style="font-size:48px;color:#1c1917">Editorial Title</h1>'
      + '<div style="background-color:#1c1917"><p style="font-size:20px;color:#ffffff">Inverted card text</p></div>'
      + '</div></div>',
    );
    const evidence = inspect(root);
    expect(kinds(evidence)).not.toContain('low-contrast');
  });
});