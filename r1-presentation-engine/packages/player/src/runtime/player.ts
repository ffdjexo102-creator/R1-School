import {
  DeckDocumentSchema,
  DesignTokensSchema,
  SchemaValidationError,
  type DeckDocument,
  type DesignTokens,
  type Slide,
  type SlideElement,
} from '@r1/contracts';
import { buildFontFaceCss } from '../fonts';
import { captureMorphSnapshots, WaapiMorphRunner, type TransitionReport } from '../morph';
import { buildPlayerStylesheet, el, renderSlideElement, type PrimitiveRenderContext } from '../primitives';
import { OfflineAssetStore, type BinaryAssetInput, type OfflineAssetStats } from './offline-assets';
import { PlayerStateMachine } from './state-machine';

export interface CreateR1PlayerOptions {
  container: HTMLElement;
  deck: DeckDocument;
  tokens: DesignTokens;
  assets?: Map<string, BinaryAssetInput> | Record<string, BinaryAssetInput>;
  /** Local base URL for bundled WOFF2 fonts (default `"/fonts"`). Pass `false` to skip injecting `@font-face`. */
  fontsBaseUrl?: string | false;
  initialSlideIndex?: number;
  reducedMotion?: boolean;
  showControls?: boolean;
  onSlideChange?: (index: number, slideId: string, report: TransitionReport) => void;
}

export interface R1PlayerInstance {
  readonly state: PlayerStateMachine;
  next: () => boolean;
  prev: () => boolean;
  jump: (index: number) => boolean;
  setReducedMotion: (enabled: boolean) => void;
  getLastTransition: () => TransitionReport | null;
  getAssetStats: () => OfflineAssetStats;
  destroy: () => void;
}

function resolveSlideDir(slide: Slide, deckDir: 'ltr' | 'rtl' | 'auto'): 'ltr' | 'rtl' {
  if (slide.dir === 'rtl' || slide.dir === 'ltr') return slide.dir;
  if (deckDir === 'rtl' || deckDir === 'ltr') return deckDir;
  // Detect Arabic code points across text payloads for `auto`
  const sample = JSON.stringify(slide.elements);
  return /[\u0600-\u06FF\u0750-\u077F\u08A0-\u08FF]/.test(sample) ? 'rtl' : 'ltr';
}

function applyGridPlacement(slot: HTMLElement, node: SlideElement): void {
  const g = node.gridArea;
  slot.style.gridColumn = `${g.colStart} / span ${g.colSpan}`;
  slot.style.gridRow = `${g.rowStart} / span ${g.rowSpan}`;
}

/**
 * Mounts the isolated offline `@r1/player` runtime inside `container`.
 * Strictly zero AI imports, zero Validator imports, zero external network requests.
 */
export function createR1Player(options: CreateR1PlayerOptions): R1PlayerInstance {
  const deckParsed = DeckDocumentSchema.safeParse(options.deck);
  if (!deckParsed.success) {
    throw new SchemaValidationError('Invalid deck document passed to R1Player', {
      issues: deckParsed.error.issues,
    });
  }
  const tokensParsed = DesignTokensSchema.safeParse(options.tokens);
  if (!tokensParsed.success) {
    throw new SchemaValidationError('Invalid design tokens passed to R1Player', {
      issues: tokensParsed.error.issues,
    });
  }

  const deck = deckParsed.data;
  const tokens = tokensParsed.data;
  const assetStore = new OfflineAssetStore(options.assets);
  const state = new PlayerStateMachine(deck.slides.length, options.initialSlideIndex ?? 0);
  const morphRunner = new WaapiMorphRunner();

  // Reduced motion preference (live media query + manual override)
  const mq =
    typeof window !== 'undefined' && typeof window.matchMedia === 'function'
      ? window.matchMedia('(prefers-reduced-motion: reduce)')
      : null;
  let manualReducedMotion = options.reducedMotion;
  let reducedMotion = manualReducedMotion ?? mq?.matches ?? false;

  const onMediaChange = (e: MediaQueryListEvent) => {
    if (manualReducedMotion === undefined) {
      reducedMotion = e.matches;
    }
  };
  mq?.addEventListener?.('change', onMediaChange);

  // Scoped stylesheet injection using safe createTextNode
  const styleEl = document.createElement('style');
  styleEl.setAttribute('data-r1-player-styles', '3.2.1');
  const fontCss = options.fontsBaseUrl === false ? '' : buildFontFaceCss(options.fontsBaseUrl ?? '/fonts');
  styleEl.appendChild(document.createTextNode(`${fontCss}\n${buildPlayerStylesheet()}`));
  options.container.appendChild(styleEl);

  const root = el('div', {
    className: 'r1p-root',
    attrs: {
      role: 'region',
      'aria-roledescription': 'presentation',
      'aria-label': deck.title,
      tabindex: '0',
      'data-r1-player': '3.2.1',
    },
  });

  // Apply 60-30-10 design tokens
  root.style.setProperty('--r1p-bg', tokens.palette.primary);
  root.style.setProperty('--r1p-secondary', tokens.palette.secondary);
  root.style.setProperty('--r1p-accent', tokens.palette.accent);
  root.style.setProperty('--r1p-text', tokens.palette.text);
  root.style.setProperty('--r1p-muted', tokens.palette.mutedText);
  root.style.setProperty('--r1p-surface', tokens.palette.surface);
  root.style.setProperty('--r1p-border', tokens.palette.border);
  root.style.setProperty('--r1p-radius', `${tokens.baseRadiusPx}px`);
  root.style.setProperty('--r1p-font-latin', `"${tokens.fonts.latin}", system-ui, sans-serif`);
  root.style.setProperty('--r1p-font-arabic', `"${tokens.fonts.arabic}", "${tokens.fonts.latin}", system-ui, sans-serif`);

  const viewport = el('div', { className: 'r1p-viewport' });
  const stage = el('div', { className: 'r1p-stage', attrs: { 'data-r1-stage': '12x8' } });
  viewport.appendChild(stage);
  root.appendChild(viewport);

  const announcer = el('div', {
    className: 'r1p-sr-only',
    attrs: { 'aria-live': 'polite', 'aria-atomic': 'true' },
  });
  root.appendChild(announcer);

  // Accessible navigation controls
  let prevBtn: HTMLButtonElement | null = null;
  let nextBtn: HTMLButtonElement | null = null;
  let counterEl: HTMLSpanElement | null = null;

  if (options.showControls !== false) {
    const controls = el('div', { className: 'r1p-controls' });
    prevBtn = el('button', {
      className: 'r1p-nav-btn',
      attrs: { type: 'button', 'data-r1-nav': 'prev', 'aria-label': 'Previous slide' },
      text: 'Prev',
    });
    counterEl = el('span', {
      className: 'r1p-counter',
      attrs: { 'data-r1-counter': 'true' },
    });
    nextBtn = el('button', {
      className: 'r1p-nav-btn',
      attrs: { type: 'button', 'data-r1-nav': 'next', 'aria-label': 'Next slide' },
      text: 'Next',
    });
    controls.appendChild(prevBtn);
    controls.appendChild(counterEl);
    controls.appendChild(nextBtn);
    root.appendChild(controls);
  }

  options.container.appendChild(root);

  let activeSlideEl: HTMLElement | null = null;
  let activeCleanups: Array<() => void> = [];
  let activeDir: 'ltr' | 'rtl' = 'ltr';
  let lastTransition: TransitionReport | null = null;

  const runCleanups = (list: Array<() => void>) => {
    for (const fn of list) {
      try {
        fn();
      } catch {
        // Ignore cleanup errors on teardown
      }
    }
  };

  const updateControls = () => {
    if (prevBtn) prevBtn.disabled = !state.canPrev;
    if (nextBtn) nextBtn.disabled = !state.canNext;
    if (counterEl) {
      counterEl.textContent = `${state.currentIndex + 1} / ${state.totalSlides}`;
    }
  };

  const mountSlide = (nextIdx: number, prevIdx: number | null) => {
    const slide = deck.slides[nextIdx];
    if (!slide) return;

    const prevSlideId = prevIdx !== null ? (deck.slides[prevIdx]?.id ?? slide.id) : slide.id;
    const prevSnapshots = activeSlideEl ? captureMorphSnapshots(activeSlideEl) : new Map();
    const prevCleanups = activeCleanups;

    activeDir = resolveSlideDir(slide, deck.dir);
    root.setAttribute('dir', activeDir);

    const slideEl = el('section', {
      className: 'r1p-slide',
      attrs: {
        role: 'group',
        'aria-roledescription': 'slide',
        'aria-label': `Slide ${nextIdx + 1} of ${state.totalSlides}`,
        'data-slide-id': slide.id,
        'data-slide-index': String(nextIdx),
        dir: activeDir,
      },
    });

    if (slide.background && /^#[0-9a-fA-F]{6}$/.test(slide.background)) {
      slideEl.style.background = slide.background;
    }

    const nextCleanups: Array<() => void> = [];
    const renderContext: PrimitiveRenderContext = {
      dir: activeDir,
      tokens,
      resolveAssetUrl: (assetId) => assetStore.resolve(assetId),
      renderChild: (child) => renderSlideElement(child, renderContext),
    };

    for (const element of slide.elements) {
      const slot = el('div', {
        className: 'r1p-slot',
        attrs: {
          'data-element-id': element.id,
          'data-primitive': element.primitive,
          ...(element.morphId ? { 'data-morph-id': element.morphId } : {}),
        },
      });
      applyGridPlacement(slot, element);
      const rendered = renderSlideElement(element, renderContext);
      slot.appendChild(rendered.element);
      if (rendered.cleanup) nextCleanups.push(rendered.cleanup);
      slideEl.appendChild(slot);
    }

    // Replace active slide node deterministically
    if (activeSlideEl && activeSlideEl.parentNode === stage) {
      stage.removeChild(activeSlideEl);
    }
    runCleanups(prevCleanups);

    stage.appendChild(slideEl);
    activeSlideEl = slideEl;
    activeCleanups = nextCleanups;

    updateControls();
    announcer.textContent = `Slide ${nextIdx + 1} of ${state.totalSlides}`;

    if (prevIdx !== null) {
      const report = morphRunner.runTransition({
        fromSlideId: prevSlideId,
        toSlideId: slide.id,
        prevSnapshots,
        nextSlideEl: slideEl,
        reducedMotion,
      });
      lastTransition = report;
      options.onSlideChange?.(nextIdx, slide.id, report);
    }
  };

  // Controls clicks
  const onPrevClick = () => state.prev();
  const onNextClick = () => state.next();
  prevBtn?.addEventListener('click', onPrevClick);
  nextBtn?.addEventListener('click', onNextClick);

  // RTL-aware keyboard navigation
  const onKeyDown = (e: KeyboardEvent) => {
    const isRtl = activeDir === 'rtl';
    switch (e.key) {
      case 'ArrowRight':
        e.preventDefault();
        if (isRtl) state.prev();
        else state.next();
        break;
      case 'ArrowLeft':
        e.preventDefault();
        if (isRtl) state.next();
        else state.prev();
        break;
      case 'ArrowDown':
      case 'PageDown':
      case ' ':
        e.preventDefault();
        state.next();
        break;
      case 'ArrowUp':
      case 'PageUp':
        e.preventDefault();
        state.prev();
        break;
      case 'Home':
        e.preventDefault();
        state.first();
        break;
      case 'End':
        e.preventDefault();
        state.last();
        break;
    }
  };
  root.addEventListener('keydown', onKeyDown);

  // RTL-aware touch swipe navigation
  let touchStartX: number | null = null;
  let touchStartY: number | null = null;
  const onTouchStart = (e: TouchEvent) => {
    const t = e.touches[0];
    if (!t) return;
    touchStartX = t.clientX;
    touchStartY = t.clientY;
  };
  const onTouchEnd = (e: TouchEvent) => {
    if (touchStartX === null || touchStartY === null) return;
    const t = e.changedTouches[0];
    if (!t) return;
    const dx = t.clientX - touchStartX;
    const dy = t.clientY - touchStartY;
    touchStartX = null;
    touchStartY = null;
    if (Math.abs(dx) < 40 || Math.abs(dx) < Math.abs(dy)) return;
    const swipedLeft = dx < 0;
    const isRtl = activeDir === 'rtl';
    if (swipedLeft) {
      if (isRtl) state.prev();
      else state.next();
    } else {
      if (isRtl) state.next();
      else state.prev();
    }
  };
  stage.addEventListener('touchstart', onTouchStart, { passive: true });
  stage.addEventListener('touchend', onTouchEnd, { passive: true });

  const unsubscribe = state.subscribe((nextIdx, prevIdx) => {
    mountSlide(nextIdx, prevIdx);
  });

  // Initial mount
  mountSlide(state.currentIndex, null);

  return {
    state,
    next: () => state.next(),
    prev: () => state.prev(),
    jump: (index: number) => state.jump(index),
    setReducedMotion: (enabled: boolean) => {
      manualReducedMotion = enabled;
      reducedMotion = enabled;
    },
    getLastTransition: () => lastTransition,
    getAssetStats: () => assetStore.getStats(),
    destroy: () => {
      unsubscribe();
      morphRunner.cancelAll();
      runCleanups(activeCleanups);
      activeCleanups = [];
      assetStore.revokeAll();
      prevBtn?.removeEventListener('click', onPrevClick);
      nextBtn?.removeEventListener('click', onNextClick);
      root.removeEventListener('keydown', onKeyDown);
      stage.removeEventListener('touchstart', onTouchStart);
      stage.removeEventListener('touchend', onTouchEnd);
      mq?.removeEventListener?.('change', onMediaChange);
      root.remove();
      styleEl.remove();
    },
  };
}
