import { describe, expect, it } from 'vitest';
import { emphasisCss, entranceCss, exitCss, MOTION_KEYFRAMES_CSS, slideTransitionCss } from './motion';

describe('motion mapping', () => {
  it('maps entrance types to deterministic CSS', () => {
    const c = entranceCss({ entrance: { type: 'slide-up', duration: 0.5, easing: 'ease-out' } });
    expect(c.animation).toBe('r1-mo-slide-up 0.5s ease-out 0s both');
    expect(entranceCss(undefined).animation).toBeNull();
    expect(entranceCss({ entrance: { type: 'mystery' } }).animation).toContain('r1-mo-fade');
  });

  it('clamps durations and honors delay', () => {
    expect(entranceCss({ entrance: { type: 'fade', duration: 99 } }).animation).toContain('10s');
    expect(entranceCss({ entrance: { type: 'fade', duration: 0 } }).animation).toBeNull();
    expect(entranceCss({ entrance: { type: 'zoom', delay: 1.5 } }).animation).toContain('1.5s both');
  });

  it('maps emphasis and exit separately', () => {
    expect(emphasisCss({ emphasis: { type: 'pulse' } }).keyframe).toBe('r1-mo-pulse');
    expect(exitCss({ exit: { type: 'fade' } }).keyframe).toBe('r1-mo-fade-out');
    expect(emphasisCss(undefined).animation).toBeNull();
  });

  it('maps slide transitions with duration', () => {
    expect(slideTransitionCss({ transition: 'none' })).toBeNull();
    expect(slideTransitionCss({ transition: 'fade' })).toContain('r1-present-fade');
    expect(slideTransitionCss({ transition: 'slide', transitionDuration: 0.6 })).toContain('0.6s');
  });

  it('embeds a deterministic keyframe bundle', () => {
    expect(MOTION_KEYFRAMES_CSS).toContain('@keyframes r1-mo-wipe');
    expect(MOTION_KEYFRAMES_CSS.indexOf('r1-mo-fade{')).toBeLessThan(MOTION_KEYFRAMES_CSS.indexOf('r1-present-slide'));
  });
});
