// @vitest-environment jsdom
import React from 'react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen } from '@testing-library/react';
import { isCandidateImageFile, prepareImageForUpload } from './image-upload';
import { ElementView } from './ElementView';
import { createPresentation } from '@/lib/presentations/schema';
import { applyCommand } from '@/lib/presentations/ops';
import { runPipeline } from '@/lib/presentations/agent/pipeline';

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe('Presentation image upload helpers & slide rendering', () => {
  it('accepts valid PNG/JPEG/WebP/GIF files even when MIME is empty, octet-stream, or aliased', () => {
    expect(isCandidateImageFile({ name: 'slide.png', type: '' })).toBe(true);
    expect(isCandidateImageFile({ name: 'slide.PNG', type: 'application/octet-stream' })).toBe(true);
    expect(isCandidateImageFile({ name: 'diagram', type: 'image/x-png' })).toBe(true);
    expect(isCandidateImageFile({ name: 'camera.jpg', type: 'image/pjpeg' })).toBe(true);
    expect(isCandidateImageFile({ name: 'hero.webp', type: 'image/x-webp' })).toBe(true);
    expect(isCandidateImageFile({ name: 'notes.pdf', type: 'application/pdf' })).toBe(false);
    expect(isCandidateImageFile({ name: 'vector.svg', type: 'image/svg+xml' })).toBe(false);
  });

  it('prepareImageForUpload preserves small valid images without throwing on image/x-png or WebP', async () => {
    const smallPng = new File([new Uint8Array([0x89, 0x50, 0x4e, 0x47])], 'thumb.png', {
      type: 'image/x-png',
      lastModified: 1700000000000,
    });
    const out = await prepareImageForUpload(smallPng);
    expect(out).toBe(smallPng);
  });

  it('prepareImageForUpload keeps .webp extension, canonical MIME, and timestamp when downscaling oversized WebP', async () => {
    const largeBytes = new Uint8Array(300 * 1024);
    const input = new File([largeBytes], 'hero-banner.WEBP', {
      type: 'image/x-webp',
      lastModified: 1712345678901,
    });

    class MockFileReader {
      result: string | ArrayBuffer | null = null;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      readAsDataURL() {
        this.result = 'data:image/webp;base64,UklGRh4AAABXRUJQ';
        this.onload?.();
      }
    }
    class MockImage {
      naturalWidth = 4000;
      naturalHeight = 3000;
      width = 4000;
      height = 3000;
      onload: (() => void) | null = null;
      onerror: (() => void) | null = null;
      set src(_value: string) {
        this.onload?.();
      }
    }

    vi.stubGlobal('FileReader', MockFileReader);
    vi.stubGlobal('Image', MockImage);

    const origCreateElement = document.createElement.bind(document);
    vi.spyOn(document, 'createElement').mockImplementation(((tagName: string, options?: ElementCreationOptions) => {
      if (tagName.toLowerCase() === 'canvas') {
        const fakeCanvas = {
          width: 0,
          height: 0,
          getContext: () => ({
            imageSmoothingEnabled: true,
            imageSmoothingQuality: 'high',
            drawImage: vi.fn(),
          }),
          toBlob: (cb: (blob: Blob | null) => void, mime: string) => {
            cb(new Blob([new Uint8Array(1024)], { type: mime }));
          },
        };
        return fakeCanvas as unknown as HTMLElement;
      }
      return origCreateElement(tagName, options);
    }) as typeof document.createElement);

    const prepared = await prepareImageForUpload(input);
    expect(prepared.name).toBe('hero-banner.webp');
    expect(prepared.type).toBe('image/webp');
    expect(prepared.lastModified).toBe(1712345678901);

    vi.unstubAllGlobals();
  });

  it('places uploaded assetId into a generated presentation slide and renders the <img> inside ElementView', () => {
    const base = applyCommand(createPresentation('Uploaded Image Deck', 'user-1'), {
      type: 'create_slide',
      label: 'init',
      payload: { name: 'Slide 1' },
    });
    const slideId = base.slides[0].id;
    const signedUrl = 'https://pdioqpxvgiotuhkvbchj.supabase.co/storage/v1/object/sign/r1-files/user-1/diagram.png?token=xyz';

    const resolvedAssets = new Map([
      [
        'asset-png-1',
        {
          signedUrl,
          fileName: 'diagram.png',
          aspect: '16:9',
        },
      ],
    ]);

    const pipe = runPipeline(
      base,
      [
        {
          op: 'add_element',
          slideId,
          kind: 'image',
          x: 120,
          y: 140,
          w: 640,
          h: 360,
          props: { assetId: 'asset-png-1' },
        },
      ],
      slideId,
      false,
      { resolvedAssets },
    );

    expect(pipe.ok).toBe(true);
    if (!pipe.ok) return;

    const addedImage = pipe.document.slides[0].elements.find((e) => e.kind === 'image');
    expect(addedImage?.imageUrl).toBe(signedUrl);
    expect(addedImage?.metadata).toMatchObject({
      sourceAssetId: 'asset-png-1',
      sourceFileName: 'diagram.png',
    });

    const { container } = render(<ElementView el={addedImage!} />);
    const img = container.querySelector('img');
    expect(img).not.toBeNull();
    expect(img?.getAttribute('src')).toBe(signedUrl);

    const slotEl = {
      ...addedImage!,
      id: 'slot-1',
      kind: 'image-slot' as const,
      imageUrl: undefined,
      imageSlot: {
        subject: 'Architecture Diagram',
        aspect: '16:9',
        fit: 'fill' as const,
        focalX: 0.5,
        focalY: 0.5,
        status: 'filled' as const,
        imageUrl: signedUrl,
      },
    };
    render(<ElementView el={slotEl} />);
    expect(screen.getByAltText('Architecture Diagram').getAttribute('src')).toBe(signedUrl);
  });
});
