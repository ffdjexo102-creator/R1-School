import { Easing } from 'remotion';

export const FPS = 60;
export const W = 1920;
export const H = 1080;
export const sec = (s: number) => Math.round(s * FPS);

/** Apple-style palette: pure black stage, #f5f5f7 text, #86868b secondary, logo-gradient accents. */
export const C = {
  bg: '#000000',
  text: '#f5f5f7',
  dim: '#86868b',
  blue: '#4f6df5',
  sky: '#7cc4f2',
  violet: '#a78bfa',
  line: 'rgba(255,255,255,0.14)',
};

/** Apple's signature curves. */
export const easeInOut = Easing.bezier(0.42, 0, 0.18, 1);
export const easeOut = Easing.bezier(0.16, 1, 0.3, 1);
export const easeStd = Easing.bezier(0.4, 0, 0.2, 1);

/** Window geometry (16:9, floats centred under the headline). */
export const WIN_W = 1440;
export const WIN_H = 810;
export const WIN_X = (W - WIN_W) / 2;
export const WIN_Y = 262;

export const TOTAL = sec(64);
