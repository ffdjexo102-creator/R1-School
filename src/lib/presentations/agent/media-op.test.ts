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

  it('resolves verified r1-asset:// placeholders inside set_slide_source and fails closed on unknown IDs', () => {
    const doc = createPresentation('Media Scene Deck');
    const slide = createSlide('Cover');
    doc.slides.push(slide);

    const resolvedAssets = new Map([
      [
        'file-img-1',
        {
          signedUrl: 'https://internal.supabase.example/signed-only-server-side',
          fileName: 'campus-lab.jpg',
          aspect: '16:9',
        },
      ],
    ]);

    const okOp = AgentOpSchema.parse({
      op: 'set_slide_source',
      slideId: slide.id,
      source: {
        html: '<section class="r1-stage r1-hero-split"><figure class="r1-circle-photo"><img src="r1-asset://file-img-1" alt="Campus lab" class="r1-photo-cover" /></figure></section>',
        css: '.r1-photo-cover { width: 100%; height: 100%; object-fit: cover; }',
        js: '',
      },
    });

    const okResult = runPipeline(doc, [okOp], slide.id, false, { resolvedAssets });
    expect(okResult.ok).toBe(true);
    if (!okResult.ok) return;

    const updatedHtml = okResult.document.slides[0].source?.html ?? '';
    expect(updatedHtml).toContain('/api/files/file-img-1/raw');
    expect(updatedHtml).toContain('data-r1-asset="file-img-1"');
    expect(updatedHtml).not.toContain('r1-asset://');
    expect(validatePresentation(okResult.document).valid).toBe(true);

    const badOp = AgentOpSchema.parse({
      op: 'set_slide_source',
      slideId: slide.id,
      source: {
        html: '<section class="r1-stage"><img src="r1-asset://unauthorized-99" alt="Foreign" /></section>',
        css: '',
        js: '',
      },
    });
    const rejected = runPipeline(doc, [badOp], slide.id, false, { resolvedAssets });
    expect(rejected.ok).toBe(false);
  });
});
