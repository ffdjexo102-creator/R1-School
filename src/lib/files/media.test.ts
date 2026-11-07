import { describe, expect, it } from 'vitest';
import { mediaKindOf, validatePlayback, mediaElementProps, readPlayback } from './media';
import { buildPlaybackPatch, propertyClass } from '@/lib/editing/patch-engine';
import { applyCommand } from '@/lib/presentations/ops';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import type { Presentation } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';

describe('mediaKindOf', () => {
  it('classifies video and audio MIME types', () => {
    expect(mediaKindOf('video/mp4')).toBe('video');
    expect(mediaKindOf('video/webm')).toBe('video');
    expect(mediaKindOf('audio/mpeg')).toBe('audio');
    expect(mediaKindOf('audio/wav')).toBe('audio');
    expect(mediaKindOf('image/png')).toBeNull();
  });
});

describe('validatePlayback', () => {
  it('normalizes defaults and rejects bad values', () => {
    const v = validatePlayback({});
    expect(v.ok).toBe(true);
    expect(v.value).toMatchObject({ autoplay: false, loop: false, muted: false, volume: 1, start: 0, end: null });
    expect(validatePlayback({ volume: 2 }).ok).toBe(false);
    expect(validatePlayback({ start: -1 }).ok).toBe(false);
    expect(validatePlayback({ start: 5, end: 2 }).ok).toBe(false);
  });
});

describe('media element round trip (parser → props → renderer reader → patch)', () => {
  function deck(): Presentation {
    const doc = createPresentation('Deck');
    const slide = createSlide('S1');
    slide.elements.push({ id: 'el-m', kind: 'media-frame', layerIndex: 0, x: 96, y: 96, w: 640, h: 360, rotation: 0 } as never);
    doc.slides.push(slide);
    return doc;
  }

  it('props → element → readPlayback preserves config', () => {
    const doc = deck();
    const props = mediaElementProps('https://cdn.example.com/clip.mp4', { ...validatePlayback({ autoplay: true, loop: true, volume: 0.5 }).value! });
    const withMedia = applyCommand(doc, { type: 'add_element', label: 'x', payload: { slideId: doc.slides[0].id, kind: 'media-frame', props } } as never);
    const added = withMedia.slides[0].elements[withMedia.slides[0].elements.length - 1];
    expect(added.imageUrl).toBe('https://cdn.example.com/clip.mp4');
    expect(readPlayback(added)).toMatchObject({ autoplay: true, loop: true, volume: 0.5 });
    expect(validatePresentation(withMedia).valid).toBe(true);
  });

  it('playback patch round-trips through update_media', () => {
    const doc = deck();
    const slide = doc.slides[0];
    const r = buildPlaybackPatch(slide, 'el-m', { media: { autoplay: true, volume: 0.3 } });
    expect(r.ok).toBe(true);
    if (!r.ok) return;
    const next = applyCommand(doc, r.commands[0]);
    const el = next.slides[0].elements.find((e) => e.id === 'el-m')!;
    expect(readPlayback(el)).toMatchObject({ autoplay: true, volume: 0.3 });
    expect(validatePresentation(next).valid).toBe(true);
    expect(propertyClass('media-frame', 'playback')).toBe('editable');
  });

  it('refuses playback on non-media elements', () => {
    const doc = createPresentation('D');
    const slide = createSlide('S');
    slide.elements.push({ id: 'el-t', kind: 'paragraph', layerIndex: 0, x: 10, y: 10, w: 100, h: 50, rotation: 0 } as never);
    doc.slides.push(slide);
    expect(buildPlaybackPatch(slide, 'el-t', { media: {} }).ok).toBe(false);
  });
});
