import { describe, expect, it } from 'vitest';
import { AgentOpSchema } from './ops-schema';
import { runPipeline } from './pipeline';
import { createPresentation, createSlide } from '@/lib/presentations/schema';
import { validatePresentation } from '@/lib/presentations/validator';

describe('agent update_media op (Phase 11 prep)', () => {
  it('validates and round-trips through the pipeline', () => {
    const parsed = AgentOpSchema.parse({
      op: 'update_media',
      elementId: 'el-m',
      media: { autoplay: true, volume: 0.5 },
    });

    const doc = createPresentation('Deck');
    const slide = createSlide('S1');
    slide.elements.push({ id: 'el-m', kind: 'media-frame', layerIndex: 0, x: 96, y: 96, w: 640, h: 360, rotation: 0 } as never);
    doc.slides.push(slide);

    const result = runPipeline(doc, [parsed as never], slide.id, false);
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    const el = result.document.slides[0].elements.find((e) => e.id === 'el-m') as never as { metadata: { media: { autoplay?: boolean; volume?: number } } };
    expect(el.metadata.media.autoplay).toBe(true);
    expect(el.metadata.media.volume).toBe(0.5);
    expect(validatePresentation(result.document).valid).toBe(true);
  });

  it('existing ops unchanged', () => {
    // Guard: a classic op still parses with the enriched schema.
    expect(AgentOpSchema.parse({ op: 'update_text', elementId: 'e1', text: { paragraphs: [{ runs: [{ text: 'x' }] }] } })).toBeTruthy();
  });
});
