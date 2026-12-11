/** Timeline for the R1 Apple-style film (seconds, 60fps). Source ranges refer to clips cut by
 *  scripts/prep-r1-film-clips.mjs. */

export type Crop = { x: number; y: number; w: number; h: number };
export type Shot = {
  /** clip id in remotion-assets/clips */
  clip: string;
  /** start in the composition (s) */
  start: number;
  /** duration in the composition (s) */
  dur: number;
  /** source range inside the clip (s) – speed = (to-from)/dur */
  from: number;
  to: number;
  crop?: Crop;
  hardCut?: boolean;
};

// Fullscreen slide deck: 1600x900 slide letter-boxed at (160,57) in the 1920x1080 recording.
const DECK: Crop = { x: 160, y: 57, w: 1600, h: 900 };

export const SHOTS: Shot[] = [
  // A · Workspace (community, R1 Tube, messages)
  { clip: 'comm', start: 9.5, dur: 2.7, from: 1, to: 7.5 },
  { clip: 'tube', start: 12.2, dur: 2.5, from: 0, to: 5 },
  { clip: 'chat', start: 14.7, dur: 3.0, from: 2, to: 8 },
  // B · Lessons
  { clip: 'lessonA', start: 17.7, dur: 3.6, from: 1, to: 15 },
  { clip: 'lessonB', start: 21.3, dur: 2.8, from: 0, to: 9 },
  { clip: 'lessonC', start: 24.1, dur: 2.6, from: 0, to: 9 },
  // C · AI tutor
  { clip: 'tutorA', start: 26.7, dur: 4.3, from: 0, to: 17 },
  { clip: 'tutorB', start: 31.0, dur: 4.7, from: 2, to: 12 },
  // D · Presentation studio
  { clip: 'studioA', start: 35.7, dur: 2.2, from: 0, to: 6 },
  { clip: 'studioB', start: 37.9, dur: 3.0, from: 0, to: 11 },
  { clip: 'studioC', start: 40.9, dur: 3.4, from: 0, to: 11 },
  { clip: 'studioD', start: 44.3, dur: 3.2, from: 0, to: 11 },
  { clip: 'deck', start: 47.5, dur: 3.2, from: 1.8, to: 6, crop: DECK },
  // E · Themes
  { clip: 'themes', start: 50.7, dur: 6.9, from: 2.4, to: 13 },
];

export type HeadlineSpec = { t: number; dur: number; l1: string; l2?: string; accent?: string };
export const HEADLINES: HeadlineSpec[] = [
  { t: 10.1, dur: 3.1, l1: 'One workspace.', l2: 'For everything you study.' },
  { t: 18.3, dur: 3.1, l1: 'Any topic.', l2: 'A complete course.' },
  { t: 27.2, dur: 3.1, l1: 'Ask in your own words.', l2: 'Any language. Any subject.' },
  { t: 36.2, dur: 3.1, l1: 'Presentations.', l2: 'From a single prompt.' },
  { t: 51.2, dur: 3.1, l1: 'Make it yours.', l2: 'Six themes. Light or dark.' },
];

export type CalloutSpec = { t: number; dur: number; text: string; x: number; y: number; align?: 'left' | 'right' };
export const CALLOUTS: CalloutSpec[] = [
  { t: 10.9, dur: 1.5, text: 'Community', x: 160, y: 880 },
  { t: 13.7, dur: 1.2, text: 'R1 Tube', x: 160, y: 880 },
  { t: 15.6, dur: 1.8, text: 'Messages and voice notes', x: 1760, y: 880, align: 'right' },
  { t: 21.6, dur: 1.8, text: 'Pick stage and language', x: 160, y: 880 },
  { t: 23.6, dur: 1.9, text: 'Planned, then written part by part', x: 160, y: 880 },
  { t: 25.2, dur: 1.4, text: 'Instantly in Arabic', x: 1760, y: 880, align: 'right' },
  { t: 31.4, dur: 1.8, text: 'Powered by Gemini', x: 160, y: 880 },
  { t: 33.6, dur: 1.9, text: 'Math, rendered beautifully', x: 1760, y: 880, align: 'right' },
  { t: 39.4, dur: 1.5, text: 'Tell the agent what you need', x: 160, y: 880 },
  { t: 42.0, dur: 1.7, text: 'You approve the plan', x: 160, y: 880 },
  { t: 45.0, dur: 1.9, text: 'One click. Five slides.', x: 160, y: 880 },
  { t: 48.3, dur: 1.9, text: 'Present full screen', x: 960 - 190, y: 960 },
];

/** Camera keyframes: scale s, focal point (u,v) in window-normalised coordinates. */
export type CamKey = { t: number; s: number; u: number; v: number };
export const CAMERA: CamKey[] = [
  { t: 9.3, s: 1, u: 0.5, v: 0.5 },
  { t: 12.9, s: 1, u: 0.5, v: 0.5 },
  { t: 13.9, s: 1.42, u: 0.45, v: 0.42 },
  { t: 16.6, s: 1.5, u: 0.5, v: 0.5 },
  { t: 17.9, s: 1, u: 0.5, v: 0.5 },
  { t: 21.2, s: 1, u: 0.5, v: 0.5 },
  { t: 22.1, s: 1.5, u: 0.38, v: 0.42 },
  { t: 25.5, s: 1.55, u: 0.5, v: 0.5 },
  { t: 26.9, s: 1, u: 0.5, v: 0.5 },
  { t: 30.3, s: 1, u: 0.5, v: 0.5 },
  { t: 31.2, s: 1.45, u: 0.5, v: 0.45 },
  { t: 34.8, s: 1.5, u: 0.5, v: 0.55 },
  { t: 36.0, s: 1, u: 0.5, v: 0.5 },
  { t: 39.3, s: 1, u: 0.5, v: 0.5 },
  { t: 40.2, s: 1.75, u: 0.86, v: 0.72 },
  { t: 46.6, s: 1.7, u: 0.8, v: 0.7 },
  { t: 47.8, s: 1, u: 0.5, v: 0.5 },
  { t: 50.5, s: 1, u: 0.5, v: 0.5 },
  { t: 54.4, s: 1, u: 0.5, v: 0.5 },
  { t: 55.4, s: 1.5, u: 0.6, v: 0.5 },
  { t: 57.2, s: 1.5, u: 0.6, v: 0.5 },
  { t: 57.9, s: 1, u: 0.5, v: 0.5 },
];
