import type { SlideElement } from '@r1/contracts';
import { createIcon, el, isSafeOfflineAssetUrl } from './dom';
import type { PrimitiveRenderContext, RenderedPrimitive } from './types';

type MediaElement = Extract<SlideElement, { primitive: 'MediaFrame' }>;

export function renderMediaFrame(node: MediaElement, ctx: PrimitiveRenderContext): RenderedPrimitive {
  const { assetId, fit, maskShape, tintOverlay, focalPoint } = node.props;
  const frame = el('div', {
    className: 'r1p-media',
    attrs: { 'data-mask': maskShape, 'data-asset-id': assetId },
  });

  const resolvedUrl = ctx.resolveAssetUrl(assetId);
  if (resolvedUrl && isSafeOfflineAssetUrl(resolvedUrl)) {
    const img = el('img', {
      className: 'r1p-media-img',
      attrs: {
        src: resolvedUrl,
        alt: assetId,
        loading: 'eager',
        decoding: 'async',
      },
    });
    img.style.objectFit = fit;
    if (focalPoint) {
      img.style.objectPosition = `${Math.round(focalPoint.x * 100)}% ${Math.round(focalPoint.y * 100)}%`;
    }
    frame.appendChild(img);

    if (tintOverlay && /^#[0-9a-fA-F]{6}([0-9a-fA-F]{2})?$|^rgba?\([\d.,\s]+\)$/.test(tintOverlay.trim())) {
      const tint = el('div', { className: 'r1p-media-tint', attrs: { 'aria-hidden': 'true' } });
      tint.style.background = tintOverlay.trim();
      frame.appendChild(tint);
    }
  } else {
    const fallback = el('div', {
      className: 'r1p-media-fallback',
      attrs: { role: 'img', 'aria-label': `Offline asset unavailable: ${assetId}` },
    });
    fallback.appendChild(createIcon('image', 28));
    fallback.appendChild(el('span', { text: assetId }));
    frame.appendChild(fallback);
  }

  return { element: frame };
}
